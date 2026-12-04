import { useEffect, useState } from "react";
import { api } from "../api/client";
import { listProducts } from "../api/products";
import type { Product } from "../api/types";
import { useLanguage } from "../i18n/LanguageContext";
import { collectExportRows, downloadCsv } from "./businessMetrics";

type Draft = { id: string; name: string; startsAtUtc: string; endsAtUtc: string; discountPercent: number; revision: number; rulesJson: string; state: "DRAFT" | "SCHEDULED" | "STOPPED"; quantityLimit?: number | null; customerLimit?: number | null; voucherCode?: string | null; voucherAmount?: number | null; stockTarget?: number | null };
type Preview = { productId: string; name: string; basePrice: number; finalPrice: number; actualDiscountPercent: number; excluded: boolean; floorApplied: boolean };
type Rule = { scope: string; target: string | null; discountPercent: number | null; excluded: boolean };
const scopes = ["Global", "System", "Launcher", "Category", "Family", "Game", "Variant"];
const systems = ["PC", "PS4", "PS5", "Xbox One", "Xbox Series", "Switch", "Switch 2"];
function readRules(raw: string): Rule[] {
  const values = JSON.parse(raw) as Array<Record<string, unknown>>;
  return values.map(r => ({ scope: String(r.scope ?? r.Scope), target: (r.target ?? r.Target ?? null) as string | null,
    discountPercent: (r.discountPercent ?? r.DiscountPercent ?? null) as number | null, excluded: Boolean(r.excluded ?? r.Excluded) }));
}
type Stock = { productId: string; available: number; knownCostKeys: number; inspectedKeys: number; maxKnownCost?: number | null };
const path = "/catalog/promotions";
function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function PromotionsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Draft[]>([]);
  const [summary, setSummary] = useState<{ total: number; draft: number; scheduled: number; active: number; ended: number; stopped: number; flashSale: number; voucher: number } | null>(null);
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [discount, setDiscount] = useState("10");
  const [quantityLimit, setQuantityLimit] = useState("");
  const [customerLimit, setCustomerLimit] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherRequired, setVoucherRequired] = useState(false);
  const [voucherAmount, setVoucherAmount] = useState("");
  const [stockTarget, setStockTarget] = useState("");
  const [rules, setRules] = useState<Rule[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productChoices, setProductChoices] = useState<Product[]>([]);
  const [history, setHistory] = useState<{ revision: number; createdAtUtc: string; snapshot: string }[] | null>(null);
  const [historyName, setHistoryName] = useState("");
  const [stock, setStock] = useState<Stock[]>([]);
  const [stockError, setStockError] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<Preview[]>([]);
  const [previewSearch, setPreviewSearch] = useState("");
  const [previewPage, setPreviewPage] = useState(1);
  useEffect(() => {
    if (!previewId) return;
    const controller = new AbortController();
    setStock([]); setStockError(false);
    api<Preview[]>(`${path}/${previewId}/preview?page=${previewPage}&search=${encodeURIComponent(previewSearch)}`, { auth: true, signal: controller.signal })
      .then(async rows => {
        if (controller.signal.aborted) return;
        setPreviewRows(rows);
        if (rows.length === 0) return;
        try {
          const result = await api<Stock[]>("/licenses/promotion-stock", { auth: true, method: "POST", body: JSON.stringify({ productIds: rows.map(r => r.productId) }), signal: controller.signal });
          if (!controller.signal.aborted) setStock(result);
        } catch { if (!controller.signal.aborted) setStockError(true); }
      }).catch(e => { if (!controller.signal.aborted) setError(String(e.message ?? e)); });
    return () => controller.abort();
  }, [previewId, previewPage, previewSearch, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    api<Draft[]>(`${path}?page=${page}`, { auth: true, signal: controller.signal }).then(result => { if (!controller.signal.aborted) setRows(result); }).catch(e => {
      if (!controller.signal.aborted) setError(String(e.message ?? e));
    });
    return () => controller.abort();
  }, [page, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setSummary(null);
    api<NonNullable<typeof summary>>(`${path}?summary=true`, { auth: true, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setSummary(result); })
      .catch(e => { if (!controller.signal.aborted) setError(String(e.message ?? e)); });
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    if (!rules.some(r => ["Family", "Game", "Variant"].includes(r.scope))) return;
    const controller = new AbortController();
    listProducts({ search: productSearch, signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setProductChoices(result.items);
    }).catch(() => { if (!controller.signal.aborted) setProductChoices([]); });
    return () => controller.abort();
  }, [productSearch, rules]);
  function changeRule(index: number, change: Partial<Rule>) {
    setRules(old => old.map((rule, i) => i === index ? { ...rule, ...change } : rule));
  }
  async function showHistory(row: Draft) {
    try {
      setHistoryName(row.name);
      setHistory(await api<{ revision: number; createdAtUtc: string; snapshot: string }[]>(`${path}/${row.id}/history`, { auth: true }));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  function reset() { setEdit(null); setName(""); setStart(""); setEnd(""); setDiscount("10"); setQuantityLimit(""); setCustomerLimit(""); setVoucherCode(""); setVoucherAmount(""); setStockTarget(""); setRules([]); setVoucherRequired(false); }
  async function transition(row: Draft, action: "schedule" | "stop") {
    setBusy(true); setError("");
    try {
      await api<Draft>(`${path}/${row.id}/${action}`, { auth: true, method: "POST", body: JSON.stringify({ revision: row.revision }) });
      if (edit?.id === row.id) reset();
      setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  function status(row: Draft) {
    if (row.state === "DRAFT") return t("Bản nháp", "Draft");
    if (row.state === "STOPPED") return t("Đã dừng", "Stopped");
    const now = Date.now();
    if (Date.parse(row.endsAtUtc) <= now) return t("Đã kết thúc", "Ended");
    return Date.parse(row.startsAtUtc) > now ? t("Đã lên lịch", "Scheduled") : t("Trong thời gian chạy", "In window");
  }
  async function save() {
    setBusy(true); setError("");
    try {
      await api<Draft>(edit ? `${path}/${edit.id}` : path, { auth: true, method: edit ? "PUT" : "POST", body: JSON.stringify({
        name, startsAtUtc: new Date(start).toISOString(), endsAtUtc: new Date(end).toISOString(), discountPercent: Number(discount), revision: edit?.revision ?? 0,
        quantityLimit: quantityLimit ? Number(quantityLimit) : null, customerLimit: customerLimit ? Number(customerLimit) : null,
        rules, voucherCode: voucherCode.trim() || null, voucherAmount: voucherAmount ? Number(voucherAmount) : null, stockTarget: stockTarget ? Number(stockTarget) : null,
      }) });
      reset(); setPage(1); setRefresh(v => v + 1);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return <div className="container"><h1>{t("Khuyến mãi", "Promotions")}</h1>
    <p className="muted">{t("Chiến dịch chỉ áp dụng vào giá bán khi tính năng giá khuyến mãi được bật trên máy chủ.", "Campaign prices apply only when public promotion pricing is enabled on the server.")}</p>
    <form className="card" onSubmit={e => { e.preventDefault(); void save(); }}>
      <h2>{edit ? t("Sửa chiến dịch", "Edit campaign") : t("Tạo chiến dịch", "Create campaign")}</h2>
      <label>{t("Tên chiến dịch", "Campaign name")}<input required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{t("Bắt đầu", "Start")}<input required type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label>
      <label>{t("Kết thúc", "End")}<input required type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></label>
      <label>{t("Giảm giá (%)", "Discount (%)")}<input required type="number" min="0.01" max="100" step="0.01" value={discount} onChange={e => setDiscount(e.target.value)} /></label>
      <section>
        <h3>{t("Phạm vi áp dụng", "Discount scope")}</h3>
        <p className="muted">{t("Không có quy tắc riêng: áp dụng toàn cửa hàng. Ngoại lệ luôn ưu tiên cao nhất.", "No custom rules: applies storewide. Exclusions always take precedence.")}</p>
        {rules.some(r => ["Family", "Game", "Variant"].includes(r.scope)) && <label>{t("Tìm sản phẩm để chọn", "Find a product")}<input value={productSearch} onChange={e => setProductSearch(e.target.value)} /></label>}
        {rules.map((rule, index) => <div className="row" key={index}>
          <select aria-label={t("Phạm vi", "Scope")} value={rule.scope} onChange={e => changeRule(index, { scope: e.target.value, target: null })}>{scopes.map(scope => <option key={scope} value={scope}>{({ Global: t("Toàn cửa hàng", "Storewide"), System: t("Hệ máy", "System"), Launcher: t("Nền tảng", "Launcher"), Category: t("Danh mục", "Category"), Family: t("Nhóm phiên bản", "Edition group"), Game: "Game", Variant: t("Phiên bản", "Variant") } as Record<string,string>)[scope]}</option>)}</select>
          {rule.scope === "System" ? <select aria-label={t("Hệ máy", "System")} value={rule.target ?? ""} onChange={e => changeRule(index, { target: e.target.value || null })}><option value="">{t("Chọn hệ máy", "Select system")}</option>{systems.map(v => <option key={v}>{v}</option>)}</select> : ["Family", "Game", "Variant"].includes(rule.scope) ? <select aria-label={t("Sản phẩm", "Product")} value={rule.target ?? ""} onChange={e => changeRule(index, { target: e.target.value || null })}><option value="">{t("Chọn sản phẩm", "Select product")}</option>{rule.target && !productChoices.some(p => (rule.scope === "Family" ? p.productFamilyId : p.id) === rule.target) && <option value={rule.target}>{t("Đã chọn trước đó", "Previously selected")}</option>}{productChoices.filter(p => rule.scope !== "Family" || p.productFamilyId).map(p => <option key={p.id} value={rule.scope === "Family" ? p.productFamilyId : p.id}>{[p.name,p.platform,p.edition,p.region].filter(Boolean).join(" · ")}</option>)}</select> : rule.scope !== "Global" ? <input required aria-label={t("Tên danh mục hoặc nền tảng", "Category or launcher name")} value={rule.target ?? ""} onChange={e => changeRule(index, { target: e.target.value || null })} /> : null}
          <label><input type="checkbox" checked={rule.excluded} onChange={e => changeRule(index, { excluded: e.target.checked, discountPercent: e.target.checked ? null : Number(discount) })} />{t("Ngoại lệ", "Exclude")}</label>
          {!rule.excluded && <input required aria-label={t("Giảm giá riêng (%)", "Custom discount (%)")} type="number" min="0.01" max="100" step="0.01" value={rule.discountPercent ?? ""} onChange={e => changeRule(index, { discountPercent: e.target.value ? Number(e.target.value) : null })} />}
          <button type="button" className="btn btn-secondary" onClick={() => setRules(old => old.filter((_,i) => i !== index))}>{t("Xóa quy tắc", "Remove rule")}</button>
        </div>)}
        <button type="button" className="btn btn-secondary" disabled={rules.length >= 100} onClick={() => setRules(old => [...old, { scope: "Global", target: null, discountPercent: Number(discount), excluded: false }])}>{t("Thêm quy tắc", "Add rule")}</button>
      </section>
      <label>{t("Tổng số key ưu đãi (để trống nếu không giới hạn)", "Total discounted keys (optional)")}<input type="number" min="1" max="1000000" value={quantityLimit} onChange={e => setQuantityLimit(e.target.value)} /></label>
      <label>{t("Số key tối đa mỗi khách", "Maximum keys per customer")}<input type="number" min="1" max={quantityLimit || "1000000"} value={customerLimit} onChange={e => setCustomerLimit(e.target.value)} /></label>
      <label>{t("Mã giảm giá (để trống nếu công khai)", "Voucher code (blank for public campaign)")}<input maxLength={32} required={voucherRequired} value={voucherCode} onChange={e => setVoucherCode(e.target.value.toUpperCase())} /></label>
      {voucherCode && <label>{t("Giảm cố định trên mỗi key (VNĐ, để trống nếu dùng %)", "Fixed discount per key (VND, blank for percentage)")}<input type="number" min="1" step="0.01" value={voucherAmount} onChange={e => setVoucherAmount(e.target.value)} /></label>}
      <label>{t("Mục tiêu tồn kho mỗi phiên bản", "Stock target per variant")}<input type="number" min="1" max="1000000" value={stockTarget} onChange={e => setStockTarget(e.target.value)} /></label>
      <p className="muted">{t("Chiến dịch có hạn mức chỉ dùng Ví DLM. Voucher không cộng dồn với ưu đãi công khai.", "Limited campaigns require DLM Wallet. Vouchers do not stack with public discounts.")}</p>
      <div className="row"><button className="btn" disabled={busy || !start || !end || end <= start || (voucherRequired && !voucherCode.trim())}>{t("Lưu bản nháp", "Save draft")}</button><button type="button" className="btn btn-secondary" disabled={busy} onClick={reset}>{t("Hủy", "Cancel")}</button></div>
    </form>
    {error && <p role="alert">{error}</p>}
    {(() => {
      const ps = summary;
      if (!ps) return <p className="muted">{t("Chưa có thống kê toàn bộ chiến dịch", "Campaign totals unavailable")}</p>;
      return <div className="grid admin-summary" style={{ marginBottom: 14 }}>
        <div className="card"><h2>{t("Bản nháp / Lên lịch", "Draft / Scheduled")}</h2><strong>{ps.draft} / {ps.scheduled}</strong><div className="muted">{t("Đã dừng", "Stopped")}: {ps.stopped} · {t("Trong thời gian chạy", "In window")}: {ps.active} · {t("Kết thúc", "Ended")}: {ps.ended}</div></div>
        <div className="card"><h2>Flash Sale / Voucher</h2><strong>{ps.flashSale} / {ps.voucher}</strong><div className="muted">{t("Toàn bộ", "All campaigns")}: {ps.total}</div></div>
      </div>;
    })()}
    <div className="card"><div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}><h2 style={{ margin: 0 }}>{t("Chiến dịch", "Campaigns")}</h2><button type="button" className="btn btn-secondary" disabled={exporting || !summary?.total} onClick={async () => {
      setExporting(true); setError("");
      try {
      const all = await collectExportRows(async page => {
        const items = await api<Draft[]>(`${path}?page=${page}`, {auth:true});
        const counts = await api<{total:number}>(`${path}?summary=true`, {auth:true});
        return {items, total: counts.total};
      }, 20);
      downloadCsv("promotions-all.csv",
      ["Ten", "Trang thai", "Giam %", "Voucher", "Giam co dinh", "Gioi han key", "Muc tieu ton kho", "Bat dau UTC", "Ket thuc UTC"],
      all.map(r => [r.name, r.state, r.discountPercent, r.voucherCode ? "Yes" : "", r.voucherAmount ?? "", r.quantityLimit ?? "", r.stockTarget ?? "", r.startsAtUtc, r.endsAtUtc]),
    ); } catch (e) { setError((e as Error).message); } finally { setExporting(false); }
    }}>{t("Xuất CSV toàn bộ", "Export all CSV")}</button></div>
      {rows.map(row => <div className="row" key={row.id}><span>{row.name} · {status(row)} · {row.voucherAmount != null ? `${row.voucherAmount.toLocaleString()} ₫` : `${row.discountPercent}%`}{row.voucherCode ? ` · ${row.voucherCode}` : ""}{row.quantityLimit ? ` · ${row.quantityLimit} key` : ""} · {new Date(row.startsAtUtc).toLocaleString()} – {new Date(row.endsAtUtc).toLocaleString()}</span><button className="btn btn-secondary" disabled={busy || row.state !== "DRAFT"} onClick={() => { setEdit(row); setVoucherRequired(false); setName(row.name); setStart(localDate(row.startsAtUtc)); setEnd(localDate(row.endsAtUtc)); setDiscount(String(row.discountPercent)); setQuantityLimit(row.quantityLimit?.toString() ?? ""); setCustomerLimit(row.customerLimit?.toString() ?? ""); setVoucherCode(row.voucherCode ?? ""); setVoucherAmount(row.voucherAmount?.toString() ?? ""); setStockTarget(row.stockTarget?.toString() ?? ""); setRules(readRules(row.rulesJson)); }}>{t("Sửa", "Edit")}</button>{row.state === "DRAFT" && <button type="button" className="btn btn-secondary" disabled={busy || Date.parse(row.endsAtUtc) <= Date.now()} onClick={() => void transition(row, "schedule")}>{t("Lên lịch", "Schedule")}</button>}{row.state === "SCHEDULED" && Date.parse(row.endsAtUtc) > Date.now() && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void transition(row, "stop")}>{t("Dừng lịch", "Stop schedule")}</button>}<button className="btn btn-secondary" type="button" onClick={() => { setPreviewRows([]); setPreviewPage(1); setPreviewSearch(""); setPreviewId(row.id); }}>{t("Xem giá dự kiến", "Preview prices")}</button><button type="button" className="btn btn-secondary" onClick={() => void showHistory(row)}>{t("Lịch sử", "History")}</button><button type="button" className="btn btn-secondary" onClick={() => { setEdit(null); setVoucherRequired(Boolean(row.voucherCode)); setName(row.name + " - Copy"); setStart(localDate(row.startsAtUtc)); setEnd(localDate(row.endsAtUtc)); setDiscount(String(row.discountPercent)); setQuantityLimit(row.quantityLimit?.toString() ?? ""); setCustomerLimit(row.customerLimit?.toString() ?? ""); setVoucherCode(""); setVoucherAmount(row.voucherAmount?.toString() ?? ""); setStockTarget(row.stockTarget?.toString() ?? ""); setRules(readRules(row.rulesJson)); if (row.voucherCode) setError(t("Nhập mã mới cho bản sao voucher trước khi lưu.", "Enter a new voucher code before saving the copy.")); }}>{t("Sao chép bản nháp", "Copy draft")}</button></div>)}
      <div className="row"><button className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>{t("Trước", "Previous")}</button><span>{page}</span><button className="btn btn-secondary" disabled={rows.length < 20} onClick={() => setPage(p => p + 1)}>{t("Tiếp", "Next")}</button></div>
    </div>
    {history && <section className="card"><h2>{t("Lịch sử chiến dịch", "Campaign history")} — {historyName}</h2>{history.map(h => {
      const snapshot = JSON.parse(h.snapshot);
      return <div className="row" key={h.revision}><span>{new Date(h.createdAtUtc).toLocaleString()}</span><span>{t("Lần cập nhật", "Revision")} {h.revision}</span><span>{snapshot.State ?? snapshot.state ?? "DRAFT"}</span></div>;
    })}<button type="button" className="btn btn-secondary" onClick={() => setHistory(null)}>{t("Đóng", "Close")}</button></section>}
    {previewId && <section className="card"><h2>{t("Giá dự kiến", "Price preview")}</h2>
      <p>{t("Giá dự kiến của riêng chiến dịch này; giá bán thực tế còn phụ thuộc chiến dịch khác và cấu hình máy chủ.", "Preview of this campaign only; actual selling price depends on overlapping campaigns and server configuration.")}</p>
      <input aria-label={t("Tìm game", "Find game")} value={previewSearch} onChange={e => { setPreviewRows([]); setPreviewPage(1); setPreviewSearch(e.target.value); }} />
      {stockError && <p role="alert">{t("Không tải được tồn kho và giá vốn.", "Stock and cost information unavailable.")}</p>}
      {previewRows.map(row => <div className="row" key={row.productId}><span>{row.name}</span><span>{row.basePrice.toLocaleString()} ₫ → {row.finalPrice.toLocaleString()} ₫ ({row.actualDiscountPercent}%)</span>{row.excluded && <span>{t("Ngoại lệ", "Excluded")}</span>}{row.floorApplied && <span>{t("Giới hạn giá sàn", "Price floor")}</span>}{(() => {
        const stats = stock.find(x => x.productId === row.productId);
        if (!stats || row.excluded || row.basePrice === row.finalPrice) return null;
        const target = rows.find(x => x.id === previewId)?.stockTarget;
        return <span>{t("Có thể bán", "Sellable")}: {stats.available}{target != null && stats.available < target ? ` · ${t("Thiếu so với mục tiêu", "Below target")}: ${target - stats.available}` : ""} · {stats.maxKnownCost != null && row.finalPrice < stats.maxKnownCost ? t("Có nguy cơ lỗ theo giá vốn đã biết", "Loss risk against known cost") : t("Không phát hiện giá dưới vốn đã biết", "No known below-cost price")}{stats.knownCostKeys < stats.inspectedKeys || stats.inspectedKeys === 0 ? ` · ${t("Chưa đủ dữ liệu giá vốn", "Incomplete cost coverage")}` : ""}</span>;
      })()}</div>)}
      <div className="row"><button type="button" className="btn btn-secondary" disabled={previewPage === 1} onClick={() => setPreviewPage(p => p - 1)}>{t("Trước", "Previous")}</button><span>{previewPage}</span><button type="button" className="btn btn-secondary" disabled={previewRows.length < 20} onClick={() => setPreviewPage(p => p + 1)}>{t("Tiếp", "Next")}</button><button type="button" className="btn btn-secondary" onClick={() => setPreviewId(null)}>{t("Đóng", "Close")}</button></div>
    </section>}
    </div>;
}
