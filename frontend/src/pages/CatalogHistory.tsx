import { useEffect, useState } from "react";
import { getCatalogHistory, type CatalogHistoryEntry } from "../api/products";

const labels: Record<string,string> = {Name:"Tên game",Slug:"Đường dẫn",Description:"Mô tả",Category:"Danh mục",Platform:"Cửa hàng / launcher",Region:"Khu vực",Edition:"Phiên bản",FamilyCode:"Nhóm sản phẩm",StoreUrl:"Link game",WarrantyDays:"Bảo hành",LicensePolicy:"Chính sách bản quyền",GameDetails:"Thông tin game",BaseGameId:"Game gốc",IsActive:"Trạng thái"};
function changedFields(row: CatalogHistoryEntry) {
  const before = JSON.parse(row.beforeJson || "{}") as Record<string,unknown>;
  const after = JSON.parse(row.afterJson || "{}") as Record<string,unknown>;
  return Object.keys(labels).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map(k=>labels[k]);
}
export function CatalogHistory({id,name,onClose}: {id:string;name:string;onClose:()=>void}) {
  const [page,setPage]=useState(1);
  const [rows,setRows]=useState<CatalogHistoryEntry[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true); setError(""); setRows([]);
    getCatalogHistory(id,page).then(r=>{if(!cancelled)setRows(r);}).catch(()=>{if(!cancelled)setError("Không thể tải lịch sử.");}).finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[id,page]);
  return <section className="card"><div className="row"><h2>Lịch sử — {name}</h2><button type="button" className="btn btn-secondary" onClick={onClose}>Đóng</button></div>
    {loading?<p>Đang tải...</p>:error?<p role="alert">{error}</p>:rows.length===0?<p>Chưa có thay đổi được ghi nhận từ khi cập nhật hệ thống.</p>:<table className="admin-table"><thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Nội dung thay đổi</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{new Date(row.createdAtUtc).toLocaleString('vi-VN')}</td><td>{row.actorName || 'Hệ thống / chưa rõ'}</td><td>{row.action==='INSERT'?'Tạo mới':row.action==='DELETE'?'Xóa':'Cập nhật'}</td><td>{changedFields(row).join(', ')}</td></tr>)}</tbody></table>}
    <div className="row"><button type="button" className="btn btn-secondary" disabled={loading||page===1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page}</span><button type="button" className="btn btn-secondary" disabled={loading||rows.length<20} onClick={()=>setPage(p=>p+1)}>Sau</button></div>
  </section>;
}
