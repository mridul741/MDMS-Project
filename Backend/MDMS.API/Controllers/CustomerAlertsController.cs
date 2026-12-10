using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

/// <summary>Read-only alerts on the signed-in customer's own meters.</summary>
[ApiController]
[Authorize(Policy = "EndUserOnly")]
[Route("api/my/alerts")]
public sealed class CustomerAlertsController : ControllerBase
{
    private readonly IAlertWorkflowService _alertWorkflow;
    private readonly ICurrentUserService _currentUser;

    public CustomerAlertsController(IAlertWorkflowService alertWorkflow, ICurrentUserService currentUser)
    {
        _alertWorkflow = alertWorkflow;
        _currentUser = currentUser;
    }

    /// <summary>Most urgent first; optional ?status=Open|Acknowledged|Resolved, ?limit (max 200).</summary>
    [HttpGet]
    public async Task<IActionResult> GetMyAlerts(
        [FromQuery] string? status = null,
        [FromQuery] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var user = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        return Ok(await _alertWorkflow.GetCustomerAlertsAsync(user.DomainUserId, status, limit, cancellationToken));
    }
}
