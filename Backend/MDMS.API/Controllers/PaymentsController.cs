
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class PaymentsController : ControllerBase
{
    private readonly MdmsDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public PaymentsController(
        MdmsDbContext db,
        ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpGet]
    public async Task<IActionResult> GetPayments(
        [FromQuery] string? customerId = null,
        [FromQuery] string? billId = null,
        [FromQuery] string? status = null,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(customerId) &&
            (!int.TryParse(customerId, out var requestedCustomerId) ||
             requestedCustomerId != user.DomainUserId))
        {
            return Forbid();
        }

        var query = _db.Payments
            .AsNoTracking()
            .Where(p => p.CustomerId == user.DomainUserId);

        if (!string.IsNullOrWhiteSpace(billId))
        {
            if (!int.TryParse(billId, out var parsedBillId))
                return BadRequest(new { message = "Invalid bill ID." });

            query = query.Where(p => p.BillId == parsedBillId);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<PaymentStatus>(
                status, true, out var parsedStatus))
            {
                return BadRequest(new { message = "Invalid payment status." });
            }

            query = query.Where(p => p.Status == parsedStatus);
        }

        var payments = await query
            .OrderByDescending(p => p.PaidAt)
            .Select(p => new
            {
                id = p.Id.ToString(),
                billId = p.BillId.ToString(),
                customerId = p.CustomerId.ToString(),
                amount = p.Amount,
                paymentMethod = p.PaymentMethod,
                transactionId = p.TransactionId,
                status = p.Status.ToString(),
                paidAt = p.PaidAt
            })
            .ToListAsync(cancellationToken);

        return Ok(payments);
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpPost]
    public async Task<IActionResult> CreatePayment(
        [FromBody] CreatePaymentRequest request,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        if (!int.TryParse(request.BillId, out var billId))
            return BadRequest(new { message = "Invalid bill ID." });

        var paymentMethod = request.PaymentMethod?.Trim();

        if (paymentMethod is not ("UPI" or "Card" or "Net Banking"))
        {
            return BadRequest(new { message = "Invalid payment method." });
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(cancellationToken);

        var bill = await _db.Bills
            .FirstOrDefaultAsync(
                b => b.Id == billId &&
                     b.CustomerId == user.DomainUserId,
                cancellationToken);

        if (bill is null)
            return NotFound(new { message = "Bill not found for this customer." });

        if (bill.Status == BillStatus.Paid)
            return BadRequest(new { message = "This bill has already been paid." });

        var existingPayment = await _db.Payments.AnyAsync(
            p => p.BillId == bill.Id &&
                 p.CustomerId == user.DomainUserId &&
                 p.Status == PaymentStatus.Success,
            cancellationToken);

        if (existingPayment)
        {
            return BadRequest(new
            {
                message = "A successful payment already exists for this bill."
            });
        }

        var paidAt = DateTime.UtcNow;

        var payment = new Payment
        {
            BillId = bill.Id,
            CustomerId = user.DomainUserId,
            Amount = bill.TotalAmount,
            PaymentMethod = paymentMethod,
            TransactionId = $"MDMS-{Guid.NewGuid():N}",
            Status = PaymentStatus.Success,
            PaidAt = paidAt
        };

        bill.Status = BillStatus.Paid;
        bill.PaidOnDate = paidAt;

        _db.Payments.Add(payment);

        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return Ok(new
        {
            id = payment.Id.ToString(),
            billId = payment.BillId.ToString(),
            customerId = payment.CustomerId.ToString(),
            amount = payment.Amount,
            paymentMethod = payment.PaymentMethod,
            transactionId = payment.TransactionId,
            status = payment.Status.ToString(),
            paidAt = payment.PaidAt
        });
    }

    private async Task<CurrentUserContext> RequireActiveUserAsync(
        CancellationToken cancellationToken)
    {
        var user = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException(
                "User account is not available.");

        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException(
                "This account is deactivated.");
        }

        return user;
    }
}

public sealed class CreatePaymentRequest
{
    public string BillId { get; set; } = string.Empty;
    public string PaymentMethod { get; set; } = string.Empty;
}
