using System.Security.Cryptography;
using System.Text;
using MDMS.Application.Settings;

namespace MDMS.API.Services;

/// <summary>
/// Machine-client key (X-Ingest-Key) used by the reading simulator / meter feeds.
/// In Development, the documented default key works when none is configured.
/// </summary>
public static class IngestKey
{
    public const string Header = "X-Ingest-Key";

    /// <summary>The expected key, or null when ingestion is not configured (outside Development).</summary>
    public static string? Expected(ReadingIngestionSettings settings, IHostEnvironment environment) =>
        !string.IsNullOrWhiteSpace(settings.ApiKey)
            ? settings.ApiKey
            : environment.IsDevelopment()
                ? ReadingIngestionSettings.DevelopmentDefaultApiKey
                : null;

    /// <summary>Constant-time comparison of the request's key with the expected key.</summary>
    public static bool Matches(HttpRequest request, string expected)
    {
        var provided = request.Headers[Header].ToString();
        return CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(provided)),
            SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
    }
}
