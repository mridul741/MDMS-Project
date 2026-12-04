using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class CurrentUserService : ICurrentUserService
{
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly MdmsDbContext _db;

    public CurrentUserService(IHttpContextAccessor httpContextAccessor, MdmsDbContext db)
    {
        _httpContextAccessor = httpContextAccessor;
        _db = db;
    }

    public int? IdentityUserId
    {
        get
        {
            var user = _httpContextAccessor.HttpContext?.User;
            var raw = user?.FindFirstValue(JwtRegisteredClaimNames.Sub)
                ?? user?.FindFirstValue(ClaimTypes.NameIdentifier);
            return int.TryParse(raw, out var id) ? id : null;
        }
    }

    public string? Role => _httpContextAccessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Role);

    public async Task<CurrentUserContext?> GetCurrentUserAsync(CancellationToken ct = default)
    {
        var identityId = IdentityUserId;
        if (!identityId.HasValue)
        {
            return null;
        }

        var domainUser = await _db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.IdentityUserId == identityId.Value, ct);

        if (domainUser is null)
        {
            return null;
        }

        return new CurrentUserContext(
            DomainUserId: domainUser.Id,
            IdentityUserId: identityId.Value,
            Role: domainUser.Role.ToString(),
            ZoneId: domainUser.ZoneId,
            IsActive: domainUser.Status == EntityStatus.Active);
    }
}
