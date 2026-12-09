
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class DashboardController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly ICurrentUserService _currentUser;
    private readonly MdmsDbContext _db;

    public DashboardController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        IEnterpriseAdminReadService enterpriseAdminReadService,
        ICurrentUserService currentUser,
        MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _currentUser = currentUser;
        _db = db;
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpGet("end-user")]
    public async Task<IActionResult> GetEndUserDashboard(
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        var result = await _endUserReadService.GetDashboardAsync(
            user.DomainUserId,
            cancellationToken);

        return result is null
            ? NotFound(new
            {
                status = 404,
                title = "Not Found",
                detail = "End-user dashboard data was not found."
            })
            : Ok(result);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("zone")]
    public async Task<IActionResult> GetZoneDashboard(
        [FromQuery] int? zoneId,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        var effectiveZoneId = ResolveScopedZoneId(user, zoneId);

        var result = await _zoneAdminReadService.GetDashboardAsync(
            effectiveZoneId,
            cancellationToken);

        return result is null
            ? NotFound(new
            {
                status = 404,
                title = "Not Found",
                detail = "Zone dashboard data was not found."
            })
            : Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("enterprise")]
    public async Task<IActionResult> GetEnterpriseDashboard(
        CancellationToken cancellationToken)
    {
        await RequireActiveUserAsync(cancellationToken);

        var result = await _enterpriseAdminReadService.GetDashboardAsync(
            cancellationToken);

        return Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("enterprise/financial")]
    public async Task<IActionResult> GetFinancialDashboard(
        CancellationToken cancellationToken)
    {
        await RequireActiveUserAsync(cancellationToken);

        var today = DateTime.UtcNow.Date;
        var monthStart = new DateTime(
            today.Year,
            today.Month,
            1,
            0,
            0,
            0,
            DateTimeKind.Utc);
        var firstMonth = monthStart.AddMonths(-11);

        var bills = _db.Bills.AsNoTracking();

        var paidBills = bills.Where(
            b => b.Status == BillStatus.Paid);

        var unpaidBills = bills.Where(
            b => b.Status != BillStatus.Paid);

        var pendingBills = unpaidBills.Where(
            b => b.DueDate.Date >= today);

        var overdueBills = unpaidBills.Where(
            b => b.DueDate.Date < today);

        var totalRevenue = await _db.Payments
            .AsNoTracking()
            .Where(p => p.Status == PaymentStatus.Success)
            .SumAsync(p => (decimal?)p.Amount, cancellationToken)
            ?? 0m;

        var paidBillCount = await paidBills.CountAsync(
            cancellationToken);

        var pendingBillCount = await pendingBills.CountAsync(
            cancellationToken);

        var overdueBillCount = await overdueBills.CountAsync(
            cancellationToken);

        var pendingAmount = await pendingBills
            .SumAsync(b => (decimal?)b.TotalAmount, cancellationToken)
            ?? 0m;

        var overdueAmount = await overdueBills
            .SumAsync(b => (decimal?)b.TotalAmount, cancellationToken)
            ?? 0m;
        overdueAmount += overdueBillCount * BillingCalculator.LateFee;

        var monthlyPayments = await _db.Payments
            .AsNoTracking()
            .Where(p =>
                p.Status == PaymentStatus.Success &&
                p.PaidAt >= firstMonth)
            .Select(p => new
            {
                p.PaidAt,
                p.Amount
            })
            .ToListAsync(cancellationToken);

        var monthlyRevenue = Enumerable.Range(0, 12)
            .Select(offset =>
            {
                var month = firstMonth.AddMonths(offset);

                var revenue = monthlyPayments
                    .Where(p =>
                        p.PaidAt.Year == month.Year &&
                        p.PaidAt.Month == month.Month)
                    .Sum(p => p.Amount);

                return new
                {
                    month = month.ToString("MMM yyyy"),
                    year = month.Year,
                    monthNumber = month.Month,
                    revenue
                };
            })
            .ToList();

        return Ok(new
        {
            generatedAt = DateTime.UtcNow,

            totalRevenue,

            paidBills = new
            {
                count = paidBillCount
            },

            pendingBills = new
            {
                count = pendingBillCount,
                outstandingAmount = pendingAmount
            },

            overdueBills = new
            {
                count = overdueBillCount,
                outstandingAmount = overdueAmount
            },

            totalOutstandingAmount =
                pendingAmount + overdueAmount,

            monthlyRevenue
        });
    }

    private async Task<CurrentUserContext> RequireActiveUserAsync(
        CancellationToken ct)
    {
        var user = await _currentUser.GetCurrentUserAsync(ct)
            ?? throw new UnauthorizedAccessException(
                "User account is not available.");

        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException(
                "This account is deactivated.");
        }

        return user;
    }

    private static int? ResolveScopedZoneId(
        CurrentUserContext user,
        int? requestedZoneId)
    {
        if (user.Role == "ZoneAdmin")
        {
            if (requestedZoneId.HasValue &&
                requestedZoneId.Value != user.ZoneId)
            {
                throw new UnauthorizedAccessException(
                    "Zone Admin cannot access another zone.");
            }

            return user.ZoneId
                ?? throw new UnauthorizedAccessException(
                    "Zone Admin has no assigned zone.");
        }

        return requestedZoneId;
    }
}
