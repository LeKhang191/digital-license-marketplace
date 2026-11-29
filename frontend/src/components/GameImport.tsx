import { useState } from "react";
import { ApiError } from "../api/client";
import { previewSteam, importSteam } from "../api/products";
import type { SteamMetadata } from "../api/types";

function importError(error: unknown): string {
  if (error instanceof ApiError) {
    const messages: Record<string, string> = {
      METADATA_CONFIG: "Máy chủ chưa cấu hình đúng nguồn metadata hoặc thông tin IGDB. Kiểm tra cấu hình Catalog.",
      METADATA_AUTH: "Nguồn metadata từ chối xác thực. Kiểm tra Client ID, Client Secret và quyền IGDB.",
      METADATA_QUERY: "IGDB từ chối truy vấn dữ liệu. Kiểm tra log Catalog Service.",
      METADATA_RATE_LIMIT: "Nguồn metadata đang giới hạn lượt gọi. Thử lại sau.",
      METADATA_TIMEOUT: "Nguồn metadata phản hồi quá lâu. Kiểm tra kết nối từ máy chủ Catalog.",
      METADATA_UNAVAILABLE: "Không kết nối được nguồn metadata. Kiểm tra log Catalog, cấu hình và mạng.",
    };
    if (error.code && messages[error.code]) return messages[error.code];
    if (error.status === 400) return "Steam App ID, URL hoặc giá bán không hợp lệ.";
    if (error.status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    if (error.status === 403) return "Tài khoản không có quyền nhập sản phẩm.";
    if (error.status === 404) return "IGDB chưa có ánh xạ game duy nhất cho Steam App ID này.";
    if (error.status === 409) return "Game này đã có trong danh mục. Hãy tìm và chỉnh sửa sản phẩm hiện có.";
    if (error.status === 503) return "Nguồn metadata tạm không khả dụng. Kiểm tra kết nối và cấu hình Twitch/IGDB trên máy chủ.";
  }
  return error instanceof Error ? error.message : "Không thể nhập metadata.";
}

export function GameImport({ onImported }: { onImported: () => void }) {
  const [app, setApp] = useState("");
  const [price, setPrice] = useState("250000");
  const [preview, setPreview] = useState<SteamMetadata | null>(null);
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const validPrice = Number.isInteger(Number(price)) && Number(price) >= 5000 && Number(price) <= 9999999999;

  async function action(save: boolean) {
    if (busy || (save && (!preview || !validPrice))) return;
    setBusy(save ? "save" : "preview");
    setError(""); setMessage("");
    if (!save) setPreview(null);
    try {
      if (save && preview) {
        await importSteam(String(preview.appId), Number(price));
        setPreview(null); setApp("");
        setMessage("Đã nhập sản phẩm ở trạng thái ẩn. Kiểm tra kho trước khi mở bán.");
        onImported();
      } else {
        setPreview(await previewSteam(app.trim()));
      }
    } catch (e) { setError(importError(e)); }
    finally { setBusy(null); }
  }

  return <section className="card steam-import" aria-busy={Boolean(busy)}>
    <h2>Nhập game từ Twitch / IGDB</h2>
    <p className="muted">Dữ liệu và ảnh lấy từ IGDB. Steam App ID chỉ dùng để tra cứu. Sản phẩm mới mặc định ẩn, không mua key.</p>
    <form className="game-import-search" onSubmit={e => { e.preventDefault(); void action(false); }}>
      <label>Steam App ID hoặc URL
        <input required maxLength={500} value={app} onChange={e => { setApp(e.target.value); setPreview(null); setError(""); setMessage(""); }} placeholder="VD: 730 hoặc https://store.steampowered.com/app/730/" disabled={Boolean(busy)} />
      </label>
      <button className="btn" disabled={Boolean(busy) || !app.trim()}>{busy === "preview" ? "Đang lấy dữ liệu…" : "Xem trước"}</button>
    </form>
    {preview && <div className="steam-preview">
      <h3>{preview.name}</h3>
      <p className="muted">App ID: {preview.appId} · Nguồn: {preview.source ?? "Steam"}</p>
      {preview.headerImage && <img src={preview.headerImage} alt={preview.name} />}
      <p>{preview.description || "Chưa có mô tả."}</p>
      <div className="game-import-search">
        <label>Giá bán (VNĐ)
          <input type="number" min={5000} max={9999999999} step={1} value={price} onChange={e => setPrice(e.target.value)} disabled={Boolean(busy)} />
        </label>
        <button className="btn" type="button" disabled={Boolean(busy) || !validPrice} onClick={() => void action(true)}>{busy === "save" ? "Đang nhập…" : "Nhập sản phẩm"}</button>
      </div>
      {!validPrice && <p className="muted">Giá phải là số nguyên từ 5.000 đến 9.999.999.999 VNĐ.</p>}
    </div>}
    {error && <p className="alert" role="alert">{error}</p>}
    {message && <p className="alert-success" role="status">{message}</p>}
  </section>;
}
