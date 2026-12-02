
namespace LicenseVault.Api.Application.Interfaces;

public interface ICatalogClient
{
    Task<string?> ProductSlugAsync(Guid productId, CancellationToken ct);

    Task<string?> EarlyInventorySlugAsync(Guid productId, string authorization, CancellationToken ct);

    Task<bool> ProductExistsAsync(
        Guid productId,
        CancellationToken ct
    );
}

