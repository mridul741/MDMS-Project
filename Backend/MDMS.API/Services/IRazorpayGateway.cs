using System.Text.Json.Serialization;

namespace MDMS.API.Services;

public interface IRazorpayGateway
{
    bool IsConfigured { get; }
    string KeyId { get; }

    Task<RazorpayOrderInfo> CreateOrderAsync(
        long amountInPaise,
        string receipt,
        int billId,
        int customerId,
        CancellationToken cancellationToken);

    Task<RazorpayOrderInfo> GetOrderAsync(
        string orderId,
        CancellationToken cancellationToken);

    Task<RazorpayPaymentInfo> GetPaymentAsync(
        string paymentId,
        CancellationToken cancellationToken);

    bool VerifySignature(
        string orderId,
        string paymentId,
        string signature);
}

public sealed record RazorpayOrderInfo(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("amount")] long Amount,
    [property: JsonPropertyName("currency")] string Currency,
    [property: JsonPropertyName("receipt")] string Receipt,
    [property: JsonPropertyName("status")] string Status);

public sealed record RazorpayPaymentInfo(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("order_id")] string? OrderId,
    [property: JsonPropertyName("amount")] long Amount,
    [property: JsonPropertyName("currency")] string Currency,
    [property: JsonPropertyName("method")] string Method,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("captured")] bool Captured);
