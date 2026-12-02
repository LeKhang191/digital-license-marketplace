using Catalog.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
namespace Catalog.Api.Application.Services;
public static class CatalogAudit
{
    public static Task SetActor(CatalogDbContext db, System.Security.Claims.ClaimsPrincipal? actor, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT set_config('dlm.catalog_actor', {actor?.FindFirst("sub")?.Value ?? ""}, true), set_config('dlm.catalog_actor_name', {actor?.FindFirst("preferred_username")?.Value ?? ""}, true)", ct);
}
