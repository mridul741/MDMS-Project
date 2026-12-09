using System.ComponentModel.DataAnnotations;

namespace MDMS.Application.DTOs.Payments;

/// <summary>Starts a Razorpay checkout order for one customer bill.</summary>
public sealed record CreateRazorpayOrderRequest
{
    [Range(1, int.MaxValue)]
    public int BillId { get; init; }
}

/// <summary>Returns the public checkout details for a Razorpay order.</summary>
public sealed record RazorpayOrderResponse(
    string KeyId,
    string OrderId,
    string BillId,
    long Amount,
    string Currency);

/// <summary>Verifies the payment response returned by Razorpay Checkout.</summary>
public sealed record VerifyRazorpayPaymentRequest
{
    [Range(1, int.MaxValue)]
    public int BillId { get; init; }

    [Required, StringLength(100, MinimumLength = 8)]
    public required string RazorpayOrderId { get; init; }

    [Required, StringLength(100, MinimumLength = 8)]
    public required string RazorpayPaymentId { get; init; }

    [Required, StringLength(128, MinimumLength = 64)]
    public required string RazorpaySignature { get; init; }
}

/// <summary>Records a payment attempt that Razorpay reports as failed.</summary>
public sealed record RecordRazorpayFailureRequest
{
    [Range(1, int.MaxValue)]
    public int BillId { get; init; }

    [Required, StringLength(100, MinimumLength = 8)]
    public required string RazorpayOrderId { get; init; }

    [Required, StringLength(100, MinimumLength = 8)]
    public required string RazorpayPaymentId { get; init; }
}

/// <summary>Represents a payment saved for a customer bill.</summary>
public sealed record PaymentResponse(
    string Id,
    string BillId,
    string CustomerId,
    decimal Amount,
    string PaymentMethod,
    string TransactionId,
    string Status,
    DateTimeOffset PaidAt);
