import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { Product } from "../api/types";
import { toLocalInput } from "./regionPolicy";

type Row = { id: string; status: string; paidAtUtc: string; preorderDeliveryAtUtc: string; quantity: number; canDelay: boolean };
type Page = { items: Row[]; total: number; page: number; pageSize: number };
type Change = { previousAtUtc: string; deliveryAtUtc: string; changedAtUtc: string; reason: string };
const labels: Record<string,string> = { PAID: "Đã thanh toán", COMPLETED: "Đã giao", REFUNDING: "Đang hoàn tiền", REFUNDED: "Đã hoàn tiền" };
export function PreorderManagement({product,onClose}: {product:Product; onClose:()=>void}) {
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [data,setData]=useState<Page|null>(null);
  const [selected,setSelected]=useState<Row|null>(null);
  const [history,setHistory]=useState<Change[]>([]);
  const [date,setDate]=useState("");
  const [reason,setReason]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true; setData(null); setError("");
    api<Page>(`/preorders/product/${product.id}?page=${page}`,{auth:true,cache:"no-store"})
      .then(r=>{if(active)setData(r);}).catch(()=>{if(active)setError("Không tải được đơn đặt trước.");});
    return ()=>{active=false;};
  },[product.id,page,revision]);
  const selectedId=selected?.id;
  useEffect(()=>{
    let active=true; setHistory([]);
    if(selectedId) api<Change[]>(`/preorders/${selectedId}/delivery-history`,{auth:true,cache:"no-store"})
      .then(r=>{if(active)setHistory(r);}).catch(()=>{if(active)setError("Không tải được lịch sử giao.");});
    return ()=>{active=false;};
  },[selectedId,revision]);
  async function delay() {
    if(!selected || busy || !reason.trim() || !date || Date.parse(date)<=Date.parse(selected.preorderDeliveryAtUtc)) return;
    if(!window.confirm("Xác nhận dời lịch giao đơn hàng? Giá đã thanh toán không đổi."))return;
    setBusy(true); setError("");
    try {
      await api(`/preorders/${selected.id}/delay`,{auth:true,method:"POST",body:JSON.stringify({deliveryAtUtc:new Date(date).toISOString(),reason:reason.trim()})});
      setSelected({...selected,preorderDeliveryAtUtc:new Date(date).toISOString()}); setReason(""); setRevision(r=>r+1);
    } catch(e){setError(e instanceof Error ? e.message : "Không thể dời lịch giao.");}finally{setBusy(false);}
  }
  return <section className="card admin-table-container">
    <div className="row"><h2>Đơn đặt trước — {product.name}</h2><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button></div>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Đang tải...</p>}
    {data && <><div className="staff-table-scroll"><table className="admin-table"><thead><tr><th>Đơn hàng</th><th>Thanh toán lúc</th><th>Số key</th><th>Lịch giao</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
      {data.items.map(r=><tr key={r.id}><td>{r.id.slice(0,8).toUpperCase()}</td><td>{new Date(r.paidAtUtc).toLocaleString("vi-VN")}</td><td>{r.quantity}</td><td>{new Date(r.preorderDeliveryAtUtc).toLocaleString("vi-VN")}</td><td>{labels[r.status]??r.status}</td><td><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{setSelected(r);setDate(toLocalInput(r.preorderDeliveryAtUtc));setReason("");}}>Lịch giao</button></td></tr>)}
      {!data.items.length && <tr><td colSpan={6}>Chưa có đơn đặt trước đã thanh toán.</td></tr>}
    </tbody></table></div><div className="row"><button type="button" className="btn btn-secondary" disabled={page===1||busy} onClick={()=>{setSelected(null);setPage(p=>p-1);}}>Trước</button><span>Trang {page}</span><button type="button" className="btn btn-secondary" disabled={page*data.pageSize>=data.total||busy} onClick={()=>{setSelected(null);setPage(p=>p+1);}}>Sau</button></div></>}
    {selected && <div style={{marginTop:16}}><h3>Lịch giao — {selected.id.slice(0,8).toUpperCase()}</h3>
      {selected.canDelay && <><label>Thời điểm giao mới<input type="datetime-local" value={date} onChange={e=>setDate(e.target.value)} disabled={busy}/></label><label>Lý do thay đổi<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><button type="button" className="btn" disabled={busy||!date||!reason.trim()||Date.parse(date)<=Date.parse(selected.preorderDeliveryAtUtc)} onClick={()=>void delay()}>Dời lịch giao</button></>}
      <h3>Lịch sử</h3>{history.length===0?<p>Chưa ghi nhận thay đổi lịch giao.</p>:history.map(h=><p key={h.changedAtUtc}>{new Date(h.previousAtUtc).toLocaleString("vi-VN")} → {new Date(h.deliveryAtUtc).toLocaleString("vi-VN")} · {h.reason}</p>)}
      <button type="button" className="btn btn-secondary" onClick={()=>setSelected(null)} disabled={busy}>Đóng lịch sử</button>
    </div>}
  </section>;
}
