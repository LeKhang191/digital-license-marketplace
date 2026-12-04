import { PriceAudit } from "../components/PriceAudit";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { RefreshButton } from "../components/RefreshButton";
import { vnd } from "../components/format";
import { collectExportRows, downloadCsv, transactionDateBounds } from "./businessMetrics";

type Transaction = {
  id: string; keycloakUserId: string; customerEmail: string | null;
  totalAmount: number; taxRatePercent?: number | null; taxAmount?: number | null; discountAmount?: number | null;
  paymentMethod: string; paymentRef: string | null;
  status: string; paidAtUtc: string; netRevenue: number | null; cost: number | null; grossProfit: number | null;
};
type Summary = {
  totalOrders: number; completedOrders: number; refundedOrders: number;
  grossRevenue: number; refundedAmount: number; netRevenue: number;
  demoTaxTotal: number; taxKnownOrders: number;
  pageKnownCost: number; costCoveredOrders: number; unknownCostOrders: number;
};
type AuditPage = { total: number; refunded: number; page: number; pageSize: number; summary?: Summary; items: Transaction[] };
const labels: Record<string, string> = { PAID: "Đã thanh toán", COMPLETED: "Hoàn thành", REFUNDING: "Đang hoàn tiền", REFUNDED: "Đã hoàn tiền", CANCELED: "Đã hủy" };

export function TransactionsPage() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [data, setData] = useState<AuditPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null); setData(null);
    const q = new URLSearchParams({ page: String(page), pageSize: "10" });
    try {
      const bounds = transactionDateBounds(from, to);
      if (bounds.from) q.set("from", bounds.from);
      if (bounds.toExclusive) q.set("toExclusive", bounds.toExclusive);
    } catch (e) { setError((e as Error).message); setLoading(false); return; }
    if (status) q.set("status", status);
    if (paymentMethod) q.set("paymentMethod", paymentMethod);
    api<AuditPage>(`/transactions?${q}`, { auth: true })
      .then(result => { if (!cancelled) setData(result); })
      .catch((e: Error) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, revision, from, to, status, paymentMethod]);

  const s = data?.summary;
  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    if (!data || exporting) return;
    setExporting(true); setError(null);
    try {
    const q = new URLSearchParams({ pageSize: "100" });
    const bounds = transactionDateBounds(from, to);
    if (bounds.from) q.set("from", bounds.from);
    if (bounds.toExclusive) q.set("toExclusive", bounds.toExclusive);
    if (status) q.set("status", status);
    if (paymentMethod) q.set("paymentMethod", paymentMethod);
    const items = await collectExportRows(async page => {
      q.set("page", String(page));
      const result = await api<AuditPage>(`/transactions?${q}`, { auth: true });
      return { items: result.items, total: result.total };
    }, 100);
    downloadCsv(
      "transactions-filtered.csv",
      ["Ma don", "Phuong thuc", "Trang thai", "Thanh toan luc", "Tong tien", "Chiet khau", "Thue demo", "Doanh thu sau hoan", "Gia von", "Lai gop (khong phai loi nhuan rong)"],
      items.map(t => [
        t.id, t.paymentMethod, t.status, t.paidAtUtc, t.totalAmount,
        t.discountAmount ?? "unknown", t.taxAmount ?? "unknown",
        t.netRevenue ?? "unknown", t.cost ?? "unknown", t.grossProfit ?? "unknown",
      ]),
    );
    } catch (e) { setError((e as Error).message); } finally { setExporting(false); }
  }

  return <div className="container">
    <h1>Quản lý giao dịch</h1>
    <div className="grid admin-summary">
      <div className="card"><h2>Đơn đã thanh toán</h2><strong>{s?.totalOrders ?? data?.total ?? "—"}</strong><div className="muted">Hoàn thành: {s?.completedOrders ?? "—"} · Hoàn tiền: {s?.refundedOrders ?? data?.refunded ?? "—"}</div></div>
      <div className="card"><h2>Tiền thu sau hoàn (theo kỳ thanh toán)</h2><strong>{s ? vnd(s.netRevenue) : "—"}</strong><div className="muted">Gộp: {s ? vnd(s.grossRevenue) : "—"} · Hoàn: {s ? vnd(s.refundedAmount) : "—"}</div></div>
      <div className="card"><h2>Thuế demo (không phải VAT pháp lý)</h2><strong>{s ? vnd(s.demoTaxTotal) : "—"}</strong><div className="muted">Có dữ liệu thuế: {s ? `${s.taxKnownOrders}/${s.totalOrders}` : "—"}</div></div>
      <div className="card"><h2>Giá vốn trang hiện tại</h2><strong>{s ? vnd(s.pageKnownCost) : "—"}</strong><div className="muted">Đủ giá vốn: {s?.costCoveredOrders ?? "—"} · Chưa rõ: {s?.unknownCostOrders ?? "—"}</div></div>
    </div>
    <p className="muted" style={{ marginTop: 8 }}>Lưu ý: Lãi gộp chỉ tính trên giá vốn key đã biết và doanh thu sau hoàn, không phải lợi nhuận ròng (chưa trừ phí cổng thanh toán và chi phí vận hành).</p>
    <div className="card" style={{ marginTop: 16 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ margin: 0 }}>Danh sách giao dịch</h2>
        <div className="row">
          <button type="button" className="btn btn-secondary" disabled={exporting || !data || !data.total} onClick={exportCsv}>{exporting ? "Đang xuất..." : "Xuất CSV theo bộ lọc"}</button>
          <RefreshButton loading={loading} onClick={() => setRevision(n => n + 1)} />
        </div>
      </div>
      <div className="row" style={{ marginTop: 12, flexWrap: "wrap", gap: 10 }}>
        <span className="muted">Ngày nghiệp vụ (UTC+7)</span><label>Từ ngày <input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} /></label>
        <label>Đến ngày <input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} /></label>
        <label>Trạng thái <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">Tất cả</option><option value="COMPLETED">Hoàn thành</option><option value="PAID">Đã thanh toán</option><option value="REFUNDING">Đang hoàn tiền</option><option value="REFUNDED">Đã hoàn tiền</option></select></label>
        <label>Phương thức <select value={paymentMethod} onChange={e => { setPaymentMethod(e.target.value); setPage(1); }}><option value="">Tất cả</option><option value="WALLET">Ví DLM</option><option value="VNPAY">VNPay</option></select></label>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {loading && <p role="status">Đang tải...</p>}
      {data && <>
        <div className="admin-table-container"><table className="admin-table">
          <thead><tr><th>Mã đơn hàng</th><th>Khách hàng</th><th>Số tiền</th><th>Chiết khấu</th><th>Thuế demo</th><th>Phương thức</th><th>Trạng thái đơn</th><th>Thanh toán lúc</th><th>Doanh thu sau hoàn</th><th>Giá vốn</th><th>Lãi gộp</th></tr></thead>
          <tbody>{data.items.map(t => <tr key={t.id}>
            <td>{t.id}<div className="muted">{t.paymentRef ?? "—"}</div></td><td>{t.customerEmail || t.keycloakUserId}</td>
            <td>{vnd(t.totalAmount)}</td><td>{t.discountAmount == null ? "Chưa rõ" : vnd(t.discountAmount)}</td><td>{t.taxAmount == null ? "Chưa rõ" : vnd(t.taxAmount)}</td><td>{t.paymentMethod === "WALLET" ? "Ví DLM" : t.paymentMethod}</td>
            <td>{labels[t.status] ?? t.status}</td><td>{new Date(t.paidAtUtc).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</td>
            <td>{t.netRevenue == null ? "—" : vnd(t.netRevenue)}</td><td>{t.cost == null ? "Chưa rõ" : vnd(t.cost)}</td><td>{t.grossProfit == null ? "—" : vnd(t.grossProfit)}</td>
          </tr>)}{!data.items.length && <tr><td colSpan={11}>Không có giao dịch trên trang này.</td></tr>}</tbody>
        </table></div>
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(n => n - 1)}>Trước</button>
          <span>Trang {page} / {Math.max(1, Math.ceil(data.total / data.pageSize))}</span>
          <button className="btn btn-secondary" disabled={page * data.pageSize >= data.total} onClick={() => setPage(n => n + 1)}>Sau</button>
        </div>
      </>}
    </div>
    <PriceAudit />
  </div>;
}
