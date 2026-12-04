using Microsoft.AspNetCore.Identity;

namespace MDMS.Infrastructure.Identity;

public sealed class ApplicationUser : IdentityUser<int>
{
    public bool IsActive { get; set; } = true;
}
