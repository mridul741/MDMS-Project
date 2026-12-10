using System.Text.Json;
using MDMS.API.Services;
using MDMS.Application.Interfaces;
using MDMS.Application.Settings;
using MDMS.Domain.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace MDMS.API.Controllers;

/// <summary>An audit event sent by the frontend (logAudit) or the simulator.</summary>
public sealed class AuditEventRequestDto
{
    public string? Action { get; set; }
    public string? ResourceType { get; set; }
    public string? ResourceId { get; set; }
    public string? Description { get; set; }
    /// <summary>SUCCESS (default) or FAILURE.</summary>
    public string? Result { get; set; }
    /// <summary>Optional JSON object (max ~4 KB).</summary>
    public JsonElement? Metadata { get; set; }
}

/// <summary>
/// Write endpoint for client-side audit events (POST /api/audit-logs). The actor is always taken
/// from the caller's sign-in (JWT) — or "simulator" for a valid X-Ingest-Key — never from the
/// request body, so events cannot be attributed to someone else.
/// </summary>
[ApiController]
[AllowAnonymous]
[Route("api/audit-logs")]
public sealed class AuditEventsController : ControllerBase
{
    private const int MaxMetadataBytes = 4000;

    private readonly IAuditLogger _audit;
    private readonly ICurrentUserService _currentUser;
    private readonly ReadingIngestionSettings _ingestion;
    private readonly IHostEnvironment _environment;

    public AuditEventsController(
        IAuditLogger audit,
        ICurrentUserService currentUser,
        IOptions<ReadingIngestionSettings> ingestion,
        IHostEnvironment environment)
    {
        _audit = audit;
        _currentUser = currentUser;
        _ingestion = ingestion.Value;
        _environment = environment;
    }

    [HttpPost]
    public async Task<IActionResult> LogEvent([FromBody] AuditEventRequestDto request, CancellationToken cancellationToken)
    {
        int? actorId = null;
        string actorName;
        string actorRole;
        string source;

        if (User.Identity?.IsAuthenticated == true)
        {
            var user = await _currentUser.GetCurrentUserAsync(cancellationToken);
            if (user is null || !user.IsActive)
            {
                return Unauthorized(Problem401("Session is no longer active."));
            }

            actorId = user.DomainUserId;
            actorName = string.Empty; // looked up by IAuditLogger
            actorRole = user.Role;
            source = "web";
        }
        else if (IngestKey.Expected(_ingestion, _environment) is { } expected && IngestKey.Matches(Request, expected))
        {
            actorName = "simulator";
            actorRole = AuditRoles.System;
            source = "simulator";
        }
        else
        {
            return Unauthorized(Problem401("Sign in, or send a valid X-Ingest-Key."));
        }

        var action = request.Action?.Trim().ToUpperInvariant() ?? string.Empty;
        if (!AuditActions.IsValid(action))
        {
            return BadRequest(Problem400("action must be an UPPER_SNAKE_CASE code such as UPDATE or EXPORT."));
        }

        if (string.IsNullOrWhiteSpace(request.ResourceType) || request.ResourceType.Length > 60)
        {
            return BadRequest(Problem400("resourceType is required (max 60 characters)."));
        }

        var success = request.Result?.Trim().ToUpperInvariant() switch
        {
            null or "" or "SUCCESS" => true,
            "FAILURE" => false,
            _ => (bool?)null
        };
        if (success is null)
        {
            return BadRequest(Problem400("result must be SUCCESS or FAILURE."));
        }

        var metadata = new Dictionary<string, object?>();
        if (request.Metadata is { ValueKind: not JsonValueKind.Null and not JsonValueKind.Undefined } element)
        {
            if (element.ValueKind != JsonValueKind.Object || element.GetRawText().Length > MaxMetadataBytes)
            {
                return BadRequest(Problem400($"metadata must be a JSON object of at most {MaxMetadataBytes} characters."));
            }

            foreach (var property in element.EnumerateObject())
            {
                metadata[property.Name] = property.Value.Clone();
            }
        }

        metadata["source"] = source;

        var logged = await _audit.LogAsync(new AuditEntry(
            action,
            request.ResourceType.Trim(),
            request.ResourceId,
            request.Description ?? string.Empty,
            Success: success.Value,
            ActorId: actorId,
            ActorName: actorName,
            ActorRole: actorRole,
            Metadata: metadata), cancellationToken);

        return Accepted(new { logged });
    }

    private static ProblemDetails Problem400(string detail) =>
        new() { Status = StatusCodes.Status400BadRequest, Title = "Bad Request", Detail = detail };

    private static ProblemDetails Problem401(string detail) =>
        new() { Status = StatusCodes.Status401Unauthorized, Title = "Unauthorized", Detail = detail };
}
