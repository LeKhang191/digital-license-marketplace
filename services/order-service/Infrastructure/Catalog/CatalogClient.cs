using Marketplace.Shared.Licensing;
using System.Net;
using System.Net.Http.Json;

namespace OrderService.Infrastructure.Catalog;

public sealed record CatalogPreorderPlan(DateTimeOffset OpensAtUtc, DateTimeOffset DeliveryAtUtc, int QuantityLimit, decimal Price, bool ReservationEnabled);

public sealed record CatalogPromotion(Guid? CampaignId, int? CampaignRevision, decimal BasePrice,
    decimal FinalPrice, string? MatchedScope, bool Excluded, bool FloorApplied, DateTime EvaluatedAtUtc, int? QuantityLimit = null, int? CustomerLimit = null, bool IsVoucher = false);

public sealed record CatalogProduct(
    Guid Id,
    string Name,
    decimal Price,
    bool IsActive, int? WarrantyDays = null, string? Platform = null, string? StoreUrl = null, LicensePolicy? LicensePolicy = null, RegionPolicy? RegionPolicy = null, CatalogPreorderPlan? PreorderPlan = null, CatalogPromotion? Promotion = null);

public interface ICatalogClient
{
    Task<CatalogProduct?> GetProductAsync(Guid id, CancellationToken ct, string? voucherCode = null);
}

// Gọi đồng bộ sang Catalog Service để lấy giá (không tin giá từ client)
public sealed class CatalogClient(HttpClient http) : ICatalogClient
{
    public async Task<CatalogProduct?> GetProductAsync(
        Guid id, CancellationToken ct, string? voucherCode = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"api/products/{id}");
        if (voucherCode is not null) request.Headers.Add("X-Promotion-Voucher", voucherCode);
        using var res = await http.SendAsync(request, ct);

        if (res.StatusCode == HttpStatusCode.NotFound) return null;

        res.EnsureSuccessStatusCode();
        return await res.Content.ReadFromJsonAsync<CatalogProduct>(ct);
    }
}
