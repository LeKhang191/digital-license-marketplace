
import { api } from "./client";

import type {
  LicenseInventory,
  LicenseKey,
  ImportLicensesRequest,
  ImportLicensesResponse,
} from "./types";

export function listLicenseInventory() {
  return api<LicenseInventory[]>(
    "/licenses/inventory",
    {
      auth: true,
    },
  );
}

export function listProductLicenses(productId: string) {
  return api<LicenseKey[]>(
    `/licenses/products/${productId}`,
    {
      auth: true,
    },
  );
}

export function importLicenses(
  data: ImportLicensesRequest,
) {
  return api<ImportLicensesResponse>(
    "/licenses/import",
    {
      method: "POST",
      auth: true,
      body: JSON.stringify(data),
    },
  );
}

export function importLicenseFile(
  productId: string,
  file: File,
  metadata?: ImportSource,
) {
  const formData = new FormData();

  formData.append("productId", productId);
  formData.append("file", file);
  if (metadata) {
    if (metadata.supplierId) formData.append("supplierId", metadata.supplierId);
    if (metadata.supplierName) formData.append("supplierName", metadata.supplierName);
    if (metadata.reference) formData.append("reference", metadata.reference);
    if (metadata.unitCostVnd !== undefined) formData.append("unitCostVnd", String(metadata.unitCostVnd));
  }

  return api<ImportLicensesResponse>(
    "/licenses/import-file",
    {
      method: "POST",
      auth: true,
      body: formData,
    },
  );
}

export function disableLicense(id: string) {
  return api<void>(
    `/licenses/${id}/disable`,
    {
      method: "PATCH",
      auth: true,
    },
  );
}

export function listMyLicenses(orderId?: string) {
  const query = orderId
    ? `?orderId=${encodeURIComponent(orderId)}`
    : "";

  return api<import("./types").CustomerLicense[]>(
    `/licenses/me${query}`,
    {
      auth: true,
      cache: "no-store",
    },
  );
}

export function revealMyLicense(id: string) {
  return api<import("./types").RevealLicenseResponse>(
    `/licenses/me/${encodeURIComponent(id)}/reveal`,
    {
      auth: true,
      cache: "no-store",
    },
  );
}

export interface KinguinQuote {
  mode: "Mock" | "Sandbox";
  supplierProductId: string;
  currency: string;
  inStock: boolean;
  quote: { price: number; textQty: number; totalQty: number } | null;
  quantity: number;
  canFulfill: boolean;
  estimatedCost: number | null;
  previewOnly: boolean;
  demoAutoImport?: boolean;
}

export function getKinguinQuote(productId: string, quantity: number, signal?: AbortSignal) {
  return api<KinguinQuote>(
    `/licenses/supplier/kinguin/${encodeURIComponent(productId)}?quantity=${quantity}`,
    { auth: true, cache: "no-store", signal },
  );
}

export interface KinguinMockOrder {
  requestId: string;
  productId: string;
  quantity: number;
  totalCost: number;
  status: "MOCK_PENDING" | "MOCK_FULFILLED" | "MOCK_OUT_OF_STOCK" | "MOCK_IMPORT_BLOCKED";
  imported?: number;
  simulated: boolean;
  charged: boolean;
}

export function enqueueKinguinMockOrder(requestId: string, productId: string, quantity: number) {
  return api<KinguinMockOrder>("/licenses/supplier/kinguin/mock-orders/async", {
    method: "POST", auth: true, body: JSON.stringify({ requestId, productId, quantity }),
  });
}

export function getKinguinMockOrder(requestId: string) {
  return api<KinguinMockOrder>(`/licenses/supplier/kinguin/mock-orders/${encodeURIComponent(requestId)}`, {
    auth: true, cache: "no-store",
  });
}

export interface ImportSource { supplierId?: string; supplierName?: string; reference?: string; unitCostVnd?: number }
export interface ImportBatch extends ImportSource {
  id: string; supplierName: string; productId: string; method: string; createdAtUtc: string;
  total: number; imported: number; duplicates: number; invalid: number;
}
export function listImportBatches() {
  return api<ImportBatch[]>("/licenses/import-batches", { auth: true, cache: "no-store" });
}

export interface SupplierInput { name: string; website: string | null; email: string | null; phone: string | null; notes: string | null; isActive: boolean }
export interface Supplier extends SupplierInput { id: string; batchCount: number; imported: number; duplicates: number; knownCostVnd: number; unknownCostKeys: number }
export const listSuppliers = () => api<Supplier[]>("/licenses/suppliers", {auth:true, cache:"no-store"});
export const saveSupplier = (data: SupplierInput, id?: string) => api<{id:string}>(`/licenses/suppliers${id ? `/${encodeURIComponent(id)}` : ""}`, {auth:true, method:id?"PATCH":"POST", body:JSON.stringify(data)});
export const listSupplierBatches = (id: string) => api<ImportBatch[]>(`/licenses/suppliers/${encodeURIComponent(id)}/batches`, {auth:true,cache:"no-store"});

export interface ReplacementHistoryItem { ticketId: string; oldLicenseId: string; newLicenseId: string; createdAtUtc: string }
export const listReplacementHistory = (productId: string) => api<ReplacementHistoryItem[]>(`/licenses/replacement-history/${encodeURIComponent(productId)}`, { auth: true, cache: "no-store" });

export async function getVariantAvailability(ids: string[]): Promise<Record<string, number>> {
  const unique = [...new Set(ids)];
  const chunks = Array.from({length: Math.ceil(unique.length / 100)}, (_, i) => unique.slice(i*100, (i+1)*100));
  const responses = await Promise.all(chunks.map(productIds => api<{items: {productId: string; available: number}[]}>(
    "/licenses/availability/batch", {method: "POST", cache: "no-store", body: JSON.stringify({productIds})})));
  return Object.fromEntries(responses.flatMap(r => r.items.map(i => [i.productId, i.available])));
}

export function findLicenseSerial(serial: string) {
  return api<LicenseKey>(`/licenses/serial/${encodeURIComponent(serial.trim())}`, {auth: true, cache: "no-store"});
}

export function getMyActivation(id: string) {
  return api<import("./types").ActivationState>(`/licenses/me/${encodeURIComponent(id)}/activation`, {auth: true, cache: "no-store"});
}
export function changeMyActivation(id: string, request: import("./types").ActivationRequest) {
  return api<import("./types").ActivationState>(`/licenses/me/${encodeURIComponent(id)}/activation`, {auth: true, method: "POST", cache: "no-store", body: JSON.stringify(request)});
}
export function getStaffActivation(id: string) {
  return api<import("./types").StaffActivation>(`/licenses/${encodeURIComponent(id)}/activation`, {auth: true, cache: "no-store"});
}
export function setupMockActivation(id: string, request: import("./types").ActivationSetup) {
  return api<import("./types").ActivationState>(`/licenses/${encodeURIComponent(id)}/activation/mock`, {auth: true, method: "POST", cache: "no-store", body: JSON.stringify(request)});
}
