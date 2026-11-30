import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listMyLicenses } from "../api/licenses";
import { listOrders } from "../api/orders";
import { listProducts } from "../api/products";
import {
  addSupportMessage,
  approveSupportRefund,
  createSupportTicket,
  escalateSupportTicket,
  getExternalSupportLink,
  getLicenseReplacement,
  getSupportRefundStatus,
  getSupportTicket,
  listSupportCategories,
  listSupportTickets,
  rejectSupportTicket,
  replaceDefectiveLicense,
  syncExternalSupportLink,
  updateSupportStatus,
  type ExternalSupportLink,
  type LicenseReplacementResult,
  type SupportCategory,
  type SupportRefundStatus,
  type SupportTicketDetail,
  type SupportTicketSummary,
} from "../api/support";
import type { CustomerLicense, Order, Product } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { RefreshButton } from "../components/RefreshButton";
import { vnd } from "../components/format";
import { SUPPORT_GROUPS, groupForCategory, isOtherTopic, type SupportGroupId } from "./supportTopics";
import { useLanguage } from "../i18n/LanguageContext";

const STATUS_META: Record<
  SupportTicketSummary["status"],
  { label: string; color: string }
> = {
  OPEN: { label: "Chờ tiếp nhận", color: "var(--color-warning)" },
  IN_PROGRESS: { label: "Đang xử lý", color: "var(--color-info)" },
  RESOLVED: { label: "Đã giải quyết", color: "var(--color-success)" },
  CLOSED: { label: "Đã đóng", color: "var(--color-muted)" },
};

const ROLE_LABEL: Record<string, string> = {
  customer: "Khách hàng",
  license_coordinator: "Điều phối kho License",
  transaction_auditor: "Kiểm toán giao dịch",
  catalog_manager: "Quản lý danh mục",
};

const REFUND_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Đã ghi nhận — Đang kiểm tra điều kiện",
  PREPARED: "Đã khóa license — Đang hoàn tiền về Ví DLM",
  CREDITED: "Đã cộng Ví DLM — Đang hoàn tất thu hồi key",
  COMPLETED: "Hoàn tiền thành công về Ví DLM",
  REJECTED: "Tự động từ chối (không đạt điều kiện)",
};

const REJECTION_CODE_VI: Record<string, string> = {
  LICENSE_ALREADY_REVEALED:
    "Key trong đơn đã được mở xem nên không đủ điều kiện hoàn tiền đơn chưa mở key.",
  REFUND_WINDOW_EXPIRED:
    "Đơn hàng đã quá thời hạn hoàn tiền (7 ngày kể từ lúc thanh toán).",
  ORDER_ALREADY_COMPENSATED:
    "Đơn hàng đã được đổi key mới trước đó nên không thể hoàn tiền lại.",
  DEFECT_REFUND_NOT_ELIGIBLE:
    "Hoàn tiền toàn bộ key lỗi chỉ áp dụng cho đơn 1 key đã mở xem. Với đơn nhiều key, vui lòng dùng chức năng Đổi key mới.",
  ORDER_NOT_REFUNDABLE: "Trạng thái đơn hàng hiện tại không đủ điều kiện hoàn tiền.",
  REFUND_ALREADY_REQUESTED: "Đơn hàng này đã có yêu cầu hoàn tiền đang xử lý.",
};

export function SupportPage() {
  const {
    ready,
    authenticated,
    subject: userId,
    isCustomer,
    isLicenseCoordinator,
    isTransactionAuditor,
    isCatalogManager,
    isStaff,
    login,
  } = useAuth();
  const { t, lang } = useLanguage();
  const [copiedReference, setCopiedReference] = useState("");
  async function copyReference(value: string) {
    try { await navigator.clipboard.writeText(value); setCopiedReference(value); }
    catch { setCopiedReference(""); }
  }
  const [params] = useSearchParams();

  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [categoryError, setCategoryError] = useState("");
  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [totalTickets, setTotalTickets] = useState(0);
  const [ticketPage, setTicketPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState("");

  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<SupportTicketDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");

  // Customer create form state
  const [viewTab, setViewTab] = useState<"create" | "tickets">("create");
  const [orders, setOrders] = useState<Order[]>([]);
  const [licenses, setLicenses] = useState<CustomerLicense[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [category, setCategory] = useState(
    () => (params.get("category") || "").toUpperCase(),
  );
  const [topicGroup, setTopicGroup] = useState<SupportGroupId | "">(() => groupForCategory(category));
  const [orderId, setOrderId] = useState(() => params.get("orderId") || "");
  const [licenseId, setLicenseId] = useState(() => params.get("licenseId") || "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  // Thread & Staff workflow state
  const [replyText, setReplyText] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [refundStatus, setRefundStatus] = useState<SupportRefundStatus | null>(null);
  const [replacement, setReplacement] = useState<LicenseReplacementResult | null>(null);
  const [externalLink, setExternalLink] = useState<ExternalSupportLink | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const refundPollRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let active = true;
    setCategoryLoading(true);
    setCategoryError("");
    listSupportCategories()
      .then(cats => { if (active) setCategories(cats); })
      .catch(() => { if (active) { setCategories([]); setCategoryError("Không tải được danh mục hỗ trợ. Bấm Làm mới để thử lại."); } })
      .finally(() => { if (active) setCategoryLoading(false); });
    return () => { active = false; };
  }, [refreshTick]);

  useEffect(() => {
    if (!ready || !authenticated || !isCustomer) return;
    let active = true;
    Promise.all([
      listOrders().catch(() => [] as Order[]),
      listMyLicenses().catch(() => [] as CustomerLicense[]),
      listProducts({ page: 1 }).then((p) => p.items).catch(() => [] as Product[]),
    ]).then(([o, l, p]) => {
      if (!active) return;
      setOrders(o);
      setLicenses(l);
      setProducts(p);
    });
    return () => {
      active = false;
    };
  }, [ready, authenticated, isCustomer, refreshTick]);

  useEffect(() => {
    if (!ready || !authenticated) return;
    let active = true;
    setLoadingList(true);
    setListError("");
    listSupportTickets({
      status: statusFilter || undefined,
      page: ticketPage,
      pageSize: 10,
    })
      .then((res) => {
        if (!active) return;
        setTickets(res.items);
        setTotalTickets(res.total);
        if (ticketPage > Math.max(1, Math.ceil(res.total / 10))) {
          setTicketPage(Math.max(1, Math.ceil(res.total / 10)));
        }
        setSelectedId((prev) => {
          if (prev && res.items.some((x) => x.id === prev)) return prev;
          return res.items[0]?.id ?? "";
        });
      })
      .catch((e: Error) => {
        if (active) setListError(e.message || "Không tải được danh sách phiếu hỗ trợ.");
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [ready, authenticated, statusFilter, ticketPage, refreshTick]);

  useEffect(() => { setReplyText(""); }, [selectedId]);

  useEffect(() => {
    clearTimeout(refundPollRef.current);
    setRefundStatus(null);
    setReplacement(null);
    setExternalLink(null);
    setRejectOpen(false);
    setRejectReason("");
    setActionError("");
    setActionNotice("");

    if (!ready || !authenticated || !selectedId) {
      setDetail(null);
      setLoadingDetail(false);
      setDetailError("");
      return;
    }

    let active = true;
    setLoadingDetail(true);
    setDetailError("");

    getSupportTicket(selectedId)
      .then(async (t) => {
        if (!active) return;
        setDetail(t);

        const handledByMe = isStaff && Boolean(userId) && t.handledBy === userId;
        if (!handledByMe) return;

        // Fetch auxiliary staff metadata quietly (404 means not yet created).
        getExternalSupportLink(t.id)
          .then((link) => { if (active) setExternalLink(link); })
          .catch(() => {});

        if (
          (isLicenseCoordinator &&
            (t.category === "INVALID_KEY" || t.category === "KEY_ALREADY_USED")) ||
          (isTransactionAuditor && t.category === "REFUND_REQUEST")
        ) {
          getSupportRefundStatus(t.id)
            .then((rf) => { if (active) setRefundStatus(rf); })
            .catch(() => {});
        }

        if (
          isLicenseCoordinator &&
          (t.category === "INVALID_KEY" || t.category === "KEY_ALREADY_USED")
        ) {
          getLicenseReplacement(t.id)
            .then((rep) => { if (active) setReplacement(rep); })
            .catch(() => {});
        }
      })
      .catch((e: Error) => {
        if (active) setDetailError(e.message || "Không tải được chi tiết phiếu.");
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });

    return () => {
      active = false;
      clearTimeout(refundPollRef.current);
    };
  }, [
    ready,
    authenticated,
    selectedId,
    isStaff,
    isLicenseCoordinator,
    isTransactionAuditor,
    userId,
    refreshTick,
  ]);

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.code, c])),
    [categories],
  );
  const selectedCategory = categoryMap[category];
  const topicEnglish: Record<string,string> = { REFUND_REQUEST:"Refund for unrevealed key", INVALID_KEY:"Invalid key / activation failed", KEY_ALREADY_USED:"Key already used", KEY_NOT_RECEIVED:"Paid but key not received", PAYMENT_ISSUE:"Order payment issue", WALLET_TOPUP_ISSUE:"Wallet top-up issue", WRONG_PRODUCT:"Wrong game / activation region", CATALOG_INFO:"Product information", KEY_OTHER:"Other — key issue", PAYMENT_OTHER:"Other — payment issue", CATALOG_OTHER:"Other — product issue", OTHER:"Other support issue" };
  const topicLabel = (code: string) => lang === "en" ? (topicEnglish[code] ?? categoryMap[code]?.label ?? code) : (categoryMap[code]?.label ?? code);
  const ticketTitle = (ticket: SupportTicketSummary) => isOtherTopic(ticket.category) ? ticket.subject : topicLabel(ticket.category);
  const statusLabel = (status: SupportTicketSummary["status"]) => lang === "en" ? ({OPEN:"Open", IN_PROGRESS:"In progress", RESOLVED:"Resolved", CLOSED:"Closed"}[status]) : STATUS_META[status].label;
  const roleLabel = (role: string) => role === "customer" ? t("Khách hàng", "Customer") : t("Nhân viên hỗ trợ", "Support staff");
  const externalStatusLabel = (status: string) => ({"To Do":t("Chờ xử lý","To do"),"In Progress":t("Đang xử lý","In progress"),"Done":t("Hoàn tất","Done")}[status] ?? status);


  const productName = (id: string) =>
    products.find((p) => p.id === id)?.name ?? `Sản phẩm ${id.slice(0, 8)}`;

  const licensesByOrder = useMemo(() => {
    const map: Record<string, CustomerLicense[]> = {};
    for (const lic of licenses) {
      if (!map[lic.orderId]) map[lic.orderId] = [];
      map[lic.orderId].push(lic);
    }
    return map;
  }, [licenses]);

  const eligibleOrders = useMemo(() => {
    return orders.filter((o) => {
      switch (category) {
        case "INVALID_KEY":
        case "KEY_ALREADY_USED":
        case "WRONG_PRODUCT":
          return o.status === "COMPLETED";
        case "KEY_NOT_RECEIVED":
          return o.status === "PAID";
        case "PAYMENT_ISSUE":
          return o.status === "PENDING" || o.status === "PAID" || o.status === "COMPLETED";
        case "REFUND_REQUEST":
          return o.status === "PAID" || o.status === "COMPLETED";
        default:
          return true;
      }
    });
  }, [orders, category]);

  const selectedOrderLicenses = orderId ? (licensesByOrder[orderId] ?? []) : [];
  const selectedOrderHasRevealedKey = selectedOrderLicenses.some(
    (l) => Boolean(l.isRevealed || l.revealedAtUtc),
  );

  function selectTopic(code: string) {
    setCategory(code);
    setTopicGroup(groupForCategory(code));
    setCreateError("");
    setCreateSuccess("");
    setLicenseId("");
    // Keep an order reference only if the user explicitly selects it again.
    setOrderId("");
  }

  function selectGroup(group: SupportGroupId) {
    if (group === topicGroup) return;
    selectTopic(group === "other" ? "OTHER" : "");
    setTopicGroup(group);
  }

  async function handleCreateTicket(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (creating || !isCustomer) return;
    setCreateError("");
    setCreateSuccess("");

    if (!selectedCategory || categoryLoading || categoryError || groupForCategory(category) !== topicGroup) {
      setCreateError("Vui lòng chọn nhóm và vấn đề cần hỗ trợ.");
      return;
    }
    if (orderId && !eligibleOrders.some(o => o.id === orderId)) {
      setCreateError("Đơn hàng đã chọn không phù hợp với vấn đề này.");
      return;
    }
    if (selectedCategory.requiresOrder && !orderId) {
      setCreateError("Vui lòng chọn đơn hàng liên quan.");
      return;
    }
    if (selectedCategory.requiresLicense && !selectedOrderLicenses.some(l => l.id === licenseId)) {
      setCreateError("Vui lòng chọn License Key gặp sự cố.");
      return;
    }
    if (subject.trim().length < 3) {
      setCreateError("Tiêu đề cần tối thiểu 3 ký tự.");
      return;
    }
    if (description.trim().length < 5) {
      setCreateError("Vui lòng mô tả chi tiết tối thiểu 5 ký tự.");
      return;
    }

    setCreating(true);
    try {
      const created = await createSupportTicket({
        orderId: orderId || null,
        licenseId: selectedCategory.requiresLicense ? licenseId : null,
        category,
        subject: subject.trim(),
        description: description.trim(),
      });
      setCreateSuccess(
        `Đã gửi phiếu hỗ trợ #${created.id.slice(0, 8)} tới bộ phận ${ROLE_LABEL[created.assignedRole] ?? created.assignedRole}.`,
      );
      setSubject("");
      setDescription("");
      setSelectedId(created.id);
      setStatusFilter("");
      setTicketPage(1);
      setViewTab("tickets");
      setRefreshTick((v) => v + 1);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Không thể gửi phiếu hỗ trợ.",
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleSendReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail || actionBusy || !replyText.trim()) return;
    setActionBusy(true);
    setActionError("");
    try {
      await addSupportMessage(detail.id, replyText.trim());
      setReplyText("");
      setRefreshTick((v) => v + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không gửi được tin nhắn.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStatusChange(next: "IN_PROGRESS" | "RESOLVED" | "CLOSED") {
    if (!detail || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      await updateSupportStatus(detail.id, next);
      setActionNotice(
        next === "IN_PROGRESS"
          ? "Bạn đã tiếp nhận xử lý phiếu này."
          : next === "RESOLVED"
            ? "Đã đánh dấu phiếu là Đã giải quyết."
            : "Đã đóng phiếu hỗ trợ.",
      );
      setRefreshTick((v) => v + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái.");
    } finally {
      setActionBusy(false);
    }
  }

  function pollRefundProgress(ticketId: string, attempt = 0) {
    if (attempt >= 12) return;
    refundPollRef.current = setTimeout(async () => {
      try {
        const st = await getSupportRefundStatus(ticketId);
        setRefundStatus(st);
        if (st.status === "COMPLETED") {
          setActionNotice("Hoàn tiền tự động thành công! Tiền đã được cộng vào Ví DLM của khách.");
          setRefreshTick((v) => v + 1);
          return;
        }
        if (st.status === "REJECTED") {
          const reason =
            REJECTION_CODE_VI[st.rejectionCode ?? ""] ??
            `Hệ thống tự động từ chối (${st.rejectionCode ?? "NOT_ELIGIBLE"}).`;
          setActionError(reason);
          setRefreshTick((v) => v + 1);
          return;
        }
        pollRefundProgress(ticketId, attempt + 1);
      } catch {
        // Stop polling on transient error; staff can click Refresh.
      }
    }, 1500);
  }

  async function handleApproveRefund() {
    if (!detail || actionBusy) return;
    const isUnrevealed = detail.category === "REFUND_REQUEST";
    const confirmed = window.confirm(
      isUnrevealed
        ? "Xác nhận duyệt hoàn tiền tự động cho đơn CHƯA MỞ KEY? Hệ thống sẽ kiểm tra điều kiện (≤ 7 ngày, 100% key chưa mở), hoàn tiền về Ví DLM và trả key về kho."
        : "Xác nhận duyệt hoàn tiền tự động cho KEY LỖI? Hệ thống sẽ hoàn tiền về Ví DLM và khóa vĩnh viễn key lỗi.",
    );
    if (!confirmed) return;

    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const res = await approveSupportRefund(detail.id);
      setRefundStatus(res);
      setActionNotice(
        "Đã xác nhận duyệt hoàn tiền. Hệ thống đang tự động kiểm tra điều kiện và hoàn tiền về Ví DLM...",
      );
      pollRefundProgress(detail.id, 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể duyệt hoàn tiền.";
      setActionError(REJECTION_CODE_VI[msg] ?? msg);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRejectSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail || actionBusy) return;
    if (rejectReason.trim().length < 5) {
      setActionError("Vui lòng nhập lý do từ chối rõ ràng (tối thiểu 5 ký tự).");
      return;
    }

    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const res = await rejectSupportTicket(detail.id, rejectReason.trim());
      setRejectOpen(false);
      setRejectReason("");
      setActionNotice(
        res.notificationQueued
          ? "Đã từ chối yêu cầu và gửi thông báo tới khách hàng."
          : "Đã từ chối yêu cầu và ghi lý do lên phiếu hỗ trợ.",
      );
      setRefreshTick((v) => v + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể từ chối phiếu.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReplaceLicense() {
    if (!detail || actionBusy) return;
    if (
      !window.confirm(
        "Xác nhận đổi key mới từ kho khả dụng và vô hiệu hóa vĩnh viễn key lỗi?",
      )
    ) {
      return;
    }
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const rep = await replaceDefectiveLicense(detail.id);
      setReplacement(rep);
      setActionNotice(
        t("Đã cấp key thay thế.", "Replacement issued."),
      );
      setRefreshTick((v) => v + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể đổi key mới.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEscalateJira() {
    if (!detail || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const link = await escalateSupportTicket(detail.id);
      setExternalLink(link);
      setActionNotice(t("Đã liên kết hệ thống ngoài.", "External system linked."));
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Không thể đẩy phiếu sang Jira (kiểm tra cấu hình Jira Service Desk).",
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSyncJira() {
    if (!detail || actionBusy) return;
    setActionBusy(true);
    setActionError("");
    setActionNotice("");
    try {
      const link = await syncExternalSupportLink(detail.id);
      setExternalLink(link);
      setActionNotice(t("Đã đồng bộ trạng thái và phản hồi.", "Status and replies synchronized."));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể đồng bộ Jira.");
    } finally {
      setActionBusy(false);
    }
  }

  if (!ready) {
    return (
      <div className="container">
        <p className="muted">Đang tải...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="container">
        <div className="card">
          <h1>Trung tâm Hỗ trợ &amp; Hoàn tiền</h1>
          <p>Vui lòng đăng nhập để gửi hoặc theo dõi phiếu hỗ trợ.</p>
          <button type="button" className="btn" onClick={login}>
            Đăng nhập
          </button>
        </div>
      </div>
    );
  }

  const staffRoleTitle = isLicenseCoordinator ? t("License", "Licenses") : isTransactionAuditor ? t("Giao dịch", "Transactions") : isCatalogManager ? t("Sản phẩm", "Products") : t("Hỗ trợ", "Support");

  const handledByMe =
    isStaff && Boolean(detail && userId && detail.handledBy === userId);
  const canApproveUnrevealed =
    handledByMe &&
    isTransactionAuditor &&
    detail?.category === "REFUND_REQUEST" &&
    detail?.status === "IN_PROGRESS";
  const canHandleDefectKey =
    handledByMe &&
    isLicenseCoordinator &&
    (detail?.category === "INVALID_KEY" || detail?.category === "KEY_ALREADY_USED") &&
    detail?.status === "IN_PROGRESS";

  return (
    <div className="container support-workspace">
      {createSuccess && viewTab === "tickets" && <div className="alert-success" role="status">{createSuccess}</div>}
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ marginBottom: 4 }}>
            {isStaff
              ? `${t("Hộp thư Hỗ trợ", "Support Inbox")} — ${staffRoleTitle}`
              : t("Trung tâm Hỗ trợ & Hoàn tiền", "Support & Refund Center")}
          </h1>
        </div>
      </div>

      {isCustomer && (
        <div className="row" style={{ margin: "16px 0" }}>
          <button
            type="button"
            className={viewTab === "create" ? "btn" : "btn btn-secondary"}
            onClick={() => setViewTab("create")}
          >
            + {t("Gửi yêu cầu hỗ trợ", "Submit support request")}
          </button>
          <button
            type="button"
            className={viewTab === "tickets" ? "btn" : "btn btn-secondary"}
            onClick={() => setViewTab("tickets")}
          >
            Phiếu của tôi ({totalTickets})
          </button>
        </div>
      )}

      {isCustomer && viewTab === "create" && (
        <section className="card" style={{ marginBottom: 24 }}>
          <h2>Gửi yêu cầu hỗ trợ</h2>
          <p className="muted">Chọn một nhóm và một vấn đề cho mỗi phiếu. Nếu không có lựa chọn phù hợp, chọn Khác và mô tả.</p>
          <form className="license-form support-create-form" onSubmit={handleCreateTicket}>
            <fieldset disabled={creating || categoryLoading || Boolean(categoryError)}>
              <legend>1. Nhóm vấn đề</legend>
              <div className="support-group-grid">
                {SUPPORT_GROUPS.map(group => (
                  <label className={`support-topic-option ${topicGroup === group.id ? "active" : ""}`} key={group.id}>
                    <input type="radio" name="support-group" checked={topicGroup === group.id} onChange={() => selectGroup(group.id)} required />
                    <strong>{group.label}</strong>
                  </label>
                ))}
              </div>
            </fieldset>
            {categoryLoading && <p role="status" className="muted">Đang tải danh mục hỗ trợ...</p>}
            {categoryError && <p role="alert" className="alert">{categoryError}</p>}
            {topicGroup && topicGroup !== "other" && !categoryLoading && !categoryError && (
              <fieldset disabled={creating}>
                <legend>2. Vấn đề cụ thể</legend>
                <div className="support-issue-list">
                  {SUPPORT_GROUPS.find(g => g.id === topicGroup)?.codes.map(code => categoryMap[code]).filter(Boolean).map(cat => (
                    <label key={cat.code} className={`support-topic-option ${category === cat.code ? "active" : ""}`}>
                      <input type="radio" name="support-issue" checked={category === cat.code} onChange={() => selectTopic(cat.code)} required />
                      <span><strong>{isOtherTopic(cat.code) ? "Khác" : cat.label}</strong><small>{cat.description}</small></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {selectedCategory && (
              <div className="support-route-hint">
                Bộ phận tiếp nhận hiện tại: <strong>{selectedCategory.assignedRoleLabel}</strong>.
              </div>
            )}
            {selectedCategory && <>
            {(selectedCategory?.requiresOrder || orders.length > 0) && (
              <label>
                Đơn hàng liên quan{" "}
                {selectedCategory?.requiresOrder ? "(bắt buộc)" : "(không bắt buộc)"}
                <select
                  required={Boolean(selectedCategory?.requiresOrder)}
                  value={orderId}
                  onChange={(e) => {
                    setOrderId(e.target.value);
                    setLicenseId("");
                  }}
                >
                  <option value="">
                    {selectedCategory?.requiresOrder
                      ? "Chọn đơn hàng phù hợp..."
                      : "Không gắn đơn hàng cụ thể"}
                  </option>
                  {eligibleOrders.map((o) => {
                    const lics = licensesByOrder[o.id] ?? [];
                    const anyRevealed = lics.some((l) => l.isRevealed || l.revealedAtUtc);
                    const firstName = o.items[0] ? productName(o.items[0].productId) : "Đơn hàng";
                    const suffix =
                      o.status === "COMPLETED" && lics.length > 0
                        ? anyRevealed
                          ? " [Đã xem key]"
                          : " [Chưa mở key]"
                        : ` [${o.status}]`;
                    return (
                      <option key={o.id} value={o.id}>
                        #{o.id.slice(0, 8)} · {firstName}
                        {o.items.length > 1 ? ` (+${o.items.length - 1})` : ""} ·{" "}
                        {vnd(o.totalAmount)}
                        {suffix}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}

            {category === "REFUND_REQUEST" && orderId && selectedOrderHasRevealedKey && (
              <div className="alert" role="alert">
                Lưu ý: Đơn hàng này đã có key được mở xem, nên sẽ{" "}
                <strong>không đạt điều kiện hoàn tiền đơn chưa mở key</strong>. Nếu key bị lỗi khi kích hoạt, vui lòng chọn{" "}
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginLeft: 8, padding: "4px 10px" }}
                  onClick={() => { setCategory("INVALID_KEY"); setTopicGroup("key"); setLicenseId(""); setCreateError(""); }}
                >
                  Chuyển sang Báo key lỗi
                </button>
              </div>
            )}

            {selectedCategory?.requiresLicense && (
              <label>
                License Key gặp sự cố (bắt buộc)
                <select
                  required
                  value={licenseId}
                  onChange={(e) => setLicenseId(e.target.value)}
                  disabled={!orderId}
                >
                  <option value="">
                    {orderId ? "Chọn License Key trong đơn..." : "Chọn đơn hàng trước"}
                  </option>
                  {selectedOrderLicenses.map((l) => (
                    <option key={l.id} value={l.id}>
                      {productName(l.productId)} · Key #{l.id.slice(0, 8)} (
                      {l.isRevealed || l.revealedAtUtc ? "Đã xem key" : "Chưa mở key"})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Tiêu đề yêu cầu
              <input
                required
                minLength={3}
                maxLength={150}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="VD: Yêu cầu hoàn tiền đơn #... / Key Steam báo Duplicate Product Code"
              />
            </label>

            <label>
              {isOtherTopic(category) ? "Mô tả vấn đề khác (bắt buộc)" : "Mô tả chi tiết"}
              <textarea
                required
                rows={4}
                minLength={5}
                maxLength={3000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  category === "REFUND_REQUEST"
                    ? "Nêu rõ lý do muốn hoàn tiền (không bấm mở key trong thời gian chờ duyệt)..."
                    : category === "INVALID_KEY" || category === "KEY_ALREADY_USED"
                      ? "Mô tả lỗi Steam hiển thị (VD: Duplicate Product Code / Invalid Product Code), thời gian thử kích hoạt..."
                      : category === "WALLET_TOPUP_ISSUE"
                        ? "Ghi rõ mã giao dịch TOPUP..., thời gian nạp và số tiền trên VNPay..."
                        : "Mô tả vấn đề bạn gặp phải..."
                }
              />
            </label>

            </>}
            {createError && <div className="alert" role="alert">{createError}</div>}
            {createSuccess && <div className="alert-success" role="status">{createSuccess}</div>}

            <div className="row">
              <button type="submit" className="btn" disabled={creating || categoryLoading || Boolean(categoryError) || !selectedCategory}>
                {creating ? "Đang gửi phiếu..." : "Gửi phiếu hỗ trợ"}
              </button>
            </div>
          </form>
        </section>
      )}

      {(isStaff || viewTab === "tickets") && (
        <div className="support-layout">
          <aside className="card support-list-panel">
            <div className="support-status-toolbar">
              <select aria-label={t("Trạng thái", "Status")} value={statusFilter} disabled={actionBusy} onChange={e => { setStatusFilter(e.target.value); setTicketPage(1); }}>
                <option value="">{t("Tất cả trạng thái", "All statuses")}</option>
                {(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const).map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
              <RefreshButton loading={loadingList} disabled={actionBusy || creating} onClick={() => setRefreshTick(v => v + 1)} />
            </div>

            {listError && <div className="alert">{listError}</div>}
            {loadingList && <p className="muted">Đang tải danh sách phiếu...</p>}
            {!loadingList && tickets.length === 0 && (
              <p className="muted">Chưa có phiếu hỗ trợ nào.</p>
            )}

            <div className="support-ticket-list">
              {tickets.map((ticket) => {
                const t = ticket;
                const st = STATUS_META[t.status] ?? {
                  label: t.status,
                  color: "var(--color-muted)",
                };
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`support-ticket-item ${selectedId === t.id ? "active" : ""}`}
                    disabled={actionBusy || loadingList}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <div className="row" style={{ justifyContent: "space-between", gap: 6 }}>
                      <strong>{ticketTitle(t)}</strong>
                      <span className="badge" style={{ background: st.color }}>
                        {statusLabel(t.status)}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: ".8rem", marginTop: 4 }}>
                      #{t.id.slice(0,8)} · {new Date(t.createdAtUtc).toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN")}
                    </div>
                    {t.resolutionOutcome === "REJECTED" && (
                      <div className="support-mini-tag rejected">Đã từ chối</div>
                    )}
                    {t.resolutionOutcome === "APPROVED_REFUND" && (
                      <div className="support-mini-tag approved">Đã duyệt hoàn tiền</div>
                    )}
                  </button>
                );
              })}
            </div>
            {totalTickets > 10 && <nav className="row support-pagination" aria-label="Trang phiếu hỗ trợ">
              <button type="button" className="btn btn-secondary" disabled={ticketPage <= 1 || loadingList || actionBusy} onClick={() => setTicketPage(p => p - 1)}>Trước</button>
              <span className="muted">{ticketPage}/{Math.ceil(totalTickets / 10)}</span>
              <button type="button" className="btn btn-secondary" disabled={ticketPage >= Math.ceil(totalTickets / 10) || loadingList || actionBusy} onClick={() => setTicketPage(p => p + 1)}>Sau</button>
            </nav>}
          </aside>

          <section className="card support-detail-panel">
            {detailError && <div className="alert">{detailError}</div>}
            {loadingDetail && <p className="muted">Đang tải chi tiết phiếu...</p>}
            {!loadingDetail && !detailError && (!detail || detail.id !== selectedId) && (
              <p className="muted">Chọn một phiếu ở cột bên trái để xem chi tiết và trao đổi.</p>
            )}

            {detail && detail.id === selectedId && !loadingDetail && !detailError && (
              <>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                  <div>
                    <h2 style={{ margin: 0 }}>{ticketTitle(detail)}</h2>
                    <p className="muted" style={{ marginTop: 6 }}>
                      {t("Phiếu", "Ticket")} <code>#{detail.id.slice(0, 8)}</code>
                    </p>
                  </div>
                  <span
                    className="badge"
                    style={{
                      background:
                        STATUS_META[detail.status]?.color ?? "var(--color-muted)",
                    }}
                  >
                    {statusLabel(detail.status)}
                  </span>
                </div>

                <details key={detail.id} className="support-reference">
                  <summary><span aria-hidden="true">▤</span> {t("Thông tin giao dịch", "Transaction details")}</summary>
                  <div className="support-reference-body">
                    {[[t("Mã đơn hàng", "Order ID"), detail.orderId], [t("Mã license", "License ID"), detail.licenseId]].map(([label, value]) => value && <div className="support-reference-field" key={label}>
                      <span className="muted">{label}</span><div className="support-reference-value"><code>{value}</code><button type="button" className="support-copy" aria-label={t("Sao chép", "Copy") + " " + label} onClick={() => void copyReference(value)}>{copiedReference === value ? "✓" : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>}</button></div>
                    </div>)}
                    <div className="support-reference-field"><span className="muted">{t("Ngày tạo phiếu", "Created at")}</span><span>{new Date(detail.createdAtUtc).toLocaleString(lang === "en" ? "en-GB" : "vi-VN")}</span></div>
                  </div>
                </details>

                {detail.resolutionOutcome === "REJECTED" && (
                  <div className="alert" role="alert" style={{ marginTop: 12 }}>
                    <strong>Thông báo từ chối yêu cầu:</strong>{" "}
                    {detail.rejectionReason || "Yêu cầu không đáp ứng điều kiện theo chính sách."}
                  </div>
                )}

                {detail.resolutionOutcome === "APPROVED_REFUND" && !(isStaff && refundStatus) && (
                  <div className="alert-success" role="status" style={{ marginTop: 12 }}>
                    <strong>Đã xác nhận duyệt hoàn tiền tự động!</strong> Tiền hoàn sẽ được cộng trực tiếp vào Ví DLM của khách hàng.
                  </div>
                )}

                <div className="support-description-box">
                  <h3>{t("Nội dung yêu cầu", "Request details")}</h3>
                  <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{detail.description}</p>
                </div>

                {actionError && <div className="alert" role="alert" style={{ marginTop: 12 }}>{actionError}</div>}
                {actionNotice && <div className="alert-success" role="status" style={{ marginTop: 12 }}>{actionNotice}</div>}

                {/* Staff Workflow Actions */}
                {isStaff && (
                  <div className="support-staff-box">
                    <h3>{t("Xử lý yêu cầu", "Request handling")}</h3>

                    {detail.status === "OPEN" && (
                      <button
                        type="button"
                        className="btn"
                        disabled={actionBusy}
                        onClick={() => void handleStatusChange("IN_PROGRESS")}
                      >
                        Tiếp nhận xử lý phiếu này
                      </button>
                    )}

                    {detail.status === "IN_PROGRESS" && !handledByMe && (
                      <p className="muted">Phiếu đang được nhân viên khác xử lý.</p>
                    )}

                    {handledByMe && detail.status === "IN_PROGRESS" && (
                      <>
                        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                          {canApproveUnrevealed && (
                            <button
                              type="button"
                              className="btn"
                              disabled={actionBusy}
                              onClick={() => void handleApproveRefund()}
                            >
                              {t("Duyệt hoàn tiền", "Approve refund")}
                            </button>
                          )}

                          {canHandleDefectKey && (
                            <>
                              <button
                                type="button"
                                className="btn"
                                disabled={actionBusy || Boolean(replacement)}
                                onClick={() => void handleReplaceLicense()}
                              >
                                {replacement ? t("Đã cấp key thay thế", "Replacement issued") : t("Cấp key thay thế", "Issue replacement")}
                              </button>
                              <button
                                type="button"
                                className="btn"
                                disabled={actionBusy || Boolean(replacement)}
                                onClick={() => void handleApproveRefund()}
                              >
                                {t("Duyệt hoàn tiền", "Approve refund")}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={actionBusy}
                            onClick={() => setRejectOpen((v) => !v)}
                          >
                            {t("Từ chối yêu cầu", "Reject request")}
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={actionBusy}
                            onClick={() => void handleStatusChange("RESOLVED")}
                          >
                            {t("Hoàn tất xử lý", "Resolve ticket")}
                          </button>
                        </div>

                        {rejectOpen && (
                          <form
                            style={{ marginTop: 12 }}
                            onSubmit={handleRejectSubmit}
                          >
                            <label>
                              Lý do từ chối (gửi trực tiếp cho khách hàng)
                              <textarea
                                required
                                rows={3}
                                minLength={5}
                                maxLength={500}
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="VD: Key đã được mở xem trước thời điểm yêu cầu hoàn tiền / Bằng chứng kích hoạt không hợp lệ..."
                              />
                            </label>
                            <div className="row" style={{ marginTop: 8 }}>
                              <button type="submit" className="btn" disabled={actionBusy}>
                                Xác nhận từ chối &amp; Gửi thông báo
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setRejectOpen(false)}
                              >
                                Hủy
                              </button>
                            </div>
                          </form>
                        )}
                      </>
                    )}

                    {refundStatus && (
                      <div className="support-subpanel support-result">
                        {refundStatus.status === "COMPLETED" ? <><strong>{t("✓ Hoàn tiền thành công", "✓ Refund completed")}</strong><p>{t("Tiền đã được hoàn vào Ví DLM của khách hàng.", "Funds have been returned to the customer’s DLM wallet.")}</p></> : <><strong>{t("Trạng thái hoàn tiền", "Refund status")}:</strong>{" "}<span>{REFUND_STATUS_LABEL[refundStatus.status] ?? refundStatus.status}</span></>}
                        {refundStatus.rejectionCode && (
                          <div className="alert" style={{ marginTop: 8 }}>
                            {REJECTION_CODE_VI[refundStatus.rejectionCode] ??
                              refundStatus.rejectionCode}
                          </div>
                        )}
                      </div>
                    )}

                    {replacement && (
                      <div className="support-subpanel support-result">
                        <strong>{t("Đã cấp key thay thế", "Replacement issued")}</strong>
                        <p>{t("Key cũ đã bị vô hiệu hóa và key mới đã được cấp cho khách hàng.", "The old key was disabled and a replacement was issued.")}</p>
                        <details><summary>{t("Chi tiết bàn giao", "Delivery details")}</summary><p>{t("Mã cũ", "Old ID")}: <code>{replacement.oldLicenseId}</code></p><p>{t("Mã mới", "New ID")}: <code>{replacement.newLicenseId}</code></p></details>
                      </div>
                    )}

                    {/* Jira / Third-party Supplier Escalation */}
                    {handledByMe && (
                      <div className="support-subpanel">
                        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <strong>{t("Theo dõi bên ngoài", "External tracking")}</strong>
                          <div className="row" style={{ gap: 8 }}>
                            {!externalLink && detail.status === "IN_PROGRESS" && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={actionBusy}
                                onClick={() => void handleEscalateJira()}
                              >
                                {t("Liên kết hệ thống ngoài", "Link external system")}
                              </button>
                            )}
                            {externalLink?.state === "LINKED" && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                disabled={actionBusy}
                                onClick={() => void handleSyncJira()}
                              >
                                {t("Đồng bộ trạng thái", "Sync status")}
                              </button>
                            )}
                          </div>
                        </div>

                        {externalLink ? (
                          <div style={{ marginTop: 8, fontSize: ".88rem" }}>
                            <div>
                              {t("Mã tham chiếu", "Reference")}: <code>{externalLink.issueKey ?? externalLink.state}</code><br />
                              {t("Trạng thái", "Status")}: <strong>{externalStatusLabel(externalLink.externalStatus ?? "—")}</strong>
                            </div>
                            {externalLink.comments?.length > 0 && (
                              <ul style={{ margin: "6px 0 0 18px" }}>
                                {externalLink.comments.map((c) => (
                                  <li key={c.id}>{c.body}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ) : (
                          <p className="muted" style={{ margin: "6px 0 0", fontSize: ".82rem" }}>
                            {t("Chưa liên kết hệ thống ngoài.", "No external system linked.")}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Customer Close Button when Resolved */}
                {isCustomer && detail.status === "RESOLVED" && (
                  <div style={{ marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={actionBusy}
                      onClick={() => void handleStatusChange("CLOSED")}
                    >
                      Xác nhận &amp; Đóng phiếu hỗ trợ
                    </button>
                  </div>
                )}

                {/* Conversation Thread */}
                <h3 style={{ marginTop: 22 }}>{isStaff ? t("Trao đổi với khách hàng", "Customer conversation") : t("Trao đổi", "Conversation")} ({detail.messages.length})</h3>
                <div className="support-thread">
                  {detail.messages.length === 0 ? (
                    <p className="muted">Chưa có tin nhắn phản hồi.</p>
                  ) : (
                    detail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`support-message ${m.senderRole === "customer" ? "customer" : "staff"}`}
                      >
                        <div className="support-message-meta">
                          <strong>{roleLabel(m.senderRole)}</strong>
                          <span className="muted">
                            {new Date(m.createdAtUtc).toLocaleString("vi-VN")}
                          </span>
                        </div>
                        <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{m.content}</p>
                      </div>
                    ))
                  )}
                </div>

                {(detail.status === "OPEN" || detail.status === "IN_PROGRESS") &&
                  (isCustomer || handledByMe) && (
                    <form style={{ marginTop: 14 }} onSubmit={handleSendReply}>
                      <textarea
                        rows={3}
                        maxLength={3000}
                        value={replyText}
                        disabled={actionBusy}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={t("Nhập nội dung phản hồi...", "Write a reply...")}
                      />
                      <div className="row" style={{ marginTop: 8 }}>
                        <button
                          type="submit"
                          className="btn"
                          disabled={actionBusy || !replyText.trim()}
                        >
                          {actionBusy ? t("Đang gửi...", "Sending...") : t("Gửi phản hồi", "Send reply")}
                        </button>
                      </div>
                    </form>
                  )}
              </>
            )}
          </section>
        </div>
      )}

      {isCustomer && (
        <p style={{ marginTop: 20 }}>
          <Link to="/orders" className="btn btn-secondary">
            {t("← Quay lại lịch sử mua hàng", "← Back to purchase history")}
          </Link>
        </p>
      )}
    </div>
  );
}
