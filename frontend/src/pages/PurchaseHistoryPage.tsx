import { useState } from "react";
import { RefreshButton } from "../components/RefreshButton";
import { Link, useSearchParams } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";
import { OrdersPage } from "./OrdersPage";
import { MyLicensesPage } from "./MyLicensesPage";

export function PurchaseHistoryPage({ licenses = false }: { licenses?: boolean }) {
  const { t } = useLanguage();
  const [version, setVersion] = useState(0);
  const [params] = useSearchParams();
  const showLicenses = licenses || params.get("tab") === "licenses";
  return <main className="container purchase-history">
    <h1>{t("Lịch sử mua hàng", "Purchase history")}</h1>
    <nav className="purchase-tabs" aria-label={t("Lịch sử mua hàng", "Purchase history")}>
      <Link to="/orders" aria-current={!showLicenses ? "page" : undefined}>{t("Đơn hàng", "Orders")}</Link>
      <Link to="/orders?tab=licenses" aria-current={showLicenses ? "page" : undefined}>{t("License của tôi", "My licenses")}</Link>
      {showLicenses && <RefreshButton className="purchase-refresh" onClick={() => setVersion(v => v + 1)} />}
    </nav>
    {showLicenses ? <MyLicensesPage key={version} /> : <OrdersPage />}
  </main>;
}
