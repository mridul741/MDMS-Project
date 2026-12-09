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
public enum AlertSeverity
{
    Critical = 1,
    Warning = 2,
    Info = 3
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
    PaymentFailed = 6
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
