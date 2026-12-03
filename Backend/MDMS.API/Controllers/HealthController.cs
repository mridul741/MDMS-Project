using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class HealthController : ControllerBase
{
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;

    public HealthController(IConfiguration configuration, IHostEnvironment environment)
    {
        _configuration = configuration;
        _environment = environment;
    }

    [HttpGet]
    public IActionResult Get()
    {
        var hasConnectionString = !string.IsNullOrWhiteSpace(
            _configuration.GetConnectionString("DefaultConnection"));

        return Ok(new
        {
            status = "Healthy",
            service = "MDMS.API",
            environment = _environment.EnvironmentName,
            databaseConfigured = hasConnectionString,
            timestampUtc = DateTime.UtcNow
        });
    }
}
