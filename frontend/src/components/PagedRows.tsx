import { useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";

export function PagedRows<T>({ rows, render }: { rows: T[]; render: (rows: T[]) => React.ReactNode }) {
  const [requested, setPage] = useState(1);
  const { t } = useLanguage();
  const pages = Math.max(1, Math.ceil(rows.length / 10));
  const page = Math.min(requested, pages);
  return <>{render(rows.slice((page - 1) * 10, page * 10))}<nav className="staff-pagination" aria-label={t("Phân trang", "Pagination")}>
    <span>{rows.length ? (page - 1) * 10 + 1 : 0}–{Math.min(page * 10, rows.length)} / {rows.length}</span>
    <button type="button" className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("Trước", "Previous")}</button>
    <span>{page}/{pages}</span>
    <button type="button" className="btn btn-secondary" disabled={page === pages} onClick={() => setPage(page + 1)}>{t("Sau", "Next")}</button>
  </nav></>;
}
