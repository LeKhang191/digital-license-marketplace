import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addWishlist, getWishlist, removeWishlist } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';
import { useLanguage } from '../i18n/LanguageContext';

export function WishlistButton({ productId }: { productId: string }) {
  const { ready, authenticated, isCustomer, subject, login } = useAuth();
  const { t } = useLanguage();
  if (!ready) return null;
  if (!authenticated) return <button className="btn btn-secondary" type="button" onClick={login}>{t('Đăng nhập để lưu yêu thích', 'Sign in to save games')}</button>;
  if (!isCustomer || !subject) return null;
  return <AccountButton key={`${subject}:${productId}`} productId={productId} subject={subject} />;
}
function AccountButton({ productId, subject }: { productId: string; subject: string }) {
  const { t } = useLanguage();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    setSaved(null); setError(false);
    void getWishlist(subject).then(rows => { if (live) setSaved(rows.some(r => r.productId === productId)); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [productId, subject, reload]);
  async function toggle() {
    if (busy || saved === null) return;
    setBusy(true); setError(false);
    try {
      await (saved ? removeWishlist(subject, productId) : addWishlist(subject, productId));
      setSaved(!saved);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div className="row" style={{ marginBottom: 12, alignItems: 'center' }}>
    <button type="button" className="btn btn-secondary" disabled={busy || saved === null} aria-pressed={saved === true} onClick={() => void toggle()}>
      {saved ? t('★ Đã lưu yêu thích', '★ Saved to wishlist') : t('☆ Lưu yêu thích', '☆ Save to wishlist')}
    </button>
    <Link to="/wishlist">{t('Game yêu thích', 'Wishlist')}</Link>
    {error && <span role="alert">{t('Không thể đồng bộ.', 'Unable to sync.')} <button className="btn btn-secondary" onClick={() => setReload(x => x + 1)}>{t('Thử lại', 'Retry')}</button></span>}
  </div>;
}
