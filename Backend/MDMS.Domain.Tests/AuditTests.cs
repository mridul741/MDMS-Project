using System.Text.Json;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

public sealed class AuditTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Entry_maps_to_the_shared_structure()
    {
        var log = new AuditEntry(
            AuditActions.BillGenerated,
            "Bill",
            "INV-2026-11",
            "Generated bill for Nov 2026",
            ActorId: 1,
            ActorName: "Asha Rao",
            ActorRole: "EnterpriseAdmin",
            Metadata: new Dictionary<string, object?> { ["amount"] = 1234.5m, ["customerId"] = 6 }).ToEntity(Now);

        Assert.StartsWith("AUD-", log.LogCode);
        Assert.Equal(Now, log.Timestamp);
        Assert.Equal(1, log.UserId);
        Assert.Equal("Asha Rao", log.UserName);
        Assert.Equal("EnterpriseAdmin", log.ActorRole);
        Assert.Equal("BILL_GENERATED", log.Action);
        Assert.Equal("Bill", log.ResourceType);
        Assert.Equal("INV-2026-11", log.ResourceId);
        Assert.Equal("Bill/INV-2026-11", log.Resource);
        Assert.Equal(AuditStatus.Success, log.Status);
        using var metadata = JsonDocument.Parse(log.Metadata!);
        Assert.Equal(1234.5m, metadata.RootElement.GetProperty("amount").GetDecimal());
    }

    [Fact]
    public void System_entries_default_to_system_actor_and_failures_are_recorded()
    {
        var log = new AuditEntry(AuditActions.AlertCreated, "Alert", "7", "Alert raised", Success: false).ToEntity(Now);

        Assert.Null(log.UserId);
        Assert.Equal("system", log.UserName);
        Assert.Equal(AuditRoles.System, log.ActorRole);
        Assert.Equal(AuditStatus.Failed, log.Status);
        Assert.Null(log.Metadata);
    }

    [Theory]
    [InlineData("login")]
    [InlineData("Payment Successful")]
    [InlineData("")]
    [InlineData("A")]
    public void Invalid_action_codes_are_rejected(string action)
    {
        Assert.False(AuditActions.IsValid(action));
        Assert.Throws<ArgumentException>(() => new AuditEntry(action, "X", null, "d").ToEntity(Now));
    }

    [Fact]
    public void Long_values_are_clipped_and_oversized_metadata_is_replaced()
    {
        var log = new AuditEntry(
            AuditActions.Update,
            new string('T', 80),
            new string('i', 150),
            new string('d', 700),
            Metadata: new Dictionary<string, object?> { ["blob"] = new string('x', 5000) }).ToEntity(Now);

        Assert.Equal(60, log.ResourceType.Length);
        Assert.Equal(100, log.ResourceId!.Length);
        Assert.Equal(500, log.Description.Length);
        Assert.Contains("truncated", log.Metadata);
    }

    [Theory]
    [InlineData("CREATE_METER", "Meter/MTR-1001", "CREATE", "Meter", "MTR-1001")]
    [InlineData("DEACTIVATE_CUSTOMER", "Customer/c10@mdms.local", "DEACTIVATE", "Customer", "c10@mdms.local")]
    [InlineData("CSV_IMPORT_METERS", "ImportJob/3", "IMPORT", "ImportJob", "3")]
    [InlineData("BULK_DEACTIVATE_METERS", "Meters(3/5)", "DEACTIVATE", "Meters", null)]
    [InlineData("UPDATE_ENTERPRISE_SETTINGS", "EnterpriseSettings", "UPDATE", "EnterpriseSettings", null)]
    [InlineData("CREATE_ALERT", "Alert/25 HIGH_CONSUMPTION MTR-1004 (Low)", "ALERT_CREATED", "Alert", "25")]
    [InlineData("Payment Successful", "Payment/12", "PAYMENT_RECORDED", "Payment", "12")]
    public void Legacy_rows_are_normalized(string action, string resource, string expectedAction, string expectedType, string? expectedId)
    {
        var log = new AuditLog { Action = action, Resource = resource, UserId = 2, UserName = "Priya" };

        AuditNormalizer.Normalize(log);

        Assert.Equal(expectedAction, log.Action);
        Assert.Equal(expectedType, log.ResourceType);
        Assert.Equal(expectedId, log.ResourceId);
        Assert.False(string.IsNullOrWhiteSpace(log.Description));
        Assert.StartsWith("AUD-", log.LogCode);
    }

    [Fact]
    public void Billing_free_text_rows_become_bill_generated()
    {
        var log = new AuditLog { Action = "Monthly bills generated", Resource = "December 2026: 5 bills created", UserId = 1 };

        AuditNormalizer.Normalize(log);

        Assert.Equal(AuditActions.BillGenerated, log.Action);
        Assert.Equal("Bill", log.ResourceType);
        Assert.Null(log.ResourceId);
        Assert.Equal("Monthly bills generated: December 2026: 5 bills created", log.Description);
    }

    [Fact]
    public void Normalized_description_keeps_the_detail()
    {
        var log = new AuditLog { Action = "RESOLVE_ALERT", Resource = "Alert/25 HIGH_CONSUMPTION MTR-1004 Acknowledged→Resolved" };
        AuditNormalizer.Normalize(log);

        Assert.Equal("ALERT_RESOLVE", log.Action);
        Assert.Equal("Resolve alert: HIGH_CONSUMPTION MTR-1004 Acknowledged→Resolved", log.Description);
        Assert.Equal(AuditRoles.System, log.ActorRole); // no user id
    }

    [Fact]
    public void Rows_already_in_the_shared_shape_are_left_alone()
    {
        var log = new AuditEntry(AuditActions.Export, "AuditLogs", null, "Exported 20 rows", ActorId: 1, ActorRole: "EnterpriseAdmin").ToEntity(Now);
        var code = log.LogCode;

        AuditNormalizer.Normalize(log);

        Assert.Equal("EXPORT", log.Action);
        Assert.Equal("AuditLogs", log.ResourceType);
        Assert.Equal("Exported 20 rows", log.Description);
        Assert.Equal(code, log.LogCode);
    }
}
