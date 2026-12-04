using MDMS.Application.DTOs.Auth;

namespace MDMS.Application.Interfaces;

public interface IAuthService
{
    Task<LoginResponseDto> LoginAsync(LoginRequestDto request, CancellationToken ct = default);
    Task LogoutAsync(int identityUserId, CancellationToken ct = default);
    Task ForgotPasswordAsync(ForgotPasswordRequestDto request, CancellationToken ct = default);
    Task ResetPasswordAsync(ResetPasswordRequestDto request, CancellationToken ct = default);
    Task ChangePasswordAsync(int identityUserId, ChangePasswordRequestDto request, CancellationToken ct = default);
}
