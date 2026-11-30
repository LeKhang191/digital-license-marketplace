namespace Catalog.Api.Domain.Entities;

// Shared identity of a game. Sellable variants retain their existing Product.Id.
public sealed class ProductFamily
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string? Code { get; set; }
}
