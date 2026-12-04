using MDMS.Application.DTOs.Crud;
using MDMS.Application.DTOs.Enterprise;
using MDMS.Application.DTOs.Settings;
using MDMS.Application.DTOs.Zone;

namespace MDMS.Application.Interfaces;

public interface ICrudWriteService
{
    Task<ZoneSummaryDto> CreateZoneAsync(CreateZoneRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<ZoneSummaryDto> UpdateZoneAsync(int id, UpdateZoneRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<StatusChangeResponseDto> UpdateZoneStatusAsync(int id, UpdateStatusRequestDto request, CurrentUserContext actor, CancellationToken ct = default);

    Task<MeterListItemDto> CreateMeterAsync(CreateMeterRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<MeterListItemDto> UpdateMeterAsync(int id, UpdateMeterRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<StatusChangeResponseDto> UpdateMeterStatusAsync(int id, UpdateStatusRequestDto request, CurrentUserContext actor, CancellationToken ct = default);

    Task<CustomerListItemDto> CreateCustomerAsync(CreateCustomerRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<CustomerListItemDto> UpdateCustomerAsync(int id, UpdateCustomerRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<StatusChangeResponseDto> UpdateCustomerStatusAsync(int id, UpdateStatusRequestDto request, CurrentUserContext actor, CancellationToken ct = default);

    Task<EnterpriseUserItemDto> UpdateUserAsync(int id, UpdateUserRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<StatusChangeResponseDto> UpdateUserStatusAsync(int id, UpdateStatusRequestDto request, CurrentUserContext actor, CancellationToken ct = default);

    Task<UserProfileDto> UpdateProfileAsync(UpdateProfileRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<ZoneSettingDto> UpdateZoneSettingsAsync(UpdateZoneSettingRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<EnterpriseSettingDto> UpdateEnterpriseSettingsAsync(UpdateEnterpriseSettingRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
}
