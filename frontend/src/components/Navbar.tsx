import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { listProducts } from "../api/products";
import type { Product } from "../api/types";
import { getMyWallet } from "../api/wallet";
import { useAuth } from "../auth/AuthProvider";
import { useCart } from "../cart/CartContext";
import { useLanguage } from "../i18n/LanguageContext";
import { vnd } from "./format";

function HomeIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

function ControllerIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="5" />
      <path d="M6 12h4" />
      <path d="M8 10v4" />
      <circle cx="15.5" cy="11" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="13" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Navbar() {
  const { ready, authenticated, username, isCustomer, isCatalogManager, isLicenseCoordinator, isTransactionAuditor, isPromotionManager, isStaff, isAdmin, login, logout } = useAuth();
  const { totalCount } = useCart();
  const { t } = useLanguage();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!ready || !authenticated || !isCustomer) { setWalletBalance(null); return; }
    let active = true;
    getMyWallet().then(w => { if (active) setWalletBalance(w.balance); }).catch(() => {});
    return () => { active = false; };
  }, [ready, authenticated, isCustomer, location.key]);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [modal, setModal] = useState<"faq" | "guide" | null>(null);
  const account = useRef<HTMLDetailsElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const [search, setSearch] = useState(params.get("q") ?? "");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);

  useEffect(() => {
    setSearch(params.get("q") ?? "");
  }, [params]);

  useEffect(() => {
    if (account.current) account.current.open = false;
    setSearchOpen(false);
    setMobileOpen(false);
    const help = new URLSearchParams(location.search).get("help");
    if (help === "faq" || help === "guide") setModal(help);
  }, [location.key, authenticated, location.search]);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (account.current && !account.current.contains(target)) {
        account.current.open = false;
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal();
    else if (!modal && dialog.current?.open) dialog.current.close();
  }, [modal]);

  // Live search mini-window below search input
  useEffect(() => {
    const term = search.trim();
    if (!term || !searchOpen) {
      setSearchLoading(false);
      if (!term) {
        setSearchResults([]);
        setSearchTotal(0);
      }
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      listProducts({ search: term, page: 1, signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          setSearchResults(res.items.filter((p) => p.isActive).slice(0, 6));
          setSearchTotal(res.total);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchResults([]);
            setSearchTotal(0);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchLoading(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, searchOpen]);

  const staffView = authenticated && (isStaff || isAdmin);
  const staffLinks: [string, string][] = [
    ...(isCatalogManager ? [["/admin", t("Quản lý sản phẩm", "Catalog")] as [string, string]] : []),
    ...(isLicenseCoordinator
      ? [
          ["/licenses", t("Kho license", "Inventory")] as [string, string],
          ["/licenses/import", t("Nhập kho", "Import")] as [string, string],
          ["/licenses/suppliers", t("Nhà cung cấp", "Suppliers")] as [string, string],
          ["/licenses/history", t("Lịch sử kho & nhập hàng", "Inventory & import history")] as [string, string],
        ]
      : []),
    ...(isTransactionAuditor ? [["/transactions", t("Giao dịch", "Transactions")] as [string, string]] : []),
    ...(isPromotionManager ? [["/promotions", t("Khuyến mãi", "Promotions")] as [string, string]] : []),
    ...((isCatalogManager || isLicenseCoordinator || isTransactionAuditor) ? [["/support", t("Hỗ trợ", "Support")] as [string, string]] : []),
  ];

  const tab = location.pathname === "/" ? params.get("category") ?? "" : null;
  const activeSystem = location.pathname === "/" ? params.get("system") ?? "" : "";

  const storeTabs = [
    { value: "", label: t("Trang chủ", "Home"), icon: <HomeIcon /> },
    { value: "Game", label: t("Game", "Games"), icon: <ControllerIcon /> },

  ];
  const systemLinks = ["PC", "PlayStation", "Xbox", "Nintendo"];

  function submitSearch() {
    const q = new URLSearchParams();
    if (tab) q.set("category", tab);
    if (search.trim()) q.set("q", search.trim());
    setSearchOpen(false);
    navigate(`/?${q}`);
  }

  return (
    <>
      <nav className={staffView ? "navbar staff-navbar" : "navbar storefront-navbar"}>
        <div className="nav-inner">
          <button type="button" className="mobile-menu-toggle" aria-expanded={mobileOpen} aria-controls="mobile-navigation" aria-label={t("Menu điều hướng", "Navigation menu")} onClick={() => setMobileOpen(v => !v)}>{mobileOpen ? "×" : "☰"}</button>
          <Link to="/" className="brand">
            <span className="brand-mark">D</span><span className="brand-full">Digital License Marketplace</span><span className="brand-short">DLM</span>
          </Link>

          {staffView ? (
            <div className="nav-tabs" aria-label={t("Quản lý", "Management")}>
              {staffLinks.map(([path, label]) => (
                <Link
                  key={path}
                  to={path}
                  className={location.pathname === path ? "active" : ""}
                  aria-current={location.pathname === path ? "page" : undefined}
                >
                  {label}
                </Link>
              ))}
            </div>
          ) : (
            <div className="nav-tabs" aria-label={t("Danh mục", "Categories")}>
              {storeTabs.map((item) => (
                <Link
                  key={item.value}
                  className={`nav-tab-link${tab === item.value && !activeSystem ? " active" : ""}`}
                  aria-current={tab === item.value && !activeSystem ? "page" : undefined}
                  to={item.value ? `/?category=${item.value}` : "/"}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
              {systemLinks.map((sys) => (
                <Link
                  key={sys}
                  className={`nav-tab-link${activeSystem === sys ? " active" : ""}`}
                  aria-current={activeSystem === sys ? "page" : undefined}
                  to={`/?system=${encodeURIComponent(sys)}`}
                >
                  <span>{sys}</span>
                </Link>
              ))}
              <Link to="/policies" className={location.pathname === "/policies" ? "active" : ""}>{t("Điều khoản & Dịch vụ", "Terms & Services")}</Link>
            </div>
          )}

          <div className="nav-actions">
            {ready && !staffView && (
              <>
                <div className="nav-search-wrap" ref={searchWrapRef}>
                  <form
                    className="nav-search"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitSearch();
                    }}
                  >
                    <input
                      aria-label={t("Tìm sản phẩm", "Search products")}
                      aria-expanded={searchOpen && search.trim().length > 0}
                      placeholder={t("⌕ Tìm game...", "⌕ Search games...")}
                      value={search}
                      onFocus={() => {
                        if (search.trim()) setSearchOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setSearchOpen(false);
                      }}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setSearchOpen(Boolean(e.target.value.trim()));
                      }}
                    />
                  </form>

                  {searchOpen && search.trim().length > 0 && (
                    <div
                      className="nav-search-popover"
                      role="listbox"
                      aria-label={t("Kết quả tìm kiếm nhanh", "Quick search results")}
                    >
                      {searchLoading ? (
                        <div className="nav-search-empty muted">
                          {t("Đang tìm game...", "Searching games...")}
                        </div>
                      ) : searchResults.length === 0 ? (
                        <div className="nav-search-empty muted">
                          {t(
                            `Không tìm thấy game cho "${search.trim()}"`,
                            `No games found for "${search.trim()}"`,
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="nav-search-list">
                            {searchResults.map((p) => {
                              const thumb = p.steam?.headerImage || p.steam?.posterImage;
                              return (
                                <Link
                                  key={p.id}
                                  to={`/products/${p.id}`}
                                  className="nav-search-item"
                                  role="option"
                                  onClick={() => setSearchOpen(false)}
                                >
                                  {thumb ? (
                                    <img
                                      src={thumb}
                                      alt=""
                                      className="nav-search-thumb"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <span className="nav-search-thumb fallback">
                                      {p.name.slice(0, 2).toUpperCase()}
                                    </span>
                                  )}
                                  <span className="nav-search-info">
                                    <strong>{p.name}</strong>
                                    <small className="muted">
                                      {p.steam?.genres?.slice(0, 2).join(" · ") || p.category}
                                    </small>
                                  </span>
                                  <span className="nav-search-price">{vnd(p.price)}</span>
                                </Link>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            className="nav-search-all"
                            onClick={submitSearch}
                          >
                            {t(
                              `Xem tất cả ${searchTotal} kết quả cho "${search.trim()}" →`,
                              `View all ${searchTotal} results for "${search.trim()}" →`,
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <button className="pill faq desktop-help" onClick={() => setModal("faq")}>
                  FAQ
                </button>
                <button className="pill guide desktop-help" onClick={() => setModal("guide")}>
                  {t("Hướng dẫn mua key", "Buying Guide")}
                </button>
                {authenticated && isCustomer && (
                  <Link to="/support" className="pill desktop-help">
                    {t("Hỗ trợ", "Support")}
                  </Link>
                )}
                <Link to="/cart" className="pill cart-nav-link">
                  {t("Giỏ hàng", "Cart")}
                  {totalCount > 0 ? ` (${totalCount})` : ""}
                </Link>
              </>
            )}

            <div className="nav-account-slot">
              {!ready ? (
                <span className="muted nav-loading" role="status">
                  {t("Đang tải…", "Loading…")}
                </span>
              ) : authenticated ? (
                <details
                  className="nav-account"
                  ref={account}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && account.current?.open) {
                      account.current.open = false;
                      account.current.querySelector("summary")?.focus();
                    }
                  }}
                >
                  <summary className="pill">
                    <span className="account-name">
                      {username || t("Tài khoản", "Account")}
                    </span>
                    <span aria-hidden="true">▾</span>
                  </summary>
                  <div className="account-links">
                    {isCustomer && (
                      <>
                        <Link to="/account">
                          {t("Ví & Cài đặt", "Wallet & Settings")}
                          {walletBalance !== null ? ` (${vnd(walletBalance)})` : ""}
                        </Link>
                        <Link to="/wishlist">{t("Game yêu thích", "Wishlist")}</Link>
                        <Link to="/orders">{t("Lịch sử mua hàng", "Purchase history")}</Link>
                        <Link to="/support">{t("Hỗ trợ & Hoàn tiền", "Support & Refunds")}</Link>
                      </>
                    )}
                    {!isCustomer && (
                      <Link to="/account">{t("Cài đặt tài khoản", "Account Settings")}</Link>
                    )}
                    <button type="button" onClick={logout}>
                      {t("Đăng xuất", "Sign out")}
                    </button>
                  </div>
                </details>
              ) : (
                <button className="pill" onClick={login}>
                  {t("Đăng nhập", "Sign in")}
                </button>
              )}
            </div>
          </div>
        </div>
        {mobileOpen && <div id="mobile-navigation" className="mobile-navigation">
          {staffView ? staffLinks.map(([path,label]) => <Link key={path} to={path}>{label}</Link>) : <>
            <Link to="/">{t("Trang chủ", "Home")}</Link>
            <Link to="/?category=Game">Game</Link>
            <Link to="/policies">{t("Điều khoản & Dịch vụ", "Terms & Services")}</Link>
            <button onClick={() => { setMobileOpen(false); setModal("faq"); }}>{t("Câu hỏi thường gặp", "FAQ")}</button>
            <button onClick={() => { setMobileOpen(false); setModal("guide"); }}>{t("Hướng dẫn mua key", "Buying guide")}</button>
            {authenticated && isCustomer && <Link to="/support">{t("Hỗ trợ", "Support")}</Link>}
          </>}
        </div>}
      </nav>

      <dialog
        ref={dialog}
        className="help-dialog"
        onClose={() => setModal(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setModal(null);
        }}
      >
        <div className="dialog-content">
          <button
            className="dialog-close"
            aria-label={t("Đóng", "Close")}
            onClick={() => setModal(null)}
          >
            ×
          </button>
          <h2>
            {modal === "faq"
              ? t("Câu hỏi thường gặp", "Frequently Asked Questions")
              : t("Hướng dẫn mua game key", "How to Buy Game Keys")}
          </h2>
          {modal === "faq" ? (
            <>
              {[
                [
                  t("Key là gì?", "What is a license key?"),
                  t(
                    "Đây là mã kích hoạt số dùng để đổi game hoặc phần mềm trên nền tảng tương ứng như Steam. Mỗi key thường chỉ sử dụng một lần và cần được giữ bí mật sau khi bàn giao.",
                    "A license key is a digital activation code used to redeem a game or software on its target platform such as Steam. Each key is typically single-use and should be kept confidential after delivery.",
                  ),
                ],
                [
                  t("Key có giới hạn khu vực không?", "Are keys region restricted?"),
                  t("Tùy sản phẩm và nhà phát hành. Kiểm tra nền tảng và khu vực kích hoạt trước khi mua.", "It depends on the product and publisher. Check the platform and activation region before buying."),
                ],
                [
                  t("Tôi xem đơn hàng và license ở đâu?", "Where can I find my orders and licenses?"),
                  t(
                    "Mở menu tài khoản để vào Lịch sử mua hàng, Ví & Cài đặt hoặc Hỗ trợ. Các trạng thái như chờ thanh toán, hoàn tất, đã hoàn tiền đều được cập nhật tại đây.",
                    "Open the account menu to access Orders, My Licenses, Wallet & Settings, or Support. States such as pending payment, completed, and refunded are tracked there.",
                  ),
                ],
                [
                  t("Khi nào tôi được hoàn tiền?", "When am I eligible for a refund?"),
                  t(
                    "Đơn hàng chưa hiển thị key có thể đủ điều kiện hoàn tiền. Với key lỗi, bạn gửi ticket hỗ trợ để được kiểm tra, thay key hoặc hoàn tiền tùy theo kết quả xác minh.",
                    "Orders with unrevealed keys may be eligible for a refund. For defective keys, submit a support ticket for verification, replacement, or refund depending on the outcome.",
                  ),
                ],
                [
                  t("Tại sao đơn hàng vẫn đang xử lý?", "Why is my order still processing?"),
                  t("Hệ thống cần xác nhận thanh toán và cấp phát license. Theo dõi mục Đơn hàng và tránh thanh toán lại khi giao dịch chưa được xác nhận.", "Payment confirmation and license allocation take time. Check Orders and avoid paying again while confirmation is pending."),
                ],
                [
                  t("Nếu key không hoạt động thì làm gì?", "What should I do if a key does not work?"),
                  t(
                    "Hãy giữ nguyên bằng chứng giao dịch và mở ticket ở mục Hỗ trợ. Đính kèm mô tả lỗi, ảnh chụp màn hình hoặc thông báo từ nền tảng kích hoạt để đội hỗ trợ xử lý nhanh hơn.",
                    "Keep your transaction evidence and open a ticket in Support. Include the error description, screenshots, or platform error messages so the support team can handle it faster.",
                  ),
                ],
              ].map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </>
          ) : (
            <>
              <ol className="buying-steps">
                {[
                  [t("Chọn sản phẩm", "Choose a product"), t("Kiểm tra nền tảng, khu vực kích hoạt và yêu cầu hệ thống.", "Review the platform, activation region and system requirements.")],
                  [t("Đăng nhập & đặt hàng", "Sign in & order"), t("Chọn số lượng, thêm vào giỏ hàng và kiểm tra lại đơn.", "Choose quantity, add to cart and review your order.")],
                  [t("Thanh toán", "Pay"), t("Kiểm tra tổng tiền và chọn phương thức thanh toán đang khả dụng.", "Review the total and select an available payment method.")],
                  [t("Nhận license", "Receive your license"), t("Vào Lịch sử mua hàng. Khi đơn hoàn tất, chọn tab License của tôi để xem mã.", "Track Orders. Once completed, open My Licenses to access your code.")],
                  [t("Kích hoạt sản phẩm", "Activate your product"), t("Hiển thị mã khi sẵn sàng và kích hoạt trên đúng nền tảng. Nếu lỗi, tạo ticket hỗ trợ.", "Reveal the code when ready and redeem it on the correct platform. Open a support ticket if needed.")],
                ].map(([title, description]) => <li key={title}><div><strong>{title}</strong><p>{description}</p></div></li>)}
              </ol>
              <aside className="buying-warning"><strong>⚠ {t("Lưu ý trước khi hiển thị key", "Before revealing a key")}</strong><p>{t("Sau khi hiển thị mã, đơn hàng không còn đủ điều kiện hoàn tiền thông thường. Nếu key lỗi, hãy liên hệ hỗ trợ để được xác minh.", "After revealing a code, ordinary refunds are no longer available. Contact support for verification if the key is defective.")}</p></aside>
            </>
          )}
          <button className="btn dialog-ok" onClick={() => setModal(null)}>
            {t("Đã hiểu", "Got it")}
          </button>
        </div>
      </dialog>
    </>
  );
}
