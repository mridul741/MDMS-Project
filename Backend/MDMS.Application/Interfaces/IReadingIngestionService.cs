using MDMS.Application.DTOs.Readings;

namespace MDMS.Application.Interfaces;

public interface IReadingIngestionService
{
    /// <summary>All meters with the state needed to continue their cumulative registers.</summary>
    Task<IReadOnlyList<IngestMeterDto>> GetMetersAsync(CancellationToken ct = default);

    /// <summary>
    /// Validates and stores a batch of cumulative readings. Invalid items are rejected
    /// individually; valid items are stored and each meter's LastReading is advanced.
    /// </summary>
    Task<IngestReadingsResultDto> IngestAsync(
        IReadOnlyList<IngestReadingItemDto> readings,
        CancellationToken ct = default);
}
