using MDMS.Application.DTOs.Readings;
using MDMS.Application.Interfaces;

namespace MDMS.API.Services;

/// <summary>
/// Turns optional query filters into the reading scope the current user may see:
/// customers only their own meters, zone admins only their zone, enterprise admins anything.
/// </summary>
public static class ReadingScopeResolver
{
    public static ReadingScope Resolve(
        CurrentUserContext user,
        int? zoneId,
        int? customerId,
        int? meterId)
    {
        switch (user.Role)
        {
            case "Customer":
                if (customerId.HasValue && customerId.Value != user.DomainUserId)
                {
                    throw new UnauthorizedAccessException("Customer cannot access another customer's readings.");
                }

                return new ReadingScope(null, user.DomainUserId, meterId);

            case "ZoneAdmin":
                var ownZone = user.ZoneId
                    ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
                if (zoneId.HasValue && zoneId.Value != ownZone)
                {
                    throw new UnauthorizedAccessException("Zone Admin cannot access readings in another zone.");
                }

                return new ReadingScope(ownZone, customerId, meterId);

            case "EnterpriseAdmin":
                return new ReadingScope(zoneId, customerId, meterId);

            default:
                throw new UnauthorizedAccessException("This role cannot access meter readings.");
        }
    }

    public static int? ParseId(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        if (int.TryParse(value, out var id))
        {
            return id;
        }

        var digits = new string(value.Where(char.IsDigit).ToArray());
        return int.TryParse(digits, out var parsed) ? parsed : null;
    }
}
