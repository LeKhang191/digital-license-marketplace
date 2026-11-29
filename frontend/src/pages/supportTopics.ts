// One ticket = one issue code. Existing refund/replacement contracts remain unchanged.
export const SUPPORT_GROUPS = [
  { id: "key", label: "Key & kích hoạt", codes: ["INVALID_KEY", "KEY_ALREADY_USED", "KEY_NOT_RECEIVED", "KEY_OTHER"] },
  { id: "payment", label: "Thanh toán & hoàn tiền", codes: ["PAYMENT_ISSUE", "WALLET_TOPUP_ISSUE", "REFUND_REQUEST", "PAYMENT_OTHER"] },
  { id: "catalog", label: "Sản phẩm & thông tin", codes: ["WRONG_PRODUCT", "CATALOG_INFO", "CATALOG_OTHER"] },
  { id: "other", label: "Khác", codes: ["OTHER"] },
] as const;
export type SupportGroupId = typeof SUPPORT_GROUPS[number]["id"];
export function groupForCategory(code: string): SupportGroupId | "" {
  return SUPPORT_GROUPS.find(g => g.codes.some(c => c === code))?.id ?? "";
}
export function isOtherTopic(code: string): boolean {
  return ["OTHER", "KEY_OTHER", "PAYMENT_OTHER", "CATALOG_OTHER"].includes(code);
}
