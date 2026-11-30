import { useEffect, useState } from "react";
import { api } from "../api/client";
import { vnd } from "./format";

type Game = { gameId: string; title: string; priceUsd: number };
type Reference = { gameId: string | null; title: string | null; priceUsd: number | null; exchangeRate: number | null; priceVnd: number | null; syncedAtUtc: string | null; sellingPrice: number; pricingMode: string; adjustment: number; minimumPrice: number };
type History = { id: string; oldPrice: number; newPrice: number; source: string; actor: string | null; createdAtUtc: string };

export function PriceReference({ id, name, pc, onPrice, onBusy }: { id: string; name: string; pc: boolean; onPrice: (price: number) => void; onBusy: (busy: boolean) => void }) {
  const path = `/catalog/products/${id}/price-reference`;
  const [query, setQuery] = useState(name);
  const [games, setGames] = useState<Game[]>([]);
  const [reference, setReference] = useState<Reference | null>(null);
  const [rate, setRate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState("Manual");
  const [adjust, setAdjust] = useState("0");
  const [minimum, setMinimum] = useState("0");
  const [manual, setManual] = useState("0");
  const [history, setHistory] = useState<History[] | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  function accept(r: Reference) {
    setReference(r); setMode(r.pricingMode); setAdjust(String(r.adjustment));
    setMinimum(String(r.minimumPrice)); setManual(String(r.sellingPrice));
  }
  useEffect(() => {
    const controller = new AbortController();
    api<Reference>(path, { auth: true, signal: controller.signal }).then(r => {
      accept(r); setRate(r.exchangeRate === null ? "" : String(r.exchangeRate)); setSelected(r.gameId ?? "");
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path]);
  async function run(fn: () => Promise<void>) {
    setBusy(true); onBusy(true); setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Không thể đồng bộ giá"); }
    finally { setBusy(false); onBusy(false); }
  }
  const candidate = mode === "Manual" ? Number(manual) : Math.max(Number(minimum), Math.round((reference?.priceVnd ?? 0) * (mode === "Percentage" ? 1 + Number(adjust)/100 : 1) + (mode === "Amount" ? Number(adjust) : 0)));
  async function loadHistory(page: number) {
    setHistory(await api<History[]>(`/catalog/products/${id}/price-history?page=${page}`, { auth: true })); setHistoryPage(page);
  }
  return <section className="admin-form-full">
    <h2>Quản lý giá</h2>
    <fieldset disabled={busy}>
      {pc && <><div className="admin-form-grid">
        <label>Tìm trên CheapShark<input value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div><button className="btn btn-secondary" type="button" disabled={query.trim().length < 2} onClick={() => void run(async () => {
          const results = await api<Game[]>(`/catalog/products/price-reference/search?${new URLSearchParams({ title: query })}`, { auth: true });
          setGames(results); setSelected(""); if (!results.length) setError("Không tìm thấy game phù hợp");
        })}>Tìm game</button></div>
        {games.length > 0 && <label>Game tham chiếu<select value={selected} onChange={e => setSelected(e.target.value)}><option value="">Chọn game</option>{games.map(g => <option key={g.gameId} value={g.gameId}>{g.title} — ${g.priceUsd}</option>)}</select></label>}
        <label>Tỷ giá USD/VND<input type="number" min={1000} max={100000} step="0.01" value={rate} onChange={e => setRate(e.target.value)} /></label>
      </div>
      <div className="row"><button type="button" className="btn" disabled={!selected || !Number.isFinite(Number(rate)) || Number(rate) < 1000 || Number(rate) > 100000} onClick={() => void run(async () => {
        const r = await api<Reference>(path, { method: "PUT", auth: true, body: JSON.stringify({ gameId: selected, exchangeRate: Number(rate) }) }); accept(r); onPrice(r.sellingPrice); setHistory(null);
      })}>Đồng bộ giá</button>{reference?.gameId && <button type="button" className="btn btn-secondary" onClick={() => void run(async () => {
        await api<void>(path, { method: "DELETE", auth: true }); accept(await api<Reference>(path, {auth:true})); setSelected(""); setGames([]);
      })}>Bỏ liên kết</button>}</div>
    </>}
    {reference?.gameId && <div><strong>{reference.title}</strong><p>${reference.priceUsd} · {vnd(reference.priceVnd ?? 0)}</p>{reference.syncedAtUtc && <p className="muted">{new Date(reference.syncedAtUtc).toLocaleString("vi-VN")}</p>}</div>}
    {reference && <>
      <div className="admin-form-grid">
        <label>Định giá<select value={mode} onChange={e => setMode(e.target.value)}>
          <option value="Manual">Giá cố định</option><option value="Percentage" disabled={!pc || !reference.gameId}>Theo phần trăm</option><option value="Amount" disabled={!pc || !reference.gameId}>Theo số tiền</option>
        </select></label>
        {mode === "Manual" ? <label>Giá bán (VNĐ)<input type="number" min={0} step="1" value={manual} onChange={e => setManual(e.target.value)}/></label> : <>
          <label>{mode === "Percentage" ? "Điều chỉnh (%)" : "Điều chỉnh (VNĐ)"}<input type="number" step={mode === "Percentage" ? "0.01" : "1"} value={adjust} onChange={e => setAdjust(e.target.value)}/></label>
          <label>Giá tối thiểu (VNĐ)<input type="number" min={0} step="1" value={minimum} onChange={e => setMinimum(e.target.value)}/></label>
        </>}
      </div>
      <p>Giá bán dự kiến: <strong>{Number.isFinite(candidate) ? vnd(candidate) : "—"}</strong></p>
      <div className="row"><button type="button" className="btn" disabled={!Number.isFinite(candidate) || candidate < 0 || candidate > 9999999999.99 || (mode !== "Manual" && (!reference.gameId || candidate <= 0 || Number(minimum) < 0))} onClick={() => void run(async () => {
        const r = await api<Reference>(`/catalog/products/${id}/pricing`, {method:"PUT",auth:true,body:JSON.stringify({mode,adjustment:mode === "Manual" ? 0 : Number(adjust),minimumPrice:mode === "Manual" ? 0 : Number(minimum),manualPrice:mode === "Manual" ? Number(manual) : null})});
        accept(r); onPrice(r.sellingPrice); setHistory(null);
      })}>Lưu giá bán</button><button type="button" className="btn btn-secondary" onClick={() => void run(() => loadHistory(1))}>Lịch sử giá</button></div>
      {history && <><div className="admin-table-container"><table className="admin-table"><thead><tr><th>Thời gian</th><th>Giá cũ</th><th>Giá mới</th><th>Nguồn</th></tr></thead><tbody>{history.map(h => <tr key={h.id}><td>{new Date(h.createdAtUtc).toLocaleString("vi-VN")}</td><td>{vnd(h.oldPrice)}</td><td>{vnd(h.newPrice)}</td><td>{h.source === "ScheduledSync" ? "Tự động" : h.source === "CheapShark" ? "Đồng bộ" : h.source === "PricingRule" ? "Quy tắc giá" : "Thủ công"}</td></tr>)}</tbody></table></div>
      {!history.length && <p>Chưa có thay đổi giá.</p>}<div className="row"><button type="button" disabled={historyPage === 1} onClick={() => void run(() => loadHistory(historyPage-1))}>Trước</button><button type="button" disabled={history.length < 20} onClick={() => void run(() => loadHistory(historyPage+1))}>Sau</button></div></>}
    </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </section>;
}
