using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class AuditLog
{
    public int Id { get; set; }
    public string LogCode { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; }
    public int? UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string Resource { get; set; } = string.Empty;
    public AuditStatus Status { get; set; } = AuditStatus.Success;

    public User? User { get; set; }
}
