using Marketplace.Shared.Monitoring;
using Catalog.Api.Application.Interfaces;
using Catalog.Api.Application.Services;
using Catalog.Api.Infrastructure.Persistence;
using Catalog.Api.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration
    .GetConnectionString("CatalogDb")
    ?? throw new InvalidOperationException(
        "CatalogDb connection string is missing");

builder.Services.AddDbContext<CatalogDbContext>(
    options => options.UseNpgsql(connectionString)
);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<IProductService, ProductService>();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<CheapSharkProvider>();
builder.Services.AddHostedService<PriceSyncWorker>();
builder.Services.AddHostedService<WishlistPriceWorker>();
builder.Services.AddHttpClient("CheapShark", client =>
{
    client.BaseAddress = new Uri("https://www.cheapshark.com/api/1.0/");
    client.DefaultRequestHeaders.UserAgent.ParseAdd("DigitalLicenseMarketplace/1.0");
    client.Timeout = TimeSpan.FromSeconds(8);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient<IgdbMetadataProvider>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(8);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddHttpClient("CatalogLicenses", client =>
{
    var licenseUrl = builder.Configuration["Services:LicenseUrl"]
        ?? "http://license-vault:8080";
    client.BaseAddress = new Uri(licenseUrl.TrimEnd('/') + "/");
    client.Timeout = TimeSpan.FromSeconds(5);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
builder.Services.AddKeycloakAuth(builder.Configuration);

builder.Services.AddControllers();
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();

var app = builder.Build();
app.UseDlmMetrics(openApi: true);

// Schema is managed explicitly by EF Core migrations (see docs/final/MIGRATION_INDEX.md).
// Do not call EnsureCreated() or auto-migrate at application startup.
// This keeps read/write application credentials separate from schema-change operations.

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapOpenApi();
app.MapHealthChecks("/health");

app.Run();
