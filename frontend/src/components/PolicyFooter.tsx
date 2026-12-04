import { useAuth } from "../auth/AuthProvider";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { Link } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";
import { policyTitles } from "../pages/policyTitles";
import "../pages/policies.css";

export function PolicyFooter() {
  const { lang, t } = useLanguage();
  const { authenticated, isStaff, isAdmin, isCustomer } = useAuth();
  const index = lang === "en" ? 1 : 0;
  const staff = authenticated && (isStaff || isAdmin);
  return <footer className="no-print dlm-policy-footer">
    <div className="footer-inner">
      {<>
        <div className="footer-brand"><strong>Digital License Marketplace</strong><p>{t("Nền tảng mua bán và phân phối bản quyền kỹ thuật số.", "Digital license marketplace and distribution platform.")}</p></div>
        <div className="policy-footer-grid">
          <section className="policy-footer-section"><h3>{t("Điều khoản & Dịch vụ", "Terms & Services")}</h3><div className="policy-footer-links">{Object.entries(policyTitles).map(([id, title]) => <Link key={id} to={`/policies#${id}`}>{title[index]}</Link>)}</div></section>
          <section className="policy-footer-section"><h3>{t("Hỗ trợ khách hàng", "Customer support")}</h3><div className="policy-footer-links">
            {!staff && <><Link to="/?help=faq">{t("Câu hỏi thường gặp", "FAQ")}</Link><Link to="/?help=guide">{t("Hướng dẫn mua key", "Buying guide")}</Link></>}
            {staff && isStaff && <Link to="/support">{t("Hộp thư hỗ trợ", "Support inbox")}</Link>}{isCustomer && <><Link to="/support">{t("Trung tâm hỗ trợ", "Support center")}</Link><Link to="/orders">{t("Tra cứu đơn hàng", "Track orders")}</Link></>}
          </div></section>
        </div>
      </>}
      <div className="footer-bottom"><small>© 2026 Digital License Marketplace</small>{staff && <Link to="/policies">{t("Điều khoản & Dịch vụ", "Terms & Services")}</Link>}<LanguageSwitcher /></div>
    </div>
  </footer>;
}
