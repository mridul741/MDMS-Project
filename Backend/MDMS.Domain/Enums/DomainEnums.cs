namespace MDMS.Domain.Enums;

public enum UserRole
{
    EnterpriseAdmin = 1,
    ZoneAdmin = 2,
    Customer = 3
}

public enum EntityStatus
{
    Active = 1,
    Deactivated = 2
}

public enum BillStatus
{
    Paid = 1,
    Pending = 2,
    Overdue = 3
}
public enum PaymentStatus
{
    Success = 1,
    Failed = 2
}
/// <summary>
/// Alert severity, stored as text. "Warning" and "Info" were renamed to Medium and Low
/// (existing rows migrated); see AlertSeverities.ParseFilter for the legacy filter names.
/// </summary>
public enum AlertSeverity
{
    Critical = 1,
    Medium = 2,
    Low = 3,
    High = 4
}

public enum AlertStatus
{
    Open = 1,
    Acknowledged = 2,
    Resolved = 3
}

public enum NotificationCategory
{
    BillGenerated = 1,
    PaymentDueSoon = 2,
    PaymentReceived = 3,
    HighConsumption = 4,
    Maintenance = 5,
    PaymentFailed = 6,
    MeterAlert = 7
}

public enum NotificationChannel
{
    InApp = 1,
    Email = 2,
    Sms = 3
}

public enum NotificationDeliveryStatus
{
    Sent = 1,
    Skipped = 2
}

public enum AuditStatus
{
    Success = 1,
    Failed = 2
}

public enum ImportJobType
{
    Customers = 1,
    Meters = 2
}

public enum ImportJobStatus
{
    Previewed = 1,
    Committed = 2,
    Failed = 3
}
