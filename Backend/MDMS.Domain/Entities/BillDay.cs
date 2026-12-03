namespace MDMS.Domain.Entities;

public sealed class BillDay
{
    public int Id { get; set; }
    public int BillId { get; set; }
    public DateTime Date { get; set; }
    public decimal Reading { get; set; }
    public decimal ConsumptionKwh { get; set; }
    public decimal Cost { get; set; }

    public Bill Bill { get; set; } = null!;
}
