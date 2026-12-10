namespace MDMS.Application.Settings;

/// <summary>
/// Settings for machine-to-machine meter reading ingestion (smart meters, head-end systems,
/// and the development reading simulator). Bound from the "ReadingIngestion" section.
/// </summary>
public sealed class ReadingIngestionSettings
{
    public const string SectionName = "ReadingIngestion";

    /// <summary>
    /// Key used only when running in Development and no <see cref="ApiKey"/> is configured,
    /// so the simulator works out of the box. Never accepted outside Development.
    /// </summary>
    public const string DevelopmentDefaultApiKey = "mdms-dev-ingest-key";

    /// <summary>Shared secret expected in the X-Ingest-Key header.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Maximum number of readings accepted in one ingest request.</summary>
    public int MaxBatchSize { get; set; } = 500;
}
