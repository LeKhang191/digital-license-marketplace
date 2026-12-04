import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "../i18n/LanguageContext";
import "./policies.css";
import { policyTitles } from "./policyTitles";

type PolicyDocument = {
  id: string;
  code: string;
  title: readonly [string, string];
  updatedAt: string;
  summary: [string, string];
  sections: [string, string][];
};

const documents: PolicyDocument[] = [
  {
    id: "agreement",
    code: "DLM-SA",
    title: policyTitles.agreement,
    updatedAt: "29 Nov 2026",
    summary: [
      "Thiết lập phạm vi cung cấp dịch vụ giữa DLM và người dùng được cấp quyền truy cập.",
      "Defines the service scope between DLM and authorized users.",
    ],
    sections: [
      [
        "DLM cung cấp danh mục sản phẩm số, chức năng đặt hàng, ví trả trước, cấp phát license và các công cụ hỗ trợ vận hành theo phạm vi tính năng đã công bố.",
        "DLM provides a digital catalog, ordering, prepaid wallet, license delivery, and operational support features within the published functional scope.",
      ],
      [
        "Mọi giao dịch được ghi nhận theo dấu vết hệ thống, trạng thái đơn hàng và dữ liệu đối soát để phục vụ kiểm toán, xử lý sự cố và truy vết chứng từ.",
        "All transactions are recorded through system audit trails, order states, and reconciliation data for auditing, incident handling, and document traceability.",
      ],
    ],
  },
  {
    id: "sla",
    code: "DLM-SLA",
    title: policyTitles.sla,
    updatedAt: "29 Nov 2026",
    summary: [
      "Xác định mục tiêu chất lượng, khả dụng và nguyên tắc phản hồi hỗ trợ cho các dịch vụ tích hợp của DLM.",
      "Defines service quality objectives, availability targets, and support response principles for DLM integrations.",
    ],
    sections: [
      [
        "Mục tiêu khả dụng của API được thiết kế ở mức 99,5% theo tháng, không bao gồm thời gian bảo trì có thông báo trước và lỗi do hệ thống tích hợp bên thứ ba gây ra.",
        "The API is designed for a monthly availability target of 99.5%, excluding announced maintenance windows and failures caused by third-party integrated systems.",
      ],
      [
        "Callback thanh toán được xác thực theo giao thức nhà cung cấp; sự kiện nghiệp vụ có cơ chế xử lý lặp và phục hồi theo từng dịch vụ.",
        "Payment callbacks are authenticated according to the provider protocol; business events use service-specific duplicate handling and recovery.",
      ],
      [
        "Mục tiêu phản hồi hỗ trợ là trong vòng 4 giờ làm việc đối với sự cố nghiêm trọng và trong vòng 1 ngày làm việc đối với yêu cầu thông thường.",
        "Support response targets are four business hours for critical incidents and one business day for standard requests.",
      ],
    ],
  },
  {
    id: "terms",
    code: "DLM-TOS",
    title: policyTitles.terms,
    updatedAt: "29 Nov 2026",
    summary: [
      "Quy định điều kiện sử dụng hệ thống, giới hạn hành vi và nghĩa vụ bảo mật của người dùng.",
      "Sets out system usage rules, behavioral limits, and confidentiality obligations for users.",
    ],
    sections: [
      [
        "Người dùng không được chia sẻ thông tin xác thực, truy cập trái phép dữ liệu của bên khác hoặc sử dụng API theo cách làm suy giảm hiệu năng hay an toàn của hệ thống.",
        "Users must not share credentials, access another party's data without authorization, or use the API in a way that harms performance or security.",
      ],
      [
        "Giá bán, số lượng, phương thức thanh toán và điều kiện bàn giao license được xác nhận tại thời điểm đặt hàng và phụ thuộc vào tồn kho cũng như trạng thái xử lý giao dịch.",
        "Pricing, quantity, payment method, and license-delivery conditions are confirmed at the time of ordering and depend on stock and transaction status.",
      ],
    ],
  },
  {
    id: "privacy",
    code: "DLM-PRIV",
    title: policyTitles.privacy,
    updatedAt: "29 Nov 2026",
    summary: [
      "Mô tả phạm vi dữ liệu được thu thập, mục đích sử dụng và nguyên tắc bảo vệ dữ liệu giao dịch, dữ liệu nhận diện và dữ liệu hỗ trợ.",
      "Describes the data collected, its purposes, and the principles used to protect transaction, identity, and support data.",
    ],
    sections: [
      [
        "DLM xử lý dữ liệu nhận diện, dữ liệu giao dịch, dữ liệu cấp phát và dữ liệu hỗ trợ nhằm phục vụ xác thực, thanh toán, vận hành và đối soát.",
        "DLM processes identity, transaction, fulfillment, and support data for authentication, payments, operations, and reconciliation.",
      ],
      [
        "License key, signing secret và các thông tin nhạy cảm không được đưa vào chứng từ công khai, các tài liệu tải xuống dành cho người dùng cuối.",
        "License keys, signing secrets, and other sensitive values are excluded from public documents, and downloadable materials for end users.",
      ],
      [
        "Hệ thống định danh do Keycloak cung cấp; các dịch vụ tích hợp bên ngoài chỉ nhận dữ liệu tối thiểu cần thiết cho nghiệp vụ tương ứng.",
        "Identity is provided through Keycloak, and external integrations receive only the minimum data required for their respective workflows.",
      ],
    ],
  },
  {
    id: "refund",
    code: "DLM-REF",
    title: policyTitles.refund,
    updatedAt: "29 Nov 2026",
    summary: [
      "Quy định các trường hợp đủ điều kiện hoàn tiền, cách xử lý bất đồng bộ và nguyên tắc đối soát sau hoàn tiền.",
      "Defines refund eligibility, asynchronous processing, and post-refund reconciliation rules.",
    ],
    sections: [
      [
        "Đơn hàng chưa tiết lộ license có thể đủ điều kiện hoàn tiền nếu đáp ứng điều kiện kiểm tra trạng thái và không vi phạm chính sách sử dụng.",
        "Orders with undisclosed licenses may qualify for refunds if they pass status validation and do not violate usage policies.",
      ],
      [
        "Các yêu cầu về key lỗi được xử lý thông qua luồng hỗ trợ, có thể dẫn đến thay thế key hoặc hoàn tiền tùy theo kết quả xác minh và tồn kho thay thế.",
        "Defective-key requests are handled through the support workflow and may result in key replacement or refund depending on verification and replacement stock.",
      ],
    ],
  },
  {
    id: "license",
    code: "DLM-LIC",
    title: policyTitles.license,
    updatedAt: "29 Nov 2026",
    summary: [
      "Nêu rõ phạm vi sử dụng license, giới hạn quyền khai thác và trách nhiệm bảo mật mã kích hoạt sau khi bàn giao.",
      "Explains the allowed use of licenses, limits on exploitation rights, and post-delivery confidentiality obligations for activation codes.",
    ],
    sections: [
      [
        "Quyền sử dụng license phụ thuộc vào điều khoản của nhà phát hành, khu vực kích hoạt, nền tảng phân phối và loại sản phẩm cụ thể được mua.",
        "License usage rights depend on publisher terms, activation region, delivery platform, and the specific purchased product type.",
      ],
      [
        "Người nhận license cần kiểm tra kỹ khu vực, hướng dẫn kích hoạt và yêu cầu hệ thống trước khi reveal hoặc claim để tránh phát sinh tranh chấp sau bàn giao.",
        "Recipients should carefully review region, activation guidance, and system requirements before revealing or claiming a license to reduce post-delivery disputes.",
      ],
    ],
  },
];

export function PoliciesPage() {
  const { lang, t } = useLanguage();
  const index = lang === "en" ? 1 : 0;
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({block:"start"});
  }, [hash]);

  return (
    <main className="container dlm-policies">
      <header className="policy-header no-print">
        <div>
          <h1>{t("Cam kết & chính sách", "Agreements & policies")}</h1>
        </div>

        <div className="policy-actions">
          <Link className="policy-back-link" to="/">
            {t("Về cửa hàng", "Back to store")}
          </Link>
        </div>

        <nav className="policy-index" aria-label={t("Mục lục", "Contents")}>
          {documents.map((document) => (
            <a key={document.id} className="policy-index-link" href={`#${document.id}`}>
              {document.title[index]}
            </a>
          ))}
        </nav>
      </header>

      {documents.map((document) => (
        <article className="card policy-document" id={document.id} key={document.id}>
          <div className="policy-meta">
            <span>{document.code}</span>
            <span>v1.0</span>
            <span>{t("Cập nhật", "Updated")}: {document.updatedAt}</span>
          </div>
          <h2>{document.title[index]}</h2>
          <p className="policy-summary">{document.summary[index]}</p>
          {document.sections.map((section, itemIndex) => (
            <p key={itemIndex}>{itemIndex + 1}. {section[index]}</p>
          ))}
        </article>
      ))}
    </main>
  );
}
