
using System.Data;
using MDMS.API.Services;
using MDMS.Application.DTOs.Payments;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class PaymentsController : ControllerBase
{
    private readonly MdmsDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IEmailService _emailService;
    private readonly IRazorpayGateway _razorpayGateway;
    private readonly ILogger<PaymentsController> _logger;

    public PaymentsController(
        MdmsDbContext db,
        ICurrentUserService currentUser,
        IEmailService emailService,
        IRazorpayGateway razorpayGateway,
        ILogger<PaymentsController> logger)
    {
        _db = db;
        _currentUser = currentUser;
        _emailService = emailService;
        _razorpayGateway = razorpayGateway;
        _logger = logger;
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
            {
                return BadRequest(new
                {
                    message = "Invalid bill ID."
                });
            }

            query = query.Where(p => p.BillId == parsedBillId);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<PaymentStatus>(
                status, true, out var parsedStatus))
            {
                return BadRequest(new
                {
                    message = "Invalid payment status."
                });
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
    [HttpPost("orders")]
    public async Task<ActionResult<RazorpayOrderResponse>> CreateOrder(
        [FromBody] CreateRazorpayOrderRequest request,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        if (!_razorpayGateway.IsConfigured)
        {
            return Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "Razorpay is not configured",
                detail: "Configure Razorpay test credentials in backend User Secrets.");
        }

        var bill = await _db.Bills.FirstOrDefaultAsync(
            item => item.Id == request.BillId &&
                    item.CustomerId == user.DomainUserId,
            cancellationToken);

        if (bill is null)
        {
            return NotFound(new { message = "Bill not found for this customer." });
        }

        if (bill.Status == BillStatus.Paid)
        {
            return Conflict(new { message = "This bill has already been paid." });
        }

        var hasSuccessfulPayment = await _db.Payments.AnyAsync(
            payment => payment.BillId == bill.Id &&
                       payment.CustomerId == user.DomainUserId &&
                       payment.Status == PaymentStatus.Success,
            cancellationToken);

        if (hasSuccessfulPayment)
        {
            return Conflict(new
            {
                message = "A successful payment already exists for this bill."
            });
        }

        var expectedAmount = CalculateAmountToPay(bill, DateTime.UtcNow.Date);
        var amountInPaise = ToPaise(expectedAmount);
        if (amountInPaise < 100)
        {
            return BadRequest(new { message = "The bill amount is below Razorpay's minimum." });
        }

        var receiptPrefix = $"mdms-{user.DomainUserId}-{bill.Id}-";
        var receipt = $"{receiptPrefix}{Guid.NewGuid():N}"[..(receiptPrefix.Length + 8)];

        try
        {
            var order = await _razorpayGateway.CreateOrderAsync(
                amountInPaise,
                receipt,
                bill.Id,
                user.DomainUserId,
                cancellationToken);

            if (string.IsNullOrWhiteSpace(order.Id) ||
                order.Amount != amountInPaise ||
                !string.Equals(order.Currency, "INR", StringComparison.Ordinal) ||
                !string.Equals(order.Receipt, receipt, StringComparison.Ordinal))
            {
                _logger.LogError(
                    "Razorpay returned an order that did not match bill {BillId}.",
                    bill.Id);
                return Problem(
                    statusCode: StatusCodes.Status502BadGateway,
                    title: "Payment provider error",
                    detail: "Razorpay returned an order that did not match this bill.");
            }

            return Ok(new RazorpayOrderResponse(
                _razorpayGateway.KeyId,
                order.Id,
                bill.Id.ToString(),
                order.Amount,
                order.Currency));
        }
        catch (RazorpayGatewayException exception)
        {
            _logger.LogWarning(
                exception,
                "Unable to create a Razorpay order for bill {BillId}.",
                bill.Id);
            return Problem(
                statusCode: StatusCodes.Status502BadGateway,
                title: "Payment provider unavailable",
                detail: exception.Message);
        }
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpPost("failures")]
    public async Task<ActionResult<PaymentResponse>> RecordFailedPayment(
        [FromBody] RecordRazorpayFailureRequest request,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        if (!_razorpayGateway.IsConfigured)
        {
            return Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "Razorpay is not configured",
                detail: "Configure Razorpay test credentials in backend User Secrets.");
        }

        var bill = await _db.Bills.FirstOrDefaultAsync(
            item => item.Id == request.BillId &&
                    item.CustomerId == user.DomainUserId,
            cancellationToken);

        if (bill is null)
        {
            return NotFound(new { message = "Bill not found for this customer." });
        }

        var existingPayment = await _db.Payments.FirstOrDefaultAsync(
            payment => payment.TransactionId == request.RazorpayPaymentId,
            cancellationToken);
        if (existingPayment is not null)
        {
            if (existingPayment.BillId == bill.Id &&
                existingPayment.CustomerId == user.DomainUserId &&
                existingPayment.Status == PaymentStatus.Failed)
            {
                return Ok(ToResponse(existingPayment));
            }

            return Conflict(new { message = "This payment attempt was already recorded." });
        }

        if (bill.Status == BillStatus.Paid)
        {
            return Conflict(new { message = "This bill has already been paid." });
        }

        var amountInPaise = ToPaise(
            CalculateAmountToPay(bill, DateTime.UtcNow.Date));
        var receiptPrefix = $"mdms-{user.DomainUserId}-{bill.Id}-";

        RazorpayOrderInfo order;
        RazorpayPaymentInfo gatewayPayment;
        try
        {
            order = await _razorpayGateway.GetOrderAsync(
                request.RazorpayOrderId,
                cancellationToken);
            gatewayPayment = await _razorpayGateway.GetPaymentAsync(
                request.RazorpayPaymentId,
                cancellationToken);
        }
        catch (RazorpayGatewayException exception)
        {
            _logger.LogWarning(
                exception,
                "Unable to validate failed Razorpay payment for bill {BillId}.",
                bill.Id);
            return Problem(
                statusCode: StatusCodes.Status502BadGateway,
                title: "Payment verification unavailable",
                detail: exception.Message);
        }

        var paymentMatchesBill =
            !string.IsNullOrEmpty(order.Receipt) &&
            order.Receipt.StartsWith(receiptPrefix, StringComparison.Ordinal) &&
            string.Equals(order.Id, request.RazorpayOrderId, StringComparison.Ordinal) &&
            string.Equals(
                gatewayPayment.Id,
                request.RazorpayPaymentId,
                StringComparison.Ordinal) &&
            order.Amount == amountInPaise &&
            string.Equals(order.Currency, "INR", StringComparison.Ordinal) &&
            string.Equals(
                gatewayPayment.OrderId,
                request.RazorpayOrderId,
                StringComparison.Ordinal) &&
            gatewayPayment.Amount == amountInPaise &&
            string.Equals(gatewayPayment.Currency, "INR", StringComparison.Ordinal);

        if (!paymentMatchesBill)
        {
            return BadRequest(new
            {
                message = "The Razorpay payment attempt does not match this bill."
            });
        }

        if (!string.Equals(
                gatewayPayment.Status,
                "failed",
                StringComparison.OrdinalIgnoreCase) ||
            gatewayPayment.Captured)
        {
            return Conflict(new
            {
                message = "Razorpay does not report this payment as failed."
            });
        }

        var paymentMethod = MapPaymentMethod(gatewayPayment.Method);
        if (paymentMethod is null)
        {
            return BadRequest(new
            {
                message = "Razorpay returned an unsupported payment method."
            });
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var currentBill = await _db.Bills.FirstOrDefaultAsync(
            item => item.Id == bill.Id &&
                    item.CustomerId == user.DomainUserId,
            cancellationToken);

        if (currentBill is null)
        {
            return NotFound(new { message = "Bill not found for this customer." });
        }

        var duplicatePayment = await _db.Payments.FirstOrDefaultAsync(
            payment => payment.TransactionId == request.RazorpayPaymentId,
            cancellationToken);
        if (duplicatePayment is not null)
        {
            if (duplicatePayment.BillId == currentBill.Id &&
                duplicatePayment.CustomerId == user.DomainUserId &&
                duplicatePayment.Status == PaymentStatus.Failed)
            {
                return Ok(ToResponse(duplicatePayment));
            }

            return Conflict(new { message = "This payment attempt was already recorded." });
        }

        if (currentBill.Status == BillStatus.Paid)
        {
            return Conflict(new { message = "This bill has already been paid." });
        }

        var currentAmount = CalculateAmountToPay(currentBill, DateTime.UtcNow.Date);
        if (ToPaise(currentAmount) != amountInPaise)
        {
            return Conflict(new
            {
                message = "The bill amount changed during checkout. Refresh and try again."
            });
        }

        var attemptedAt = DateTime.UtcNow;
        var payment = new Payment
        {
            BillId = currentBill.Id,
            CustomerId = user.DomainUserId,
            Amount = currentAmount,
            PaymentMethod = paymentMethod,
            TransactionId = gatewayPayment.Id,
            Status = PaymentStatus.Failed,
            PaidAt = attemptedAt
        };
        _db.Payments.Add(payment);

        var customer = await _db.Users
            .Where(item => item.Id == user.DomainUserId)
            .Select(item => new { item.Name, item.Email })
            .FirstOrDefaultAsync(cancellationToken);
        var customerName = customer?.Name ?? "Customer";
        var notificationMessage =
            $"Your payment attempt of ₹{payment.Amount:N2} for bill {currentBill.Id} failed. Please retry the payment.";

        _db.Notifications.Add(new Notification
        {
            UserId = user.DomainUserId,
            Category = NotificationCategory.PaymentFailed,
            Title = "Payment Failed",
            Message = notificationMessage,
            IsRead = false,
            Timestamp = attemptedAt
        });

        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"PAY-{Guid.NewGuid():N}"[..30],
            Timestamp = attemptedAt,
            UserId = user.DomainUserId,
            UserName = customerName,
            Action = "Payment Failed",
            Resource = $"Bill:{currentBill.Id}",
            Status = AuditStatus.Failed
        });

        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var preferences = await _db.UserNotificationPreferences
            .AsNoTracking()
            .FirstOrDefaultAsync(
                preference => preference.UserId == user.DomainUserId,
                cancellationToken);

        if (preferences?.EmailEnabled == true)
        {
            try
            {
                await _emailService.SendNotificationEmailAsync(
                    customer?.Email ?? string.Empty,
                    customerName,
                    "Payment failed",
                    notificationMessage,
                    cancellationToken);
            }
            catch (Exception exception)
            {
                _logger.LogError(
                    exception,
                    "Payment failure email notification failed for customer {CustomerId}.",
                    user.DomainUserId);
            }
        }

        if (preferences?.SmsEnabled == true)
        {
            _logger.LogInformation(
                "Simulated payment SMS notification for customer {CustomerId}: {Message}",
                user.DomainUserId,
                notificationMessage);
        }

        return Ok(ToResponse(payment));
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpPost("verify")]
    public async Task<ActionResult<PaymentResponse>> VerifyPayment(
        [FromBody] VerifyRazorpayPaymentRequest request,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        if (!_razorpayGateway.IsConfigured)
        {
            return Problem(
                statusCode: StatusCodes.Status503ServiceUnavailable,
                title: "Razorpay is not configured",
                detail: "Configure Razorpay test credentials in backend User Secrets.");
        }

        var bill = await _db.Bills.FirstOrDefaultAsync(
            item => item.Id == request.BillId &&
                    item.CustomerId == user.DomainUserId,
            cancellationToken);

        if (bill is null)
        {
            return NotFound(new { message = "Bill not found for this customer." });
        }

        var existingPayment = await _db.Payments.FirstOrDefaultAsync(
            payment => payment.BillId == bill.Id &&
                       payment.CustomerId == user.DomainUserId &&
                       payment.TransactionId == request.RazorpayPaymentId &&
                       payment.Status == PaymentStatus.Success,
            cancellationToken);

        if (existingPayment is not null)
        {
            return Ok(ToResponse(existingPayment));
        }

        if (bill.Status == BillStatus.Paid)
        {
            return Conflict(new { message = "This bill has already been paid." });
        }

        if (!_razorpayGateway.VerifySignature(
                request.RazorpayOrderId,
                request.RazorpayPaymentId,
                request.RazorpaySignature))
        {
            return BadRequest(new { message = "Razorpay payment signature is invalid." });
        }

        var expectedAmount = CalculateAmountToPay(bill, DateTime.UtcNow.Date);
        var amountInPaise = ToPaise(expectedAmount);
        var receiptPrefix = $"mdms-{user.DomainUserId}-{bill.Id}-";

        RazorpayOrderInfo order;
        RazorpayPaymentInfo gatewayPayment;
        try
        {
            order = await _razorpayGateway.GetOrderAsync(
                request.RazorpayOrderId,
                cancellationToken);
            gatewayPayment = await _razorpayGateway.GetPaymentAsync(
                request.RazorpayPaymentId,
                cancellationToken);
        }
        catch (RazorpayGatewayException exception)
        {
            _logger.LogWarning(
                exception,
                "Unable to verify Razorpay payment for bill {BillId}.",
                bill.Id);
            return Problem(
                statusCode: StatusCodes.Status502BadGateway,
                title: "Payment verification unavailable",
                detail: exception.Message);
        }

        var orderMatchesBill =
            !string.IsNullOrEmpty(order.Receipt) &&
            order.Receipt.StartsWith(receiptPrefix, StringComparison.Ordinal) &&
            string.Equals(order.Id, request.RazorpayOrderId, StringComparison.Ordinal) &&
            string.Equals(
                gatewayPayment.Id,
                request.RazorpayPaymentId,
                StringComparison.Ordinal) &&
            order.Amount == amountInPaise &&
            string.Equals(order.Currency, "INR", StringComparison.Ordinal);
        var paymentMatchesOrder =
            string.Equals(
                gatewayPayment.OrderId,
                request.RazorpayOrderId,
                StringComparison.Ordinal) &&
            gatewayPayment.Amount == amountInPaise &&
            string.Equals(gatewayPayment.Currency, "INR", StringComparison.Ordinal);

        if (!orderMatchesBill || !paymentMatchesOrder)
        {
            return BadRequest(new
            {
                message = "The Razorpay payment does not match this bill."
            });
        }

        if (!string.Equals(order.Status, "paid", StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(
                gatewayPayment.Status,
                "captured",
                StringComparison.OrdinalIgnoreCase) ||
            !gatewayPayment.Captured)
        {
            return Conflict(new
            {
                message = "Razorpay has not captured this payment yet. Please retry shortly."
            });
        }

        var paymentMethod = MapPaymentMethod(gatewayPayment.Method);
        if (paymentMethod is null)
        {
            return BadRequest(new
            {
                message = "Razorpay returned an unsupported payment method."
            });
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var currentBill = await _db.Bills.FirstOrDefaultAsync(
            item => item.Id == bill.Id &&
                    item.CustomerId == user.DomainUserId,
            cancellationToken);

        if (currentBill is null)
        {
            return NotFound(new { message = "Bill not found for this customer." });
        }

        var duplicatePayment = await _db.Payments.FirstOrDefaultAsync(
            payment => payment.BillId == currentBill.Id &&
                       payment.CustomerId == user.DomainUserId &&
                       payment.TransactionId == request.RazorpayPaymentId &&
                       payment.Status == PaymentStatus.Success,
            cancellationToken);

        if (duplicatePayment is not null)
        {
            return Ok(ToResponse(duplicatePayment));
        }

        if (currentBill.Status == BillStatus.Paid)
        {
            return Conflict(new { message = "This bill has already been paid." });
        }

        var currentAmount = CalculateAmountToPay(currentBill, DateTime.UtcNow.Date);
        if (ToPaise(currentAmount) != amountInPaise)
        {
            return Conflict(new
            {
                message = "The bill amount changed during checkout. Refresh and try again."
            });
        }

        var hasAnotherSuccessfulPayment = await _db.Payments.AnyAsync(
            payment => payment.BillId == currentBill.Id &&
                       payment.CustomerId == user.DomainUserId &&
                       payment.Status == PaymentStatus.Success,
            cancellationToken);

        if (hasAnotherSuccessfulPayment)
        {
            return Conflict(new
            {
                message = "A successful payment already exists for this bill."
            });
        }

        var paidAt = DateTime.UtcNow;
        var payment = new Payment
        {
            BillId = currentBill.Id,
            CustomerId = user.DomainUserId,
            Amount = currentAmount,
            PaymentMethod = paymentMethod,
            TransactionId = gatewayPayment.Id,
            Status = PaymentStatus.Success,
            PaidAt = paidAt
        };

        currentBill.Status = BillStatus.Paid;
        currentBill.PaidOnDate = paidAt;
        _db.Payments.Add(payment);

        var customer = await _db.Users
            .Where(item => item.Id == user.DomainUserId)
            .Select(item => new { item.Name, item.Email })
            .FirstOrDefaultAsync(cancellationToken);
        var customerName = customer?.Name ?? "Customer";
        var notificationMessage =
            $"Your payment of ₹{payment.Amount:N2} for bill {currentBill.Id} was successful.";

        _db.Notifications.Add(new Notification
        {
            UserId = user.DomainUserId,
            Category = NotificationCategory.PaymentReceived,
            Title = "Payment Successful",
            Message = notificationMessage,
            IsRead = false,
            Timestamp = paidAt
        });

        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"PAY-{Guid.NewGuid():N}"[..30],
            Timestamp = paidAt,
            UserId = user.DomainUserId,
            UserName = customerName,
            Action = "Payment Successful",
            Resource = $"Bill:{currentBill.Id}",
            Status = AuditStatus.Success
        });

        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var preferences = await _db.UserNotificationPreferences
            .AsNoTracking()
            .FirstOrDefaultAsync(
                preference => preference.UserId == user.DomainUserId,
                cancellationToken);

        if (preferences?.EmailEnabled == true)
        {
            try
            {
                await _emailService.SendNotificationEmailAsync(
                    customer?.Email ?? string.Empty,
                    customerName,
                    "Payment successful",
                    notificationMessage,
                    cancellationToken);
            }
            catch (Exception exception)
            {
                _logger.LogError(
                    exception,
                    "Payment email notification failed for customer {CustomerId}.",
                    user.DomainUserId);
            }
        }

        if (preferences?.SmsEnabled == true)
        {
            _logger.LogInformation(
                "Simulated payment SMS notification for customer {CustomerId}: {Message}",
                user.DomainUserId,
                notificationMessage);
        }

        return Ok(ToResponse(payment));
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpGet("{id:int}/receipt")]
    public async Task<IActionResult> DownloadPaymentReceipt(
        int id,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);

        var payment = await _db.Payments
            .AsNoTracking()
            .Include(p => p.Customer)
            .Include(p => p.Bill)
                .ThenInclude(b => b.Meter)
            .FirstOrDefaultAsync(
                p => p.Id == id &&
                     p.CustomerId == user.DomainUserId,
                cancellationToken);

        if (payment is null)
        {
            return NotFound(new
            {
                message = "Payment not found."
            });
        }

        if (payment.Status != PaymentStatus.Success)
        {
            return BadRequest(new
            {
                message = "Receipt is available only for successful payments."
            });
        }

        QuestPDF.Settings.License = LicenseType.Community;

        var pdf = Document.Create(document =>
        {
            document.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(40);
                page.DefaultTextStyle(x => x.FontSize(11));

                page.Header()
                    .Column(column =>
                    {
                        column.Item()
                            .Text("MDMS")
                            .FontSize(26)
                            .Bold();

                        column.Item()
                            .Text("ELECTRICITY PAYMENT RECEIPT")
                            .FontSize(16)
                            .SemiBold();

                        column.Item()
                            .PaddingTop(5)
                            .LineHorizontal(1)
                            .LineColor(Colors.Grey.Lighten1);
                    });

                page.Content()
                    .PaddingVertical(25)
                    .Column(column =>
                    {
                        column.Spacing(14);

                        column.Item()
                            .Text("PAYMENT SUCCESSFUL")
                            .FontSize(14)
                            .Bold()
                            .FontColor(Colors.Green.Darken2);

                        column.Item()
                            .Text($"Receipt Number: MDMS-REC-{payment.Id:D6}");

                        column.Item()
                            .Text($"Transaction ID: {payment.TransactionId}");

                        column.Item()
                            .Text($"Customer: {payment.Customer.Name}");

                        column.Item()
                            .Text($"Customer Email: {payment.Customer.Email}");

                        column.Item()
                            .Text($"Meter Number: {payment.Bill.Meter.MeterNumber}");

                        column.Item()
                            .Text($"Billing Month: {payment.Bill.BillingMonth:MMMM yyyy}");

                        column.Item()
                            .Text($"Payment Date: {payment.PaidAt:dd MMM yyyy, hh:mm tt} UTC");

                        column.Item()
                            .Text($"Payment Method: {payment.PaymentMethod}");

                        column.Item()
                            .PaddingTop(15)
                            .LineHorizontal(1)
                            .LineColor(Colors.Grey.Lighten1);

                        column.Item()
                            .Text($"Amount Paid: ₹{payment.Amount:N2}")
                            .FontSize(20)
                            .Bold();

                        column.Item()
                            .Text("Status: SUCCESS")
                            .Bold()
                            .FontColor(Colors.Green.Darken2);
                    });

                page.Footer()
                    .AlignCenter()
                    .Text("This is a computer-generated payment receipt.")
                    .FontSize(9)
                    .FontColor(Colors.Grey.Darken1);
            });
        }).GeneratePdf();

        return File(
            pdf,
            "application/pdf",
            $"Payment-Receipt-{payment.Id}.pdf");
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

    private static decimal CalculateAmountToPay(Bill bill, DateTime utcToday)
    {
        var isOverdue = bill.Status != BillStatus.Paid &&
                        BillingCalculator.IsOverdue(bill.DueDate, utcToday);
        return bill.TotalAmount +
               (isOverdue ? BillingCalculator.LateFee : 0m);
    }

    private static long ToPaise(decimal amount) =>
        decimal.ToInt64(decimal.Round(
            amount * 100m,
            0,
            MidpointRounding.AwayFromZero));

    private static string? MapPaymentMethod(string? method) =>
        method?.ToLowerInvariant() switch
        {
            "upi" => "UPI",
            "card" => "Card",
            "netbanking" or "net_banking" => "Net Banking",
            _ => null
        };

    private static PaymentResponse ToResponse(Payment payment) =>
        new(
            payment.Id.ToString(),
            payment.BillId.ToString(),
            payment.CustomerId.ToString(),
            payment.Amount,
            payment.PaymentMethod,
            payment.TransactionId,
            payment.Status.ToString(),
            new DateTimeOffset(
                DateTime.SpecifyKind(payment.PaidAt, DateTimeKind.Utc)));
}
