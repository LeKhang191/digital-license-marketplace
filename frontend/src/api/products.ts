
import { api } from "./client";
import type {
  PagedProducts,
  Product,
  ProductUpsertRequest,
} from "./types";

export function listProducts(params: {
  search?: string;
  category?: string;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}) {
  const q = new URLSearchParams({ pageSize: String(params.pageSize ?? 12) });

  if (params.search) q.set("search", params.search);
  if (params.category) q.set("category", params.category);
  if (params.page) q.set("page", String(params.page));

  return api<PagedProducts>(`/catalog/products?${q}`, { signal: params.signal });
}

export function listManagedProducts(params: {
  search?: string;
  category?: string;
  page?: number;
}) {
  const q = new URLSearchParams({ pageSize: "12" });

  if (params.search) q.set("search", params.search);
  if (params.category) q.set("category", params.category);
  if (params.page) q.set("page", String(params.page));

  return api<PagedProducts>(
    `/catalog/products/manage?${q}`,
    {
      auth: true,
    }
  );
}

export const listVariants = (id: string, signal?: AbortSignal) => api<Product[]>(`/catalog/products/${id}/variants`, { signal });

export const getProduct = (id: string, voucherCode?: string, signal?: AbortSignal) =>
  api<Product>(`/catalog/products/${id}`, { signal, cache: "no-store", ...(voucherCode ? { headers: { "X-Promotion-Voucher": voucherCode } } : {}) });

export function createProduct(data: ProductUpsertRequest) {
  return api<Product>("/catalog/products", {
    method: "POST",
    auth: true,
    body: JSON.stringify(data),
  });
}

export function updateProduct(
  id: string,
  data: ProductUpsertRequest,
) {
  return api<Product>(`/catalog/products/${id}`, {
    method: "PUT",
    auth: true,
    body: JSON.stringify(data),
  });
}

export function deleteProduct(id: string) {
  return api<void>(`/catalog/products/${id}`, {
    method: "DELETE",
    auth: true,
  });
}

export const previewSteam = (app: string) => api<import("./types").SteamMetadata>(`/catalog/steam-import/preview?${new URLSearchParams({app})}`, { auth: true });
export const importSteam = (app: string, price: number) => api<Product>("/catalog/steam-import", { method: "POST", auth: true, body: JSON.stringify({app, price}) });

export function bulkEditProducts(productIds: string[], category?: string, isActive?: boolean) {
  return api<{updated: number}>("/catalog/products/bulk", {method: "PUT", auth: true, body: JSON.stringify({productIds, category, isActive})});
}

export interface CatalogHistoryEntry {
  id: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  actorName?: string | null;
  beforeJson?: string | null;
  afterJson?: string | null;
  createdAtUtc: string;
}
export const getCatalogHistory = (id: string, page: number) => api<CatalogHistoryEntry[]>(`/catalog/products/${id}/catalog-history?page=${page}`, {auth:true});

// Staff-only inventory preparation; never used by the public storefront.
export const listEarlyInventoryProducts = (page: number, signal?: AbortSignal) =>
  api<PagedProducts>(`/catalog/products/early-inventory?page=${page}&pageSize=50`, { auth: true, signal });
