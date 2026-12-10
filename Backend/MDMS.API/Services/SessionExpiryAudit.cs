using MDMS.Application.Interfaces;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace MDMS.API.Services;

/// <summary>
/// Records a LOGOUT (reason "session-expired") the first time a request arrives with an expired
/// access token. The browser cannot do this itself (its token is no longer accepted), so the
/// server notices it here. Each token is recorded at most once.
/// </summary>
public static class SessionExpiryAudit
{
    private static readonly TimeSpan RememberFor = TimeSpan.FromHours(12);

    public static async Task OnAuthenticationFailedAsync(AuthenticationFailedContext context)
    {
        if (context.Exception is not SecurityTokenExpiredException)
        {
            return;
        }

        try
        {
            var header = context.Request.Headers.Authorization.ToString();
            const string prefix = "Bearer ";
            if (!header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            var token = new JsonWebTokenHandler().ReadJsonWebToken(header[prefix.Length..].Trim());
            var services = context.HttpContext.RequestServices;
            var cache = services.GetRequiredService<IMemoryCache>();
            var key = $"session-expired:{token.Id}:{token.Subject}";
            if (cache.TryGetValue(key, out _))
            {
                return;
            }

            cache.Set(key, true, RememberFor);

            if (!int.TryParse(token.Subject, out var identityUserId))
            {
                return;
            }

            var db = services.GetRequiredService<MdmsDbContext>();
            var user = await db.Users
                .AsNoTracking()
                .Where(u => u.IdentityUserId == identityUserId)
                .Select(u => new { u.Id, u.Name, u.Role })
                .FirstOrDefaultAsync(context.HttpContext.RequestAborted);
            if (user is null)
            {
                return;
            }

            await services.GetRequiredService<IAuditLogger>().LogAsync(new AuditEntry(
                AuditActions.Logout,
                "Session",
                null,
                "Session expired; signed out automatically",
                ActorId: user.Id,
                ActorName: user.Name,
                ActorRole: user.Role.ToString(),
                Metadata: new Dictionary<string, object?>
                {
                    ["reason"] = "session-expired",
                    ["expiredAtUtc"] = token.ValidTo
                }));
        }
        catch (Exception exception)
        {
            // Auditing must never affect authentication.
            context.HttpContext.RequestServices
                .GetRequiredService<ILoggerFactory>()
                .CreateLogger(typeof(SessionExpiryAudit))
                .LogDebug(exception, "Could not record session expiry.");
        }
    }
}
