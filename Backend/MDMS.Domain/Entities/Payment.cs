
using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Payment
{
    public int Id { get; set; }
    public int BillId { get; set; }
    public int CustomerId { get; set; }
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = string.Empty;
    public string? RazorpayOrderId { get; set; }
    public string TransactionId { get; set; } = string.Empty;
    public PaymentStatus Status { get; set; } = PaymentStatus.Success;
    public DateTime PaidAt { get; set; }

    public Bill Bill { get; set; } = null!;
    public User Customer { get; set; } = null!;
}
