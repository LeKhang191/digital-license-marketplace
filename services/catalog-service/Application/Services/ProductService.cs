using Marketplace.Shared.Licensing;

using Catalog.Api.Application.DTOs;
using Catalog.Api.Application.Interfaces;
using Catalog.Api.Domain.Entities;
using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Catalog.Api.Application.Services;

public sealed class ProductService(
    CatalogDbContext db, IHttpContextAccessor context, IConfiguration configuration
) : IProductService
{
    private ProductResponse PublicResponse(Product product, IReadOnlyList<EffectivePromotions.Campaign> campaigns, DateTime evaluatedAt)
    {
        var response = ProductResponse.From(product);
        var plan = response.PreorderPlan;
        var now = DateTimeOffset.UtcNow;
        var quote = EffectivePromotions.Quote(product, campaigns, evaluatedAt);
        // Only real discounts are exposed. Manager responses and preorder plan prices remain unchanged.
        if (quote is { CampaignId: not null } && quote.FinalPrice < quote.BasePrice)
            response = response with { Price = quote.FinalPrice, Promotion = quote };
        return response with { PreorderPlan = configuration.GetValue<bool>("Preorder:EnableReservations") &&
            plan is { ReservationEnabled: true } && plan.OpensAtUtc <= now && now < plan.DeliveryAtUtc ? plan : null };
    }

    private Task<EffectivePromotions.Campaign[]> ActiveCampaigns(DateTime now, CancellationToken ct) =>
        configuration.GetValue<bool>("Promotion:EnablePublicPricing")
            ? EffectivePromotions.LoadAsync(db, now, ct)
            : Task.FromResult(Array.Empty<EffectivePromotions.Campaign>());

    public async Task<PagedProducts> ListAsync(
        int page,
        int pageSize,
        string? search,
        string? category,
        CancellationToken ct,
        bool includeInactive = false)
    {
        var now = DateTime.UtcNow;
        var query = db.Products
            .AsNoTracking()
            .Where(p => includeInactive || (p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now)));

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();

            query = query.Where(p =>
                EF.Functions.ILike(p.Name, $"%{term}%"));
        }

        if (!string.IsNullOrWhiteSpace(category))
        {
            var cat = category.Trim();
            query = query.Where(p => p.Category == cat);
        }

        var total = await query.CountAsync(ct);
        if ((long)(page - 1) * pageSize >= total)
            return new PagedProducts([], page, pageSize, total);

        var entities = await query
            .OrderBy(p => p.Name)
            .ThenBy(p => p.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var campaigns = includeInactive ? Array.Empty<EffectivePromotions.Campaign>() : await ActiveCampaigns(now, ct);
        var items = entities
            .Select(p => includeInactive ? ProductResponse.From(p) : PublicResponse(p, campaigns, now))
            .ToList();

        return new PagedProducts(items, page, pageSize, total);
    }

    public async Task<IReadOnlyList<ProductResponse>?> VariantsAsync(Guid id, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var selected = await db.Products.AsNoTracking()
            .Where(p => p.Id == id && p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now))
            .Select(p => new { p.ProductFamilyId }).FirstOrDefaultAsync(ct);
        if (selected is null) return null;
        var variants = await db.Products.AsNoTracking()
            .Where(p => p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now) && p.ProductFamilyId == selected.ProductFamilyId)
            .OrderBy(p => p.Platform).ThenBy(p => p.Region).ThenBy(p => p.Edition)
            .ThenBy(p => p.Name).ThenBy(p => p.Id).ToListAsync(ct);
        var campaigns = await ActiveCampaigns(now, ct);
        return variants.Select(p => PublicResponse(p, campaigns, now)).ToList();
    }

    public async Task<ProductResponse?> GetAsync(
        Guid id,
        CancellationToken ct, string? voucherCode = null)
    {
        var now = DateTime.UtcNow;
        var product = await db.Products
            .AsNoTracking()
            .FirstOrDefaultAsync(
                p => p.Id == id && p.IsActive && (p.PublishAtUtc == null || p.PublishAtUtc <= now), ct);

        if (product is null) return null;
        var campaigns = await ActiveCampaigns(now, ct);
        var response = PublicResponse(product, campaigns, now);
        var code = EffectivePromotions.NormalizeCode(voucherCode);
        if (code is null) return response;
        var quote = EffectivePromotions.Quote(product, campaigns, now, code);
        // Never stack; a voucher cannot make an existing public offer worse.
        return quote is { IsVoucher: true, Excluded: false } && quote.FinalPrice < quote.BasePrice && quote.FinalPrice <= response.Price
            ? response with { Price = quote.FinalPrice, Promotion = quote } : response;
    }

    public async Task<(ProductResponse?, bool)> CreateAsync(
        ProductUpsertRequest request,
        CancellationToken ct)
    {
        var product = new Product();
        request.PreservePrice = false;
        Apply(product, request);

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await CatalogAudit.SetActor(db, context.HttpContext?.User, ct);
        product.ProductFamilyId = await ResolveFamilyAsync(product.FamilyCode, ct);
        db.Products.Add(product);

        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException) { return (null, true); }
        catch (DbUpdateException ex)
            when (IsWriteConflict(ex))
        {
            return (null, true);
        }

        return (ProductResponse.From(product), false);
    }

    public async Task<(ProductResponse?, bool)> UpdateAsync(
        Guid id,
        ProductUpsertRequest request,
        CancellationToken ct)
    {
        var product = await db.Products
            .FindAsync([id], ct);

        if (product is null)
            return (null, false);

        var oldCode = product.FamilyCode;
        var oldPrice = product.Price;
        Apply(product, request);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await CatalogAudit.SetActor(db, context.HttpContext?.User, ct);
        if (oldCode != product.FamilyCode)
            product.ProductFamilyId = await ResolveFamilyAsync(product.FamilyCode, ct);
        if (oldPrice != product.Price) PricingRules.Reset(product);
        await PricingRules.Audit(db, "Manual", context.HttpContext?.User.FindFirst("sub")?.Value, context.HttpContext?.User.FindFirst("preferred_username")?.Value, ct);

        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateConcurrencyException) { return (null, true); }
        catch (DbUpdateException ex)
            when (IsWriteConflict(ex))
        {
            return (null, true);
        }

        return (ProductResponse.From(product), false);
    }

    public async Task<bool> DeleteAsync(
        Guid id,
        CancellationToken ct)
    {
        var product = await db.Products
            .FindAsync([id], ct);

        if (product is null)
            return false;

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await CatalogAudit.SetActor(db, context.HttpContext?.User, ct);
        db.Products.Remove(product);

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    private async Task<Guid> ResolveFamilyAsync(string? code, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        // Concurrent requests for the same code converge on one parent. Null codes are standalone.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO product_families ("Id", "Code") VALUES ({id}, {code})
            ON CONFLICT ("Code") DO NOTHING
            """, ct);
        return code is null ? id : await db.ProductFamilies.AsNoTracking()
            .Where(f => f.Code == code).Select(f => f.Id).SingleAsync(ct);
    }

    private static void Apply(
        Product product,
        ProductUpsertRequest request)
    {
        if (request.GameDetails is not null)
        {
            product.GameDetailsJson = System.Text.Json.JsonSerializer.Serialize(request.GameDetails);
            product.BaseGameId = request.GameDetails.BaseGameId;
        }
        if (request.ImportedMetadata is not null)
            product.SteamMetadataJson = System.Text.Json.JsonSerializer.Serialize(request.ImportedMetadata);
        product.Name = request.Name.Trim();
        product.Slug = request.Slug.Trim();
        product.Description = request.Description.Trim();
        product.Category = request.Category.Trim();
        // A changed variant identity requires a fresh, explicit price mapping.
        if ((request.Platform is not null && !string.Equals(product.Platform ?? "", request.Platform.Trim(), StringComparison.OrdinalIgnoreCase))
            || (request.Region is not null && !string.Equals(product.Region ?? "", request.Region.Trim(), StringComparison.OrdinalIgnoreCase))
            || (request.Edition is not null && !string.Equals(product.Edition ?? "", request.Edition.Trim(), StringComparison.OrdinalIgnoreCase)))
        {
            product.CheapSharkGameId = null; product.CheapSharkTitle = null;
            product.ReferencePriceUsd = null; product.ReferenceExchangeRate = null; product.ReferenceSyncedAtUtc = null;
            PricingRules.Reset(product);
            product.LicensePolicyJson = null;
            product.RegionPolicyJson = null;
        }
        // Null means an older client omitted the field; empty string clears it.
        if (request.Platform is not null && !string.Equals(product.Platform, request.Platform.Trim(), StringComparison.OrdinalIgnoreCase))
            product.StoreUrl = null;
        if (request.StoreUrl is not null)
            product.StoreUrl = string.IsNullOrWhiteSpace(request.StoreUrl) ? null : request.StoreUrl.Trim();
        if (request.Platform is not null)
            product.Platform = string.IsNullOrWhiteSpace(request.Platform) ? null : request.Platform.Trim();
        if (request.Region is not null)
            product.Region = string.IsNullOrWhiteSpace(request.Region) ? null : request.Region.Trim();
        if (request.Edition is not null)
            product.Edition = string.IsNullOrWhiteSpace(request.Edition) ? null : request.Edition.Trim();
        if (request.FamilyCode is not null)
            product.FamilyCode = string.IsNullOrWhiteSpace(request.FamilyCode) ? null : request.FamilyCode.Trim();
        if (request.RegionPolicy is not null) product.RegionPolicyJson = RegionPolicy.Write(request.RegionPolicy);
        if (request.ClearPreorderPlan) product.PreorderPlanJson = null;
        else if (request.PreorderPlan is not null) product.PreorderPlanJson = request.PreorderPlan.Write();
        if (request.ClearPublishSchedule) product.PublishAtUtc = null;
        else if (request.PublishAtUtc.HasValue) product.PublishAtUtc = request.PublishAtUtc.Value.UtcDateTime;
        if (request.LicensePolicy is not null) product.LicensePolicyJson = LicensePolicy.Write(request.LicensePolicy);
        if (request.WarrantyDays.HasValue) product.WarrantyDays = request.WarrantyDays;
        if (!request.PreservePrice) product.Price = request.Price;
        product.IsActive = request.IsActive;
        product.UpdatedAtUtc = DateTime.UtcNow;
    }

    private static bool IsWriteConflict(DbUpdateException ex)
    {
        return ex.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation
        };
    }
}
