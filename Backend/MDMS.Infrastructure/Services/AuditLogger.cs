using MDMS.Application.Interfaces;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Saves audit entries through a separate DbContext scope, so a failing audit write can never
/// roll back or break the caller's unit of work. All errors are caught and logged.
/// </summary>
public sealed class AuditLogger : IAuditLogger
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<AuditLogger> _logger;

    public AuditLogger(IServiceScopeFactory scopeFactory, ILogger<AuditLogger> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public async Task<bool> LogAsync(AuditEntry entry, CancellationToken ct = default)
    {
        try
        {
            var log = entry.ToEntity(DateTime.UtcNow);

            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<MdmsDbContext>();

            if (entry.ActorId is { } actorId && (string.IsNullOrEmpty(entry.ActorRole) || string.IsNullOrEmpty(entry.ActorName)))
            {
                var actor = await db.Users
                    .AsNoTracking()
                    .Where(u => u.Id == actorId)
                    .Select(u => new { u.Name, u.Role })
                    .FirstOrDefaultAsync(ct);
                if (actor is not null)
                {
                    if (string.IsNullOrEmpty(entry.ActorName)) log.UserName = actor.Name;
                    if (string.IsNullOrEmpty(entry.ActorRole)) log.ActorRole = actor.Role.ToString();
                }
                else if (string.IsNullOrEmpty(log.UserName))
                {
                    log.UserName = $"User {actorId}";
                }
            }

            db.AuditLogs.Add(log);
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            _logger.LogWarning(
                exception,
                "Audit event {Action} on {ResourceType}/{ResourceId} could not be recorded.",
                entry.Action, entry.ResourceType, entry.ResourceId);
            return false;
        }
    }
}
