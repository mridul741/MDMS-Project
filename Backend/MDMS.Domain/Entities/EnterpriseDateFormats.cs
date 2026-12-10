namespace MDMS.Domain.Entities;

/// <summary>Date formats an Enterprise Admin can choose (mirrored in src/shared/utils/dateTimeFormat.ts).</summary>
public static class EnterpriseDateFormats
{
    public const string Default = "DD MMM YYYY";

    public static readonly IReadOnlyList<string> All = new[]
    {
        "DD MMM YYYY",
        "DD/MM/YYYY",
        "MM/DD/YYYY",
        "YYYY-MM-DD"
    };

    public static bool IsValid(string? value) => value is not null && All.Contains(value);
}
