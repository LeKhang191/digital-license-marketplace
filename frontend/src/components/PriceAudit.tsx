import { useEffect, useState } from "react";
import { api } from "../api/client";
import { vnd } from "./format";
type Entry = {id:string; productId:string; productName:string; oldPrice:number; newPrice:number; source:string; actor:string|null; actorName:string|null; createdAtUtc:string};
export function PriceAudit() {
  const [page,setPage] = useState(1);
  const [items,setItems] = useState<Entry[]|null>(null);
  const [error,setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(); setError(""); setItems(null);
    api<Entry[]>(`/catalog/products/price-history?page=${page}`, {auth:true,signal:controller.signal})
      .then(data => {if (!controller.signal.aborted) setItems(data);})
      .catch(e => {if (!controller.signal.aborted) setError(e.message);});
    return () => controller.abort();
  },[page]);
  return <section className="card" style={{marginTop:24}}><h2>Lịch sử giá bán</h2>
    {error && <p role="alert">{error}</p>}
    {items && <><div className="admin-table-container"><table className="admin-table"><thead><tr><th>Sản phẩm</th><th>Giá cũ</th><th>Giá mới</th><th>Nguồn</th><th>Người thực hiện</th><th>Thời gian</th></tr></thead><tbody>{items.map(h => <tr key={h.id}><td title={h.productId}>{h.productName}</td><td>{vnd(h.oldPrice)}</td><td>{vnd(h.newPrice)}</td><td>{h.source === "ScheduledSync" ? "Tự động" : h.source === "CheapShark" ? "Đồng bộ" : h.source === "PricingRule" ? "Quy tắc giá" : "Thủ công"}</td><td>{h.actorName || h.actor || "—"}</td><td>{new Date(h.createdAtUtc).toLocaleString("vi-VN")}</td></tr>)}</tbody></table></div>{!items.length && <p>Chưa có thay đổi giá.</p>}<div className="row"><button className="btn btn-secondary" disabled={page<=1} onClick={()=>setPage(n=>n-1)}>Trước</button><button className="btn btn-secondary" disabled={items.length<20} onClick={()=>setPage(n=>n+1)}>Sau</button></div></>}
  </section>;
}
