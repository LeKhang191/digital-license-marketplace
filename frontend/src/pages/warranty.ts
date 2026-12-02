type Warranty = { warrantyDays?: number | null; warrantyExpiresAtUtc?: string | null };
export function warrantyLabel(w?: Warranty, now = Date.now()): string {
  if (w?.warrantyDays == null) return "Chưa có thông tin thời hạn bảo hành";
  if (w.warrantyDays === 0) return "Không có bảo hành theo thời hạn";
  const expiry = Date.parse(w.warrantyExpiresAtUtc ?? "");
  if (!Number.isFinite(expiry)) return "Chưa xác định hạn bảo hành";
  return `${now < expiry ? "Còn bảo hành" : "Hết hạn bảo hành"} · ${new Date(expiry).toLocaleString("vi-VN")}`;
}
export function activationGuide(platform?: string | null): string {
  switch (platform?.trim().toLowerCase()) {
    case "steam": return "Mở Steam, chọn Games > Activate a Product on Steam, nhập mã và xác nhận.";
    case "xbox": return "Đăng nhập tài khoản Microsoft phù hợp, mở redeem.microsoft.com và nhập mã.";
    case "playstation": return "Mở PlayStation Store, chọn Redeem Codes, nhập mã và xác nhận đúng khu vực.";
    case "gog": return "Đăng nhập GOG, mở trang Redeem Code và nhập mã.";
    case "epic": case "epic games": return "Đăng nhập Epic Games, chọn Redeem Code trong menu tài khoản và nhập mã.";
    case "nintendo": return "Mở Nintendo eShop trên máy, chọn Redeem Code và nhập mã đúng khu vực.";
    case "ea app": return "Mở EA app, chọn Redeem Code trong thư viện và nhập mã.";
    case "ubisoft connect": return "Mở Ubisoft Connect, chọn Activate a key và nhập mã.";
    default: return "Kiểm tra nền tảng và khu vực của sản phẩm; liên hệ hỗ trợ nếu chưa rõ cách kích hoạt.";
  }
}

export function activationLinks(platform?: string | null): { redeem?: string; client?: string } {
  switch (platform?.trim().toLowerCase()) {
    case "steam": return {redeem: "https://store.steampowered.com/account/registerkey", client: "steam://open/activateproduct"};
    case "xbox": return {redeem: "https://redeem.microsoft.com/"};
    case "gog": return {redeem: "https://www.gog.com/redeem"};
    default: return {};
  }
}
