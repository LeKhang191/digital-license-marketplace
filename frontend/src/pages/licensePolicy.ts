import type { LicensePolicy } from "../api/types";

export const policyChoices = {
  licenseType: [["PERPETUAL", "Không giới hạn thời hạn"], ["SUBSCRIPTION", "Thuê bao"], ["TERM", "Có thời hạn"], ["TRIAL", "Dùng thử"]],
  activationModel: [["ACCOUNT_BOUND", "Theo tài khoản"], ["DEVICE_BOUND", "Theo thiết bị"], ["MULTI_DEVICE", "Nhiều thiết bị"]],
  deviceTransferPolicy: [["ACCOUNT_LOGIN", "Đăng nhập cùng tài khoản"], ["REACTIVATE", "Kích hoạt lại"], ["NOT_ALLOWED", "Không hỗ trợ chuyển thiết bị"], ["PUBLISHER_POLICY", "Theo chính sách nhà phát hành"]],
  accountTransferPolicy: [["ALLOWED", "Được chuyển theo chính sách"], ["NOT_ALLOWED", "Không hỗ trợ chuyển tài khoản"], ["PUBLISHER_POLICY", "Theo chính sách nhà phát hành"]],
} as const;

export function policyLabel(key: keyof typeof policyChoices, value?: string | null) {
  const options: readonly (readonly [string, string])[] = policyChoices[key];
  return options.find(([code]) => code === value)?.[1] ?? "Chưa xác minh";
}

export function policyRows(policy?: LicensePolicy | null): [string, string][] {
  if (!policy) return [];
  const fields = [["licenseType", "Loại bản quyền"], ["activationModel", "Hình thức kích hoạt"],
    ["deviceTransferPolicy", "Đổi thiết bị"], ["accountTransferPolicy", "Chuyển tài khoản"]] as const;
  const rows: [string, string][] = [];
  for (const [key, label] of fields) {
    const value = policyLabel(key, policy[key]);
    if (value !== "Chưa xác minh") rows.push([label, value]);
  }
  const limits = [["redeemLimit", "Số lần nhận bản quyền"], ["activationLimit", "Giới hạn kích hoạt"], ["deviceLimit", "Giới hạn thiết bị"]] as const;
  for (const [key, label] of limits) if (policy[key] != null) rows.push([label, String(policy[key])]);
  return rows;
}

export function activationStatusLabel(value: string) {
  return ({ UNKNOWN: "Chưa xác minh", INACTIVE: "Chưa kích hoạt", ACTIVE: "Đang hoạt động", EXPIRED: "Hết hạn", REVOKED: "Đã vô hiệu hóa" } as Record<string, string>)[value] ?? "Chưa xác minh";
}
