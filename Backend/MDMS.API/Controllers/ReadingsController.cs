using MDMS.API.Services;
using MDMS.Application.DTOs.Readings;
using MDMS.Application.Interfaces;
using MDMS.Application.Settings;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace MDMS.API.Controllers;

/// <summary>
/// Machine-to-machine reading ingestion for smart meters and the development simulator
/// (scripts/reading-simulator.mjs). Authenticated with the X-Ingest-Key header, not a user JWT.
/// </summary>
[ApiController]
[AllowAnonymous]
[Route("api/readings/ingest")]
public sealed class ReadingsController : ControllerBase
{
    public const string IngestKeyHeader = IngestKey.Header;

    private readonly IReadingIngestionService _ingestionService;
    private readonly ReadingIngestionSettings _settings;
    private readonly IHostEnvironment _environment;

    public ReadingsController(
        IReadingIngestionService ingestionService,
        IOptions<ReadingIngestionSettings> settings,
        IHostEnvironment environment)
    {
        _ingestionService = ingestionService;
        _settings = settings.Value;
        _environment = environment;
    }

    /// <summary>Lists meters with their latest register value and reading time.</summary>
    [HttpGet("meters")]
    public async Task<IActionResult> GetMeters(CancellationToken cancellationToken)
    {
        var denied = CheckIngestKey();
        if (denied is not null)
        {
            return denied;
        }

        return Ok(await _ingestionService.GetMetersAsync(cancellationToken));
    }

    /// <summary>Stores a batch of cumulative readings; invalid items are rejected individually.</summary>
    [HttpPost]
    public async Task<IActionResult> Ingest(
        [FromBody] IngestReadingsRequestDto request,
        CancellationToken cancellationToken)
    {
        var denied = CheckIngestKey();
        if (denied is not null)
        {
            return denied;
        }

        var readings = request.Readings ?? Array.Empty<IngestReadingItemDto>();
        if (readings.Count == 0)
        {
            return BadRequest(Problem400("readings must contain at least one item."));
        }

        var maxBatch = Math.Max(1, _settings.MaxBatchSize);
        if (readings.Count > maxBatch)
        {
            return BadRequest(Problem400($"A batch may contain at most {maxBatch} readings."));
        }

        return Ok(await _ingestionService.IngestAsync(readings, cancellationToken));
    }

    private IActionResult? CheckIngestKey()
    {
        var expected = IngestKey.Expected(_settings, _environment);
        if (expected is null)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Status = StatusCodes.Status503ServiceUnavailable,
                Title = "Ingestion disabled",
                Detail = "ReadingIngestion:ApiKey is not configured."
            });
        }

        return IngestKey.Matches(Request, expected)
            ? null
            : Unauthorized(new ProblemDetails
            {
                Status = StatusCodes.Status401Unauthorized,
                Title = "Unauthorized",
                Detail = $"A valid {IngestKeyHeader} header is required."
            });
    }

    private static ProblemDetails Problem400(string detail) => new()
    {
        Status = StatusCodes.Status400BadRequest,
        Title = "Bad Request",
        Detail = detail
    };
}
