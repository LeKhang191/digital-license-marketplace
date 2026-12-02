using Catalog.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Catalog.Api.Infrastructure.Persistence;

public sealed class CatalogDbContext(
    DbContextOptions<CatalogDbContext> options
) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductFamily> ProductFamilies => Set<ProductFamily>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var family = modelBuilder.Entity<ProductFamily>();
        family.ToTable("product_families");
        family.HasKey(p => p.Id);
        family.Property(p => p.Code).HasMaxLength(120);
        family.HasIndex(p => p.Code).IsUnique();

        var product = modelBuilder.Entity<Product>();
        product.HasOne<ProductFamily>().WithMany().HasForeignKey(p => p.ProductFamilyId)
            .OnDelete(DeleteBehavior.Restrict);

        product.HasOne<Product>().WithMany().HasForeignKey(p => p.BaseGameId).OnDelete(DeleteBehavior.Restrict);
        product.ToTable("products");
        product.HasKey(p => p.Id);
        product.HasIndex(p => p.Slug).IsUnique();

        product.Property(p => p.Name)
            .HasMaxLength(160).IsRequired();

        product.Property(p => p.Slug)
            .HasMaxLength(180).IsRequired();

        product.Property(p => p.Description)
            .HasMaxLength(2000);

        product.Property(p => p.Category)
            .HasMaxLength(80).IsRequired();

        product.Property(p => p.Platform).HasMaxLength(40);
        product.Property(p => p.Region).HasMaxLength(40);
        product.Property(p => p.Edition).HasMaxLength(80);
        product.Property(p => p.FamilyCode).HasMaxLength(120);
        product.HasIndex(p => p.FamilyCode);

        product.Property(p => p.CheapSharkGameId).HasMaxLength(20);
        product.Property(p => p.CheapSharkTitle).HasMaxLength(200);
        product.Property(p => p.ReferencePriceUsd).HasPrecision(12, 2);
        product.Property(p => p.ReferenceExchangeRate).HasPrecision(12, 2);
        product.Property(p => p.ReferenceSyncedAtUtc);

        product.Property(p => p.PricingMode).HasMaxLength(20).HasDefaultValue("Manual");
        product.Property(p => p.PricingAdjustment).HasPrecision(12, 2).HasDefaultValue(0m);
        product.Property(p => p.MinimumPrice).HasPrecision(12, 2).HasDefaultValue(0m);
        product.Property(p => p.UpdatedAtUtc).IsConcurrencyToken();

        product.Property(p => p.Price)
            .HasPrecision(12, 2);
    }
}