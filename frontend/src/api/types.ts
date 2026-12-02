export interface LicensePolicy {
  licenseType?: string | null;
  activationModel?: string | null;
  redeemLimit?: number | null;
  activationLimit?: number | null;
  deviceLimit?: number | null;
  deviceTransferPolicy?: string | null;
  accountTransferPolicy?: string | null;
}

export interface ActivationDevice { id: string; name: string }
export interface ActivationEvent {
  requestId: string; action: string; deviceId: string; deviceName?: string | null;
  previousDeviceId?: string | null; atUtc: string;
}
export interface ActivationState extends LicensePolicy {
  mode: "EXTERNAL" | "MOCK_UNCONFIGURED" | "MOCK_MANAGED";
  source: string;
  activationStatus: string;
  redeemCount?: number | null;
  activationCount?: number | null;
  activeDeviceCount?: number | null;
  allowTransfer?: boolean | null;
  canManage: boolean;
  issuedAtUtc?: string | null;
  expiresAtUtc?: string | null;
  firstActivatedAtUtc?: string | null;
  lastActivatedAtUtc?: string | null;
  devices?: ActivationDevice[];
  knownDevices?: ActivationDevice[];
  history?: ActivationEvent[];
}
export interface ActivationRequest {
  requestId: string; action: "ACTIVATE" | "DEACTIVATE" | "TRANSFER";
  deviceId: string; deviceName?: string; previousDeviceId?: string;
}
export interface ActivationSetup { activationLimit: number; deviceLimit: number; allowTransfer: boolean; validityDays: number | null }
export interface StaffActivation { serialNumber: string; inventoryStatus: LicenseStatus; canConfigureMock: boolean; activation: ActivationState }

export interface SteamMetadata {
  source?: string; appId: number; name: string; description: string; headerImage: string; posterImage: string;
  screenshots: string[]; genres: string[]; developers: string[]; publishers: string[];
  releaseDate: string; minimumRequirements: string; recommendedRequirements: string; trailerUrl?: string | null;
}

export interface GameDetails {
  system?: string | null;
  productType?: string | null;
  baseGameId?: string | null;
  genres?: string | null;
  developer?: string | null;
  publisher?: string | null;
  releaseDate?: string | null;
  languages?: string | null;
  features?: string | null;
  players?: string | null;
  trailerUrl?: string | null;
  minimumRequirements?: string | null;
  recommendedRequirements?: string | null;
  editionContents?: string | null;
}

export interface RegionPolicy { mode: "UNKNOWN" | "ALLOW" | "DENY"; countries?: string[] | null; source?: string | null; }

export interface PreorderPlan { opensAtUtc: string; deliveryAtUtc: string; quantityLimit: number; price: number; reservationEnabled?: boolean; }

export interface PromotionQuote {
  campaignId: string;
  campaignRevision: number;
  basePrice: number;
  finalPrice: number;
  evaluatedAtUtc: string;
  quantityLimit?: number | null;
  customerLimit?: number | null;
  isVoucher?: boolean;
}

export interface Product {
  promotion?: PromotionQuote | null;
  preorderPlan?: PreorderPlan | null;
  regionPolicy?: RegionPolicy | null;
  publishAtUtc?: string | null;
  gameDetails?: GameDetails | null;
  licensePolicy?: LicensePolicy | null;
  storeUrl?: string | null;
  warrantyDays?: number | null;
  platform?: string | null;
  region?: string | null;
  edition?: string | null;
  familyCode?: string | null;
  productFamilyId?: string;
  steam?: SteamMetadata | null;
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  price: number;
  isActive: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface PagedProducts {
  items: Product[];
  page: number;
  pageSize: number;
  total: number;
}

export type OrderStatus =
  | "PREORDER_PAYING"
  | "PREORDER_PAID"
  | "PREORDER_RESERVED"
  | "PREORDER_EXPIRED"
  | "PENDING"
  | "PAID"
  | "COMPLETED"
  | "REFUNDING"
  | "REFUNDED"
  | "CANCELED";

export interface OrderItem {
  promotion?: PromotionQuote | null;
  activationCountry?: string | null;
  regionPolicy?: RegionPolicy | null;
  id: string;
  productId: string;
  price: number;
}

export interface Order {
  preorderPaymentEnabled?: boolean;
  preorderDeliveryAtUtc?: string | null;
  reservationExpiresAtUtc?: string | null;
  id: string;
  status: OrderStatus;
  totalAmount: number;
  createdAtUtc: string;
  items: OrderItem[];
  paymentUrl?: string | null;
  paymentMethod?: string;
  paidAtUtc?: string | null;
  refundedAmount?: number | null;
  taxRatePercent?: number | null;
  taxAmount?: number | null;
}


export interface ProductUpsertRequest {
  preorderPlan?: PreorderPlan | null;
  clearPreorderPlan?: boolean;
  regionPolicy?: RegionPolicy | null;
  publishAtUtc?: string | null;
  clearPublishSchedule?: boolean;
  gameDetails?: GameDetails | null;
  licensePolicy?: LicensePolicy | null;
  storeUrl?: string | null;
  warrantyDays?: number | null;
  preservePrice?: boolean;
  platform?: string | null;
  region?: string | null;
  edition?: string | null;
  familyCode?: string | null;
  name: string;
  slug: string;
  description: string;
  category: string;
  price: number;
  isActive: boolean;
}


export type LicenseStatus =
  | "AVAILABLE"
  | "ASSIGNED"
  | "RESERVED"
  | "DISABLED";

export interface LicenseKey {
  serialNumber?: string | null;
  id: string;
  productId: string;
  status: LicenseStatus;
  createdAtUtc: string;
  assignedAtUtc: string | null;
  importBatchId?: string | null;
  supplierName?: string | null;
  importReference?: string | null;
  unitCostVnd?: number | null;
}

export interface LicenseInventory {
  productId: string;
  total: number;
  available: number;
  assigned: number;
  disabled: number;
  reserved?: number;
  availableKnownCostVnd?: number;
  availableKnownCostKeys?: number;
}

export interface ImportLicensesRequest {
  productId: string;
  keys: string[];
  supplierId?: string;
  supplierName?: string;
  reference?: string;
  unitCostVnd?: number;
}

export interface ImportLicensesResponse {
  batchId?: string;
  productId: string;
  total: number;
  imported: number;
  duplicates: number;
  invalid: number;
}

export interface CustomerLicense {
  serialNumber?: string | null;
  warranty?: { licensePolicy?: LicensePolicy | null; warrantyDays?: number | null; warrantyExpiresAtUtc?: string | null; activationPlatform?: string | null; storeUrl?: string | null };
  id: string;
  productId: string;
  orderId: string;
  orderItemId: string;
  status: LicenseStatus;
  assignedAtUtc: string;
  revealedAtUtc?: string | null;
  isRevealed?: boolean;
}

export interface RevealLicenseResponse {
  id: string;
  licenseKey: string;
  revealedAtUtc?: string | null;
  isRevealed?: boolean;
}
