namespace MDMS.Application.Interfaces;

public sealed record CurrentUserContext(
    int DomainUserId,
    int IdentityUserId,
    string Role,
    int? ZoneId,
    bool IsActive);

public interface ICurrentUserService
{
    int? IdentityUserId { get; }
    string? Role { get; }
    Task<CurrentUserContext?> GetCurrentUserAsync(CancellationToken ct = default);
}
