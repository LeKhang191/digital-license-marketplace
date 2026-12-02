import { useEffect, useState } from "react";
import { api } from "../api/client";
import { vnd } from "../components/format";

type Movement = { id: number; kind: string; unitCostVnd: number | null; createdAtUtc: string };
type MovementPage = { startedAtUtc: string; items: Movement[]; nextBefore: number | null };
const labels: Record<string, string> = { IMPORT: "Nhập kho", ASSIGN: "Cấp phát", RETURN: "Hoàn về kho", RESERVE: "Giữ cho đặt trước", RELEASE: "Giải phóng giữ kho", DISABLE: "Vô hiệu hóa" };
export function InventoryMovements({ productId }: { productId: string }) {
  const [cursors, setCursors] = useState<(number | null)[]>([null]);
  const before = cursors[cursors.length - 1];
  const [data, setData] = useState<MovementPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(null); setError("");
    api<MovementPage>(`/licenses/movements/${productId}${before == null ? "" : `?before=${before}`}`, { auth: true, cache: "no-store" })
      .then(v => { if (active) setData(v); }).catch(() => { if (active) setError("Không tải được lịch sử kho."); });
    return () => { active = false; };
  }, [productId, before]);
  return <section className="card admin-table-container">
    <h2>Lịch sử nhập xuất</h2>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Đang tải...</p>}
    {data && <>
      <p className="muted">Dữ liệu từ {new Date(data.startedAtUtc).toLocaleDateString("vi-VN")}</p>
      <table className="admin-table"><thead><tr><th>Thời gian</th><th>Hoạt động</th><th>Giá vốn</th></tr></thead><tbody>
        {data.items.map(r => <tr key={r.id}><td>{new Date(r.createdAtUtc).toLocaleString("vi-VN")}</td><td>{labels[r.kind] ?? r.kind}</td><td>{r.unitCostVnd == null ? "—" : vnd(r.unitCostVnd)}</td></tr>)}
        {!data.items.length && <tr><td colSpan={3}>Chưa có hoạt động.</td></tr>}
      </tbody></table>
      <div className="row"><button className="btn btn-secondary" disabled={cursors.length === 1} onClick={() => setCursors(old => old.slice(0,-1))}>Trước</button><span>Trang {cursors.length}</span><button className="btn btn-secondary" disabled={data.nextBefore == null} onClick={() => setCursors(old => [...old, data.nextBefore])}>Sau</button></div>
    </>}
  </section>;
}
