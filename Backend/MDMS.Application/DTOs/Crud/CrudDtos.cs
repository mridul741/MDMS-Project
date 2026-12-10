using System.ComponentModel.DataAnnotations;

namespace MDMS.Application.DTOs.Crud;

public sealed class CreateZoneRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(200)]
    public string Location { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    public string Pincode { get; set; } = string.Empty;

    [MaxLength(500)]
    public string Description { get; set; } = string.Empty;

    public int? AssignedAdminId { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class UpdateZoneRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(200)]
    public string Location { get; set; } = string.Empty;

    [Required, MaxLength(20)]
    public string Pincode { get; set; } = string.Empty;

    [MaxLength(500)]
    public string Description { get; set; } = string.Empty;

    public int? AssignedAdminId { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public uint? ExpectedVersion { get; set; }
}

public sealed class UpdateStatusRequestDto
{
    [Required]
    public string Status { get; set; } = string.Empty;
    public uint? ExpectedVersion { get; set; }
}

public sealed record StatusChangeResponseDto(
    int Id,
    string Status,
    int AffectedCount,
    string Message);

public sealed class CreateMeterRequestDto
{
    [Required, MaxLength(40)]
    public string MeterNumber { get; set; } = string.Empty;

    [Range(1, int.MaxValue)]
    public int OwnerId { get; set; }

    public int? ZoneId { get; set; }

    [Required, MaxLength(300)]
    public string Address { get; set; } = string.Empty;

    [Required, MaxLength(60)]
    public string TariffCategory { get; set; } = "Residential-A";
}

public sealed class UpdateMeterRequestDto
{
    [Range(1, int.MaxValue)]
    public int OwnerId { get; set; }

    [Range(1, int.MaxValue)]
    public int ZoneId { get; set; }

    [Required, MaxLength(300)]
    public string Address { get; set; } = string.Empty;

    [Required, MaxLength(60)]
    public string TariffCategory { get; set; } = string.Empty;

    public uint? ExpectedVersion { get; set; }
}

public sealed class CreateCustomerRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, EmailAddress, MaxLength(200)]
    public string Email { get; set; } = string.Empty;

    [Required, MaxLength(30)]
    public string Phone { get; set; } = string.Empty;
}

public sealed class UpdateCustomerRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(30)]
    public string Phone { get; set; } = string.Empty;

    public uint? ExpectedVersion { get; set; }
}

public sealed class UpdateUserRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(30)]
    public string Phone { get; set; } = string.Empty;

    [Required]
    public string Role { get; set; } = string.Empty;

    public int? ZoneId { get; set; }
    public uint? ExpectedVersion { get; set; }
}

public sealed class UpdateProfileRequestDto
{
    [Required, MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required, MaxLength(30)]
    public string Phone { get; set; } = string.Empty;

    /// <summary>Omit to keep the current setting (the personal-info form does not send these).</summary>
    public bool? EmailNotificationsEnabled { get; set; }
    /// <summary>Omit to keep the current setting.</summary>
    public bool? SmsNotificationsEnabled { get; set; }
}

public sealed class UpdateZoneSettingRequestDto
{
    public int? ZoneId { get; set; }

    [Range(1, 100000)]
    public decimal HighConsumptionThreshold { get; set; }

    [Range(1, 10000)]
    public decimal LowConsumptionThreshold { get; set; }

    [Range(1, 168)]
    public int AbnormalReadingFrequencyHours { get; set; }

    [Range(1, 365)]
    public int InactiveMeterDurationDays { get; set; }

    public bool EmailEnabled { get; set; }
    public bool SmsEnabled { get; set; }
    public uint? ExpectedVersion { get; set; }
}

public sealed class UpdateEnterpriseSettingRequestDto
{
    [Range(30, 3650)]
    public int DataRetentionDays { get; set; }

    [Range(5, 1440)]
    public int AutoLogoutMinutes { get; set; }

    [Range(30, 3650)]
    public int AuditLogRetentionDays { get; set; }

    [Required, MaxLength(80)]
    public string TimeZone { get; set; } = "Asia/Kolkata";

    [Required, MaxLength(20)]
    public string DefaultLanguage { get; set; } = "en-IN";

    [Required, MaxLength(10)]
    public string Currency { get; set; } = "INR";

    /// <summary>Optional; one of EnterpriseDateFormats.All. Omit to keep the current format.</summary>
    [MaxLength(20)]
    public string? DateFormat { get; set; }

    public bool DefaultEmailNotifications { get; set; }
    public bool DefaultSmsNotifications { get; set; }
    public uint? ExpectedVersion { get; set; }
}
