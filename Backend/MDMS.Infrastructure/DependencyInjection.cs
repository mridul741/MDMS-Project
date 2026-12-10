using MDMS.Application.Interfaces;
using MDMS.Infrastructure.Data;
using MDMS.Infrastructure.Identity;
using MDMS.Infrastructure.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace MDMS.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException(
                "Connection string 'DefaultConnection' is not configured. Set it via User Secrets or environment variables.");

        services.AddDbContext<MdmsDbContext>(options =>
            options.UseNpgsql(connectionString));

        services
            .AddIdentityCore<ApplicationUser>(options =>
            {
                options.Password.RequiredLength = 8;
                options.Password.RequireDigit = true;
                options.Password.RequireUppercase = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireNonAlphanumeric = true;
                options.User.RequireUniqueEmail = true;
            })
            .AddRoles<IdentityRole<int>>()
            .AddEntityFrameworkStores<MdmsDbContext>()
            .AddDefaultTokenProviders();

        services.AddHttpContextAccessor();
        services.AddSingleton<IDevMailboxService, InMemoryDevMailboxService>();
        services.AddScoped<IEmailService, SmtpEmailService>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<ICurrentUserService, CurrentUserService>();
        services.AddScoped<ICrudWriteService, CrudWriteService>();
        services.AddScoped<IOperationsService, OperationsService>();
        services.AddScoped<IEndUserReadService, EndUserReadService>();
        services.AddScoped<IZoneAdminReadService, ZoneAdminReadService>();
        services.AddScoped<IEnterpriseAdminReadService, EnterpriseAdminReadService>();
        services.AddScoped<IReadingIngestionService, ReadingIngestionService>();
        services.AddScoped<IReadingQueryService, ReadingQueryService>();
        services.AddSingleton<IAuditLogger, AuditLogger>();
        services.AddScoped<AlertNotificationService>();
        services.AddScoped<INotificationPreferenceService, NotificationPreferenceService>();
        services.AddScoped<IAlertEngineService, AlertEngineService>();
        services.AddScoped<IAlertWorkflowService, AlertWorkflowService>();

        return services;
    }
}
