using MDMS.Application.Interfaces;
using Microsoft.Extensions.Options;

namespace MDMS.API.Services;

/// <summary>Settings bound from the "AlertEngine" configuration section.</summary>
public sealed class AlertEngineOptions
{
    public const string SectionName = "AlertEngine";

    /// <summary>Turn the automatic alert engine on or off.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>Seconds between rule evaluations.</summary>
    public int IntervalSeconds { get; set; } = 60;

    /// <summary>Seconds to wait after startup before the first evaluation.</summary>
    public int InitialDelaySeconds { get; set; } = 20;
}

/// <summary>
/// Evaluates the live alert rules (AlertRuleEngine) for all active meters on a timer,
/// inside the API process — independent of any browser or of the simulator.
/// </summary>
public sealed class AlertEngineWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly IOptions<AlertEngineOptions> _options;
    private readonly ILogger<AlertEngineWorker> _logger;

    public AlertEngineWorker(
        IServiceScopeFactory scopeFactory,
        IOptions<AlertEngineOptions> options,
        ILogger<AlertEngineWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var options = _options.Value;
        if (!options.Enabled)
        {
            _logger.LogInformation("Alert engine is disabled (AlertEngine:Enabled = false).");
            return;
        }

        var interval = TimeSpan.FromSeconds(Math.Max(10, options.IntervalSeconds));
        _logger.LogInformation("Alert engine evaluates every {Interval}s.", interval.TotalSeconds);

        try
        {
            await Task.Delay(TimeSpan.FromSeconds(Math.Max(0, options.InitialDelaySeconds)), stoppingToken);
            using var timer = new PeriodicTimer(interval);
            do
            {
                await RunOnceAsync(stoppingToken);
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Shutting down.
        }
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var engine = scope.ServiceProvider.GetRequiredService<IAlertEngineService>();
            var result = await engine.EvaluateAsync(DateTime.UtcNow, ct);

            foreach (var change in result.Changes)
            {
                _logger.LogInformation(
                    "Alert {AlertId} {Action}: {Rule} {Meter} [{Severity}] {Message}",
                    change.AlertId,
                    change.Escalated ? "escalated" : "created",
                    change.Rule,
                    change.MeterNumber,
                    change.Severity,
                    change.Message);
            }

            if (result.Created > 0 || result.Escalated > 0)
            {
                _logger.LogInformation(
                    "Alert engine: {Meters} meters evaluated, {Created} created, {Escalated} escalated, {Skipped} already open.",
                    result.MetersEvaluated, result.Created, result.Escalated, result.SkippedDuplicates);
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            _logger.LogError(exception, "Alert engine run failed; will retry on the next tick.");
        }
    }
}
