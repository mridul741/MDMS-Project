using System.Text.Json;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.Interfaces;
using MDMS.Domain.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Services;

/// <summary>
/// Records a FAILURE audit event when the decorated action fails (validation error, 4xx result
/// or exception). Successful calls are audited by the services themselves, so this only fills the
/// "failed attempt" side. Runs outside the automatic model-validation filter so invalid input is
/// captured too. Requests rejected by authentication/authorization never reach actions and are
/// not recorded here.
/// </summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class AuditOnFailureAttribute : Attribute, IAsyncActionFilter, IOrderedFilter
{
    /// <summary>Use as the action to record ACTIVATE or DEACTIVATE from the requested status.</summary>
    public const string StatusChange = "STATUS_CHANGE";

    public AuditOnFailureAttribute(string action, string resourceType)
    {
        Action = action;
        ResourceType = resourceType;
    }

    public string Action { get; }
    public string ResourceType { get; }

    /// <summary>Lower than ModelStateInvalidFilter (-2000) so validation failures are seen.</summary>
    public int Order => -3000;

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var executed = await next();

        int? statusCode = null;
        string? detail = null;
        if (executed.Exception is { } exception && !executed.ExceptionHandled)
        {
            statusCode = StatusForException(exception);
            detail = exception.Message;
        }
        else if (executed.Result is IStatusCodeActionResult { StatusCode: >= 400 } failed)
        {
            statusCode = failed.StatusCode;
            detail = DescribeResult(executed.Result);
        }

        if (statusCode is null)
        {
            return;
        }

        var http = context.HttpContext;
        var audit = http.RequestServices.GetRequiredService<IAuditLogger>();
        var user = await http.RequestServices.GetRequiredService<ICurrentUserService>()
            .GetCurrentUserAsync(http.RequestAborted);

        var action = ResolveAction(context);
        var resourceId = context.RouteData.Values.TryGetValue("id", out var id) ? id?.ToString()
            : http.Request.Query.TryGetValue("importJobId", out var job) ? job.ToString()
            : null;

        await audit.LogAsync(new AuditEntry(
            action,
            ResourceType,
            resourceId,
            $"{Humanize(action)} {ResourceType}{(resourceId is null ? "" : $" {resourceId}")} failed: {detail ?? $"HTTP {statusCode}"}",
            Success: false,
            ActorId: user?.DomainUserId,
            ActorName: user is null ? "anonymous" : null,
            ActorRole: user?.Role ?? "Unknown",
            Metadata: new Dictionary<string, object?>
            {
                ["status"] = statusCode,
                ["method"] = http.Request.Method,
                ["path"] = http.Request.Path.Value
            }), CancellationToken.None);
    }

    private string ResolveAction(ActionExecutingContext context)
    {
        if (Action != StatusChange)
        {
            return Action;
        }

        var requested = context.ActionArguments.Values.OfType<UpdateStatusRequestDto>().FirstOrDefault()?.Status;
        return string.Equals(requested?.Trim(), "Active", StringComparison.OrdinalIgnoreCase)
            ? AuditActions.Activate
            : AuditActions.Deactivate;
    }

    /// <summary>Same mapping as ExceptionHandlingMiddleware.</summary>
    private static int StatusForException(Exception exception) => exception switch
    {
        System.Security.Authentication.AuthenticationException => 401,
        KeyNotFoundException => 404,
        UnauthorizedAccessException => 403,
        ArgumentException => 400,
        DbUpdateConcurrencyException => 409,
        _ => 500
    };

    private static string? DescribeResult(IActionResult result)
    {
        if (result is not ObjectResult { Value: { } value })
        {
            return null;
        }

        if (value is ValidationProblemDetails validation && validation.Errors.Count > 0)
        {
            return string.Join("; ", validation.Errors.SelectMany(e => e.Value.Select(m => $"{e.Key}: {m}")));
        }

        if (value is ProblemDetails problem)
        {
            return problem.Detail ?? problem.Title;
        }

        try
        {
            using var doc = JsonDocument.Parse(JsonSerializer.Serialize(value));
            foreach (var name in new[] { "detail", "Detail", "message", "Message", "title", "Title" })
            {
                if (doc.RootElement.ValueKind == JsonValueKind.Object &&
                    doc.RootElement.TryGetProperty(name, out var text) &&
                    text.ValueKind == JsonValueKind.String)
                {
                    return text.GetString();
                }
            }
        }
        catch (JsonException)
        {
            // fall through
        }

        return null;
    }

    private static string Humanize(string action) =>
        action.Length == 0 ? action : char.ToUpperInvariant(action[0]) + action[1..].ToLowerInvariant().Replace('_', ' ');
}
