using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace MDMS.API.Services;

public sealed class RazorpayGateway : IRazorpayGateway
{
    private readonly HttpClient _httpClient;
    private readonly RazorpayOptions _options;
    private readonly ILogger<RazorpayGateway> _logger;

    public RazorpayGateway(
        HttpClient httpClient,
        IOptions<RazorpayOptions> options,
        ILogger<RazorpayGateway> logger)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
    }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_options.KeyId) &&
        _options.KeyId.StartsWith("rzp_test_", StringComparison.Ordinal) &&
        !string.IsNullOrWhiteSpace(_options.KeySecret);

    public string KeyId => _options.KeyId;

    public Task<RazorpayOrderInfo> CreateOrderAsync(
        long amountInPaise,
        string receipt,
        int billId,
        int customerId,
        CancellationToken cancellationToken) =>
        SendAsync<RazorpayOrderInfo>(
            HttpMethod.Post,
            "orders",
            new
            {
                amount = amountInPaise,
                currency = "INR",
                receipt,
                notes = new
                {
                    bill_id = billId.ToString(),
                    customer_id = customerId.ToString()
                }
            },
            cancellationToken);

    public Task<RazorpayOrderInfo> GetOrderAsync(
        string orderId,
        CancellationToken cancellationToken) =>
        SendAsync<RazorpayOrderInfo>(
            HttpMethod.Get,
            $"orders/{Uri.EscapeDataString(orderId)}",
            null,
            cancellationToken);

    public Task<RazorpayPaymentInfo> GetPaymentAsync(
        string paymentId,
        CancellationToken cancellationToken) =>
        SendAsync<RazorpayPaymentInfo>(
            HttpMethod.Get,
            $"payments/{Uri.EscapeDataString(paymentId)}",
            null,
            cancellationToken);

    public bool VerifySignature(
        string orderId,
        string paymentId,
        string signature)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(signature))
        {
            return false;
        }

        var payload = Encoding.UTF8.GetBytes($"{orderId}|{paymentId}");
        var secret = Encoding.UTF8.GetBytes(_options.KeySecret);
        var expectedSignature = HMACSHA256.HashData(secret, payload);

        try
        {
            var suppliedSignature = Convert.FromHexString(signature);
            return suppliedSignature.Length == expectedSignature.Length &&
                   CryptographicOperations.FixedTimeEquals(
                       suppliedSignature,
                       expectedSignature);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private async Task<T> SendAsync<T>(
        HttpMethod method,
        string path,
        object? body,
        CancellationToken cancellationToken)
    {
        if (!IsConfigured)
        {
            throw new RazorpayGatewayException(
                "Razorpay test credentials are not configured.");
        }

        using var request = new HttpRequestMessage(method, path);
        var credentials = Convert.ToBase64String(
            Encoding.UTF8.GetBytes($"{_options.KeyId}:{_options.KeySecret}"));
        request.Headers.Authorization =
            new AuthenticationHeaderValue("Basic", credentials);

        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }

        HttpResponseMessage response;
        try
        {
            response = await _httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
        }
        catch (HttpRequestException exception)
        {
            _logger.LogError(exception, "Razorpay API request failed.");
            throw new RazorpayGatewayException(
                "Razorpay could not be reached. Please try again.",
                exception);
        }
        catch (TaskCanceledException exception)
            when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(exception, "Razorpay API request timed out.");
            throw new RazorpayGatewayException(
                "Razorpay took too long to respond. Please try again.",
                exception);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "Razorpay API returned HTTP {StatusCode} for {Method} {Path}.",
                    (int)response.StatusCode,
                    method,
                    path);

                throw new RazorpayGatewayException(
                    "Razorpay rejected the request. Check the test credentials and try again.");
            }

            try
            {
                return await response.Content.ReadFromJsonAsync<T>(
                           cancellationToken: cancellationToken)
                       ?? throw new RazorpayGatewayException(
                           "Razorpay returned an empty response.");
            }
            catch (JsonException exception)
            {
                _logger.LogError(exception, "Razorpay returned an invalid response.");
                throw new RazorpayGatewayException(
                    "Razorpay returned an invalid response. Please try again.",
                    exception);
            }
        }
    }

}

public sealed class RazorpayGatewayException : Exception
{
    public RazorpayGatewayException(string message) : base(message)
    {
    }

    public RazorpayGatewayException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
