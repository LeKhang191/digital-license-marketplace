using System.Text.Json;

namespace Marketplace.Shared.Licensing;

// Commercial terms declared by the catalog. Not proof of a publisher activation.
public sealed record LicensePolicy(
    string? LicenseType = null, string? ActivationModel = null,
    int? RedeemLimit = null, int? ActivationLimit = null, int? DeviceLimit = null,
    string? DeviceTransferPolicy = null, string? AccountTransferPolicy = null)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public static LicensePolicy? Read(string? value) => value is null ? null : JsonSerializer.Deserialize<LicensePolicy>(value, Json);
    public static string? Write(LicensePolicy? value) => value is null ? null : JsonSerializer.Serialize(value, Json);
    public bool IsValid() =>
        (LicenseType is null or "PERPETUAL" or "SUBSCRIPTION" or "TERM" or "TRIAL" or "UNKNOWN") &&
        (ActivationModel is null or "ACCOUNT_BOUND" or "DEVICE_BOUND" or "MULTI_DEVICE" or "UNKNOWN") &&
        (RedeemLimit is null or >= 1 and <= 10000) && (ActivationLimit is null or >= 1 and <= 10000) &&
        (DeviceLimit is null or >= 1 and <= 10000) &&
        (DeviceTransferPolicy is null or "ACCOUNT_LOGIN" or "REACTIVATE" or "NOT_ALLOWED" or "PUBLISHER_POLICY" or "UNKNOWN") &&
        (AccountTransferPolicy is null or "ALLOWED" or "NOT_ALLOWED" or "PUBLISHER_POLICY" or "UNKNOWN");
}
