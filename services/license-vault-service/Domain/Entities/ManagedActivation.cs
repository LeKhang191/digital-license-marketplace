using Marketplace.Shared.Licensing;
using System.Text.Json;

namespace LicenseVault.Api.Domain.Entities;

// Local simulation only. No publisher credentials, hardware identifiers or real activation claims.
public sealed class ManagedActivation
{
    public Guid LicenseId { get; set; }
    public Guid OrderId { get; set; }
    public string CustomerId { get; set; } = "";
    public string ConfiguredBy { get; set; } = "";
    public int ActivationLimit { get; set; }
    public int ActivationCount { get; private set; }
    public int DeviceLimit { get; set; }
    public bool AllowTransfer { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAtUtc { get; set; }
    public string EventsJson { get; set; } = "[]";

    public sealed record Entry(Guid RequestId, string Action, Guid DeviceId, string? DeviceName,
        Guid? PreviousDeviceId, DateTime AtUtc);
    public sealed record Device(Guid Id, string Name);

    public List<Entry> ReadEvents() => JsonSerializer.Deserialize<List<Entry>>(EventsJson) ?? [];

    public static Dictionary<Guid, Device> ActiveDevices(IEnumerable<Entry> entries)
    {
        var devices = new Dictionary<Guid, Device>();
        foreach (var e in entries)
        {
            if (e.Action == "DEACTIVATE") devices.Remove(e.DeviceId);
            else
            {
                if (e.PreviousDeviceId is Guid previous) devices.Remove(previous);
                devices[e.DeviceId] = new Device(e.DeviceId, e.DeviceName!);
            }
        }
        return devices;
    }

    public static Dictionary<Guid, Device> KnownDevices(IEnumerable<Entry> entries)
    {
        var devices = new Dictionary<Guid, Device>();
        foreach (var e in entries.Where(e => e.Action is "ACTIVATE" or "TRANSFER"))
            devices[e.DeviceId] = new Device(e.DeviceId, e.DeviceName!);
        return devices;
    }

    public static int Count(IEnumerable<Entry> events) => events.Count(e => e.Action is "ACTIVATE" or "TRANSFER");

    // Called only under the order lock and the license row lock.
    public string? Apply(Guid requestId, string action, Guid deviceId, string? deviceName, Guid? previousDeviceId, DateTime now)
    {
        var events = ReadEvents();
        if (ActivationCount != Count(events)) throw new InvalidOperationException("Activation history mismatch.");
        var existing = events.SingleOrDefault(e => e.RequestId == requestId);
        if (existing is not null)
            return existing.Action == action && existing.DeviceId == deviceId && existing.DeviceName == deviceName &&
                existing.PreviousDeviceId == previousDeviceId ? null : "REQUEST_ID_CONFLICT";
        var devices = ActiveDevices(events);
        if (action == "DEACTIVATE")
        {
            if (!devices.ContainsKey(deviceId)) return "DEVICE_NOT_ACTIVE";
        }
        else
        {
            if (ExpiresAtUtc is DateTime expiry && expiry <= now) return "LICENSE_EXPIRED";
            if (devices.ContainsKey(deviceId)) return "DEVICE_ALREADY_ACTIVE";
            if (ActivationCount >= ActivationLimit) return "ACTIVATION_LIMIT";
            if (action == "TRANSFER")
            {
                if (!AllowTransfer) return "TRANSFER_NOT_ALLOWED";
                if (previousDeviceId is not Guid previous || !devices.ContainsKey(previous)) return "SOURCE_DEVICE_NOT_ACTIVE";
            }
            else
            {
                if (devices.Count >= DeviceLimit) return "DEVICE_LIMIT";
                var known = KnownDevices(events);
                if (!AllowTransfer && !known.ContainsKey(deviceId) && known.Count >= DeviceLimit)
                    return "TRANSFER_NOT_ALLOWED";
            }
        }
        events.Add(new Entry(requestId, action, deviceId, deviceName, previousDeviceId, now));
        if (action is "ACTIVATE" or "TRANSFER") ActivationCount++;
        EventsJson = JsonSerializer.Serialize(events);
        return null;
    }

    public object View(string inventoryStatus, bool enabled)
    {
        var events = ReadEvents();
        var devices = ActiveDevices(events);
        var count = ActivationCount;
        if (count != Count(events)) throw new InvalidOperationException("Activation history mismatch.");
        var status = inventoryStatus == LicenseStatus.Disabled ? "REVOKED" :
            ExpiresAtUtc is DateTime expiry && expiry <= DateTime.UtcNow ? "EXPIRED" :
            devices.Count > 0 ? "ACTIVE" : "INACTIVE";
        return new
        {
            mode = "MOCK_MANAGED", source = "DLM_SIMULATION", licenseType = ExpiresAtUtc is null ? "PERPETUAL" : "TERM",
            activationModel = "DEVICE_BOUND", activationStatus = status, redeemCount = count == 0 ? 0 : 1, redeemLimit = 1,
            activationCount = count, ActivationLimit, activeDeviceCount = devices.Count, DeviceLimit, AllowTransfer,
            issuedAtUtc = CreatedAtUtc, ExpiresAtUtc,
            firstActivatedAtUtc = events.FirstOrDefault(e => e.Action is "ACTIVATE" or "TRANSFER")?.AtUtc,
            lastActivatedAtUtc = events.LastOrDefault(e => e.Action is "ACTIVATE" or "TRANSFER")?.AtUtc,
            canManage = enabled && inventoryStatus == LicenseStatus.Assigned,
            devices = devices.Values, knownDevices = KnownDevices(events).Values, history = events.AsEnumerable().Reverse()
        };
    }

    public static object External(LicensePolicy? policy = null, bool pendingMock = false) => new
    {
        mode = pendingMock ? "MOCK_UNCONFIGURED" : "EXTERNAL", source = pendingMock ? "DLM_SIMULATION" : "UNVERIFIED", policySource = policy is null ? "UNKNOWN" : "CATALOG_POLICY",
        licenseType = policy?.LicenseType ?? "UNKNOWN", activationModel = policy?.ActivationModel ?? "UNKNOWN",
        activationStatus = "UNKNOWN", redeemCount = (int?)null, redeemLimit = policy?.RedeemLimit,
        activationCount = (int?)null, activationLimit = policy?.ActivationLimit, activeDeviceCount = (int?)null,
        deviceLimit = policy?.DeviceLimit, deviceTransferPolicy = policy?.DeviceTransferPolicy,
        accountTransferPolicy = policy?.AccountTransferPolicy, allowTransfer = (bool?)null, canManage = false
    };
}
