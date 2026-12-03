using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class BillsController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly MdmsDbContext _db;

    public BillsController(IEndUserReadService endUserReadService, MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetBills(
        [FromQuery] int? customerId,
        [FromQuery] string? status,
        [FromQuery] int? page = null,
        [FromQuery] int pageSize = 10,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (search, whereFilters) = FrontendCompatController.ParseWhere(where);
        if (!customerId.HasValue && whereFilters.TryGetValue("customerId", out var wc) && int.TryParse(wc, out var cid))
        {
            customerId = cid;
        }
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var ws))
        {
            status = ws;
        }

        if (page.HasValue && !jsonPage.HasValue)
        {
            var result = await _endUserReadService.GetBillsAsync(customerId, status, page.Value, pageSize, cancellationToken);
            return Ok(result);
        }

        var query = _db.Bills
            .AsNoTracking()
            .Include(b => b.Meter)
            .Include(b => b.BillDays)
            .AsQueryable();
        if (customerId.HasValue)
        {
            query = query.Where(b => b.CustomerId == customerId.Value);
        }
        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase) &&
            Enum.TryParse<BillStatus>(status, true, out var parsedSt))
        {
            query = query.Where(b => b.Status == parsedSt);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(b =>
                b.Id.ToString().Contains(term) ||
                b.MeterId.ToString().Contains(term));
        }

        var bills = await query
            .OrderByDescending(b => b.BillingMonth)
            .Select(b => new
            {
                id = b.Id.ToString(),
                customerId = b.CustomerId.ToString(),
                meterId = b.MeterId.ToString(),
                zoneId = b.Meter.ZoneId.ToString(),
                billingPeriod = b.BillingMonth.ToString("MMM yyyy"),
                billingStartDate = b.BillingMonth.ToString("yyyy-MM-dd"),
                billingEndDate = b.BillingMonth.AddMonths(1).AddDays(-1).ToString("yyyy-MM-dd"),
                unitsConsumed = b.BillDays.Sum(d => d.ConsumptionKwh),
                amount = b.TotalAmount,
                dueDate = b.DueDate.ToString("yyyy-MM-dd"),
                paidDate = b.PaidOnDate.HasValue ? b.PaidOnDate.Value.ToString("yyyy-MM-dd") : null,
                status = b.Status.ToString()
            })
            .ToListAsync(cancellationToken);

        return jsonPage.HasValue
            ? Ok(FrontendCompatController.ToJsonPage(bills, jsonPage.Value, jsonPerPage))
            : Ok(bills);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetBillById(int id, CancellationToken cancellationToken)
    {
        var bill = await _db.Bills
            .AsNoTracking()
            .Include(b => b.Meter)
            .Include(b => b.BillDays)
            .FirstOrDefaultAsync(b => b.Id == id, cancellationToken);

        if (bill is null)
        {
            return NotFound(new { status = 404, title = "Not Found", detail = $"Bill {id} was not found." });
        }

        return Ok(new
        {
            id = bill.Id.ToString(),
            customerId = bill.CustomerId.ToString(),
            meterId = bill.MeterId.ToString(),
            zoneId = bill.Meter.ZoneId.ToString(),
            billingPeriod = bill.BillingMonth.ToString("MMM yyyy"),
            billingStartDate = bill.BillingMonth.ToString("yyyy-MM-dd"),
            billingEndDate = bill.BillingMonth.AddMonths(1).AddDays(-1).ToString("yyyy-MM-dd"),
            unitsConsumed = bill.BillDays.Sum(d => d.ConsumptionKwh),
            amount = bill.TotalAmount,
            dueDate = bill.DueDate.ToString("yyyy-MM-dd"),
            paidDate = bill.PaidOnDate.HasValue ? bill.PaidOnDate.Value.ToString("yyyy-MM-dd") : null,
            status = bill.Status.ToString()
        });
    }
}
