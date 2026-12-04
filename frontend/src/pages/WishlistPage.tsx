import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addWishlist, getWishlist, getPriceAlerts, readPriceAlert, removeWishlist, type SavedGame, type PriceAlert } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { useLanguage } from '../i18n/LanguageContext';
import { vnd } from '../components/format';

const oldKey = (subject: string) => `dlm_wishlist_v1:account:${subject}`;
function oldIds(subject: string): string[] {
  try { const value: unknown = JSON.parse(localStorage.getItem(oldKey(subject)) || '[]');
    return Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x)))]: [];
  } catch { return []; }
}
export function WishlistPage() {
  const { subject } = useAuth();
  return subject ? <AccountWishlist key={subject} subject={subject}/> : null;
}
function AccountWishlist({ subject }: { subject: string }) {
  const { t } = useLanguage();
  const [items, setItems] = useState<SavedGame[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [legacy, setLegacy] = useState(() => oldIds(subject));
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    const refresh = () => void Promise.all([getWishlist(subject), getPriceAlerts(subject)]).then(([a,b]) => {
      if (live) { setItems(a); setAlerts(b); setLoaded(true); setError(false); }
    }).catch(() => { if (live) setError(true); });
    refresh();
    return () => { live = false; };
  }, [revision, subject]);
  async function action(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError(false);
    try { await work(); setRevision(x => x + 1); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  async function migrate() {
    const failed: string[] = [];
    for (const id of legacy) { try { await addWishlist(subject, id); } catch { failed.push(id); } }
    // Only import entries saved for this exact account; leave failed entries for retry.
    try { localStorage.setItem(oldKey(subject), JSON.stringify(failed)); } catch { /* server PUT is idempotent */ }
    setLegacy(failed);
    if (failed.length) throw new Error("Some entries could not be imported");
  }
  return <div className="container">
    <h1>{t('Game yêu thích', 'Wishlist')}</h1>
    <p className="muted">{t('Danh sách được đồng bộ theo tài khoản. Thông báo giảm giá xuất hiện tại đây.', 'Your wishlist syncs across devices. Price drop alerts appear here.')}</p>
    <button className="btn btn-secondary" disabled={busy} onClick={() => setRevision(x => x + 1)}>{t('Làm mới', 'Refresh')}</button>
    {legacy.length > 0 && <p><button className="btn" disabled={busy} onClick={() => void action(migrate)}>{t('Nhập danh sách đã lưu trên trình duyệt', 'Import saved browser wishlist')} ({legacy.length})</button></p>}
    {error && <p role="alert">{t('Có dữ liệu chưa đồng bộ. Vui lòng thử lại.', 'Some data could not be synced. Please retry.')}</p>}
    {!loaded && !error && <p role="status">{t('Đang tải...', 'Loading...')}</p>}
    {loaded && items.length === 0 && <p>{t('Chưa lưu game nào.', 'No saved games.')}</p>}
    {items.map(item => <div className="card row" key={item.productId} style={{ alignItems: 'center', marginTop: 8 }}>
      {item.product ? <><Link to={`/products/${item.productId}`}>{item.product.name}</Link><strong>{vnd(item.product.price)}</strong></> : <span>{t('Game hiện không mở bán', 'Game currently unavailable')}</span>}
      <button className="btn btn-secondary" disabled={busy} onClick={() => void action(() => removeWishlist(subject, item.productId))}>{t('Bỏ lưu', 'Remove')}</button>
    </div>)}
    <h2>{t('Thông báo giảm giá', 'Price drop alerts')} ({alerts.filter(a => !a.readAtUtc).length} {t('chưa đọc', 'unread')})</h2>
    <p className="muted">{t('Giá tại thời điểm ghi nhận; giá và tồn kho thực tế có thể thay đổi.', 'Recorded prices; current price and availability may change.')}</p>
    {loaded && !alerts.length && <p>{t('Chưa có thông báo.', 'No alerts yet.')}</p>}
    {alerts.map(a => <div className="card row" key={a.id} style={{ alignItems: 'center', marginTop: 8 }}>
      <Link to={`/products/${a.productId}`}>{a.name}</Link><del>{vnd(a.oldPrice)}</del><strong>{vnd(a.newPrice)}</strong>
      <small>{new Date(a.createdAtUtc).toLocaleString()}</small>
      {!a.readAtUtc && <button className="btn btn-secondary" disabled={busy} onClick={() => void action(() => readPriceAlert(subject, a.id))}>{t('Đã đọc', 'Mark read')}</button>}
    </div>)}
  </div>;
}
