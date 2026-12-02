import { metadataCompleteness } from "./storefrontFilters";
import { catalogSummary, downloadCsv } from "./businessMetrics";
import { CatalogHistory } from "./CatalogHistory";
import { PreorderManagement } from "./PreorderManagement";
import { policyChoices } from "./licensePolicy";
import { PriceReference } from "../components/PriceReference";
import { PagedRows } from "../components/PagedRows";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { useAuth } from "../auth/AuthProvider";

import {
  listManagedProducts,
  bulkEditProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../api/products";

import type {
  Product,
  ProductUpsertRequest,
} from "../api/types";

import { GameImport } from "../components/GameImport";
import { vnd } from "../components/format";

const EMPTY_FORM: ProductUpsertRequest = {
  platform: "", region: "", edition: "", familyCode: "",
  name: "",
  slug: "",
  description: "",
  category: "Game",
  price: 0,
  isActive: false,
};

function generateSlug(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

import { COUNTRY_CODES, countryName, toLocalInput } from "./regionPolicy";

export function AdminPage() {
  const { ready, isCatalogManager } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [bulkCategory,setBulkCategory]=useState("");
  const [bulkVisibility,setBulkVisibility]=useState("");
  const [historyProduct,setHistoryProduct]=useState<Product|null>(null);
  const [preorderProduct,setPreorderProduct]=useState<Product|null>(null);
  useEffect(()=>setSelectedIds([]),[search,visibility]);
  const [form, setForm] = useState<ProductUpsertRequest>({
    ...EMPTY_FORM,
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pricingBusy, setPricingBusy] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadProducts() {
    setLoading(true);

    try {
      const first = await listManagedProducts({ page: 1 });

      const items = [...first.items];
      const lastPage = Math.ceil(first.total / first.pageSize);

      for (let page = 2; page <= lastPage; page++) {
        const result = await listManagedProducts({ page });
        items.push(...result.items);
      }

      setProducts(items);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không tải được sản phẩm",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (ready && isCatalogManager) {
      void loadProducts();
    }
  }, [ready, isCatalogManager]);

  function openCreateForm() {
    setForm({ ...EMPTY_FORM });
    setEditingId(null);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(product: Product) {
    setForm({
      preorderPlan: product.preorderPlan ?? null,
      regionPolicy: product.regionPolicy ?? {mode:"UNKNOWN"},
      publishAtUtc: product.publishAtUtc ?? null,
      gameDetails: product.gameDetails ?? {},
      licensePolicy: product.licensePolicy ?? {},
      storeUrl: product.storeUrl ?? "",
      warrantyDays: product.warrantyDays ?? null,
      platform: product.platform ?? "", region: product.region ?? "",
      edition: product.edition ?? "", familyCode: product.familyCode ?? "",
      name: product.name,
      slug: product.slug,
      description: product.description,
      category: product.category,
      price: product.price,
      isActive: product.isActive,
    });

    setEditingId(product.id);
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openCloneForm(product: Product) {
    openEditForm(product);
    setEditingId(null);
    setForm(old => ({...old, name: `${product.name.slice(0, 150)} (bản sao)`, slug: generateSlug(`${product.slug}-copy-${Date.now()}`).slice(0,180).replace(/-+$/, ""), isActive: false, preorderPlan: null, clearPreorderPlan: true, publishAtUtc: null, clearPublishSchedule: true}));
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pricingBusy) return;

    setError("");
    setSuccess("");

    if (!form.name.trim() || !form.slug.trim()) {
      setError("Vui lòng nhập tên và slug sản phẩm.");
      return;
    }

    if (!Number.isFinite(form.price) || form.price < 0) {
      setError("Giá sản phẩm không hợp lệ.");
      return;
    }

    setSaving(true);

    try {
      if (editingId) {
        await updateProduct(editingId, {...form, preservePrice: true});
        setSuccess("Cập nhật sản phẩm thành công.");
      } else {
        await createProduct({...form, familyCode: form.familyCode || generateSlug(form.name).slice(0,120).replace(/-+$/, "")});
        setSuccess("Tạo sản phẩm thành công.");
      }

      closeForm();
      await loadProducts();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể lưu sản phẩm",
      );
    } finally {
      setSaving(false);
    }
  }

  async function applyBulk() {
    if (saving || !selectedIds.length || (!bulkCategory.trim() && !bulkVisibility)) return;
    if (!window.confirm(`Áp dụng thay đổi cho ${selectedIds.length} sản phẩm đã chọn?`)) return;
    setSaving(true);setError("");setSuccess("");
    try {
      const result=await bulkEditProducts(selectedIds,bulkCategory.trim()||undefined,bulkVisibility?bulkVisibility==='active':undefined);
      setSuccess(`Đã cập nhật ${result.updated} sản phẩm.`);setSelectedIds([]);setBulkCategory("");setBulkVisibility("");await loadProducts();
    } catch(e) {setError(e instanceof Error?e.message:"Không thể cập nhật hàng loạt.");}
    finally {setSaving(false);}
  }

  async function toggleProductVisibility(product: Product) {
    setError("");
    setSuccess("");
    setSaving(true);

    try {
      await updateProduct(product.id, {
        name: product.name,
        slug: product.slug,
        description: product.description,
        category: product.category,
        price: product.price,
        preservePrice: true,
        isActive: !product.isActive,
      });

      setSuccess(
        product.isActive
          ? "Đã ẩn sản phẩm khỏi cửa hàng."
          : "Đã mở bán lại sản phẩm.",
      );

      if (editingId === product.id) {
        setForm((old) => ({
          ...old,
          isActive: !product.isActive,
        }));
      }

      await loadProducts();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể thay đổi trạng thái sản phẩm.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(product: Product) {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa "${product.name}"?`,
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      await deleteProduct(product.id);

      if (editingId === product.id) {
        closeForm();
      }

      setSuccess("Xóa sản phẩm thành công.");
      await loadProducts();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể xóa sản phẩm",
      );
    } finally {
      setSaving(false);
    }
  }

  if (!ready) {
    return (
      <div className="container">
        <p className="muted">Đang tải...</p>
      </div>
    );
  }

  if (!isCatalogManager) {
    return (
      <div className="container">
        <div className="alert">
          Bạn không có quyền truy cập trang này.
        </div>
      </div>
    );
  }

  const catStats = catalogSummary(products);
  const term = search.trim().toLowerCase();
  const visibleProducts = products.filter(p =>
    !/^TEST(?:\s|$)/i.test(p.name) &&
    (!term || [p.name, p.slug, p.category].some(value => value.toLowerCase().includes(term))) &&
    (visibility === "all" || (visibility === "active" ? p.isActive : !p.isActive))
  );

  return (
    <div className="container">
      <h1>Quản lý danh mục sản phẩm</h1>
      <GameImport onImported={() => { void loadProducts(); }} />

      <div className="grid admin-summary">
        <div className="card">
          <h2>Tổng sản phẩm</h2>
          <strong>{catStats.total}</strong>
          <div className="muted">Mở bán: {catStats.published} · Ẩn: {catStats.draft}</div>
        </div>

        <div className="card">
          <h2>Lịch mở bán & Đặt trước</h2>
          <strong>{catStats.scheduled} / {catStats.preorder}</strong>
          <div className="muted">Hẹn lịch / Đang mở đặt trước</div>
        </div>

        <div className="card">
          <h2>Độ đầy đủ metadata TB</h2>
          <strong>{catStats.avgCompleteness} / 8</strong>
          <div className="muted">{Object.entries(catStats.byCategory).map(([k, v]) => `${k}: ${v}`).join(" · ") || "—"}</div>
        </div>
      </div>

      <div className="row admin-toolbar">
        <h2>Quản lý sản phẩm</h2>

        <div className="spacer" />

        <button
          type="button"
          className="btn btn-secondary"
          disabled={!visibleProducts.length}
          onClick={() => downloadCsv(
            "catalog-report.csv",
            ["Ten", "Danh muc", "Nen tang", "Khu vuc", "Phien ban", "Gia VND", "Trang thai", "Hoan thien"],
            visibleProducts.map(p => [p.name, p.category, p.platform ?? "", p.region ?? "", p.edition ?? "", p.price, p.isActive ? "Published" : "Draft", `${metadataCompleteness(p)}/8`]),
          )}
        >
          Xuất CSV
        </button>

        <button
          className="btn"
          onClick={openCreateForm}
          disabled={saving}
        >
          + Tạo sản phẩm
        </button>
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="alert-success" role="status">
          {success}
        </div>
      )}

      {showForm && (
        <form
          className="card admin-form"
          onSubmit={handleSubmit}
        >
          <h2>
            {editingId
              ? "Chỉnh sửa sản phẩm"
              : "Tạo sản phẩm mới"}
          </h2>

          <fieldset disabled={saving}>
            <div className="admin-form-grid">
              <label>
                Tên sản phẩm
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={form.name}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      name: e.target.value,
                      slug: editingId
                        ? old.slug
                        : generateSlug(e.target.value),
                    }))
                  }
                  placeholder="Red Dead Redemption 2"
                />
              </label>

              <label>
                Slug
                <input
                  required
                  maxLength={180}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={form.slug}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      slug: e.target.value,
                    }))
                  }
                  placeholder="red-dead-redemption-2"
                />
              </label>

              <label>
                Danh mục
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      category: e.target.value,
                    }))
                  }
                >
                  <option value="Game">Game</option>
                  <option value="Software">Phần mềm</option>
                </select>
              </label>

              <label>
                Mã nhóm sản phẩm
                <input maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.familyCode ?? ""}
                  onChange={e => setForm(old => ({...old, familyCode: e.target.value}))} />
              </label>
              {([ ["platform", "Cửa hàng / launcher", ["Steam", "PC", "GOG", "Epic Games", "PlayStation", "Xbox", "Nintendo", "EA App", "Ubisoft Connect", "Other"]], ["region", "Khu vực", ["Global", "Vietnam", "Asia", "Europe", "North America", "Other"]], ["edition", "Phiên bản", ["Standard", "Deluxe", "Ultimate", "Complete", "Other"]] ] as const).map(([key,label,choices]) => (
                <label key={key}>{label}<select value={form[key] ?? ""} onChange={e => setForm(old => ({...old, [key]: e.target.value, regionPolicy: {mode:"UNKNOWN"}, ...(key === "platform" ? {storeUrl: "", licensePolicy: {}, gameDetails: {...old.gameDetails, system: null}} : {licensePolicy: {}})}))}>
                  <option value="">Chọn {label.toLowerCase()}</option>{[...new Set<string>([...choices, ...(form[key] ? [form[key]!] : [])])].map(v => <option key={v} value={v}>{v}</option>)}
                </select></label>
              ))}
              <details className="admin-form-full">
                <summary>Thông tin game</summary>
                <div className="admin-form-grid">
                  <label>Hệ máy<select value={form.gameDetails?.system ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, system: e.target.value || null}}))}>
                    <option value="">Chưa xác định</option>{["PC", "PS4", "PS5", "Xbox One", "Xbox Series", "Switch", "Switch 2"].map(v => <option key={v}>{v}</option>)}
                  </select></label>
                  <label>Loại sản phẩm<select value={form.gameDetails?.productType ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, productType: e.target.value || null, baseGameId: null}}))}>
                    <option value="">Chưa xác định</option>{["Base Game", "DLC", "Expansion", "Bundle"].map(v => <option key={v}>{v}</option>)}
                  </select></label>
                  {['DLC', 'Expansion'].includes(form.gameDetails?.productType ?? '') && <label>Game gốc<select required value={form.gameDetails?.baseGameId ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, baseGameId: e.target.value || null}}))}>
                    <option value="">Chọn game gốc</option>{products.filter(p => p.id !== editingId && (!p.gameDetails?.productType || p.gameDetails.productType === 'Base Game')).map(p => <option key={p.id} value={p.id}>{[p.name,p.platform,p.edition].filter(Boolean).join(' · ')}</option>)}
                  </select></label>}
                  <label>Trailer YouTube<input type="url" maxLength={1000} placeholder="https://www.youtube.com/watch?v=..." value={form.gameDetails?.trailerUrl ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, trailerUrl: e.target.value || null}}))}/></label>
                  <label>Ngày phát hành<input type="date" value={form.gameDetails?.releaseDate ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, releaseDate: e.target.value || null}}))}/></label>
                  {([['genres','Thể loại'],['developer','Nhà phát triển'],['publisher','Nhà phát hành'],['languages','Ngôn ngữ'],['features','Tính năng'],['players','Chế độ / số người chơi'],['minimumRequirements','Cấu hình tối thiểu'],['recommendedRequirements','Cấu hình đề nghị'],['editionContents','Nội dung phiên bản']] as const).map(([key,label]) => <label key={key}>{label}<textarea maxLength={2000} value={form.gameDetails?.[key] ?? ""} onChange={e => setForm(old => ({...old, gameDetails: {...old.gameDetails, [key]: e.target.value || null}}))}/></label>)}
                </div>
              </details>
              <fieldset><legend>Quốc gia kích hoạt</legend>
                <label>Chính sách<select value={form.regionPolicy?.mode ?? "UNKNOWN"} onChange={e=>setForm(old=>({...old,regionPolicy:{mode:e.target.value as "UNKNOWN"|"ALLOW"|"DENY",countries:[],source:null}}))}><option value="UNKNOWN">Chưa xác minh</option><option value="ALLOW">Chỉ cho phép các quốc gia đã chọn</option><option value="DENY">Không cho phép các quốc gia đã chọn</option></select></label>
                {form.regionPolicy && form.regionPolicy.mode!=="UNKNOWN" && <><label>Quốc gia<select multiple required size={6} value={form.regionPolicy.countries ?? []} onChange={e=>setForm(old=>({...old,regionPolicy:{...old.regionPolicy!,countries:Array.from(e.target.selectedOptions,o=>o.value)}}))}>{COUNTRY_CODES.map(c=><option key={c} value={c}>{countryName(c)} ({c})</option>)}</select></label><label>Nguồn xác minh (nhà phát hành / nhà cung cấp)<input required maxLength={1000} value={form.regionPolicy.source ?? ""} onChange={e=>setForm(old=>({...old,regionPolicy:{...old.regionPolicy!,source:e.target.value}}))}/></label></>}
              </fieldset>
              <label>Thời điểm mở bán (giờ địa phương)<input type="datetime-local" value={toLocalInput(form.publishAtUtc)} onChange={e=>setForm(old=>({...old,publishAtUtc:e.target.value ? new Date(e.target.value).toISOString() : null,clearPublishSchedule:!e.target.value}))}/></label>
              <p className="muted">Sản phẩm chỉ mở bán khi được bật và đã đến thời điểm đã chọn.</p>
              <fieldset><legend>Kế hoạch đặt trước</legend>
                <p className="muted">Chỉ bật giữ chỗ và thanh toán đặt trước trong môi trường kiểm thử.</p>
                <label><input type="checkbox" checked={!!form.preorderPlan} onChange={e=>setForm(old=>({...old,preorderPlan:e.target.checked?{opensAtUtc:"",deliveryAtUtc:"",quantityLimit:1,price:old.price}:null,clearPreorderPlan:!e.target.checked}))}/> Lưu kế hoạch</label>
                {form.preorderPlan && <>
                  <label><input type="checkbox" checked={!!form.preorderPlan.reservationEnabled} onChange={e=>setForm(old=>({...old,preorderPlan:{...old.preorderPlan!,reservationEnabled:e.target.checked}}))}/> Cho phép giữ chỗ thử nghiệm</label>
                  <label>Thời điểm bắt đầu nhận đặt trước<input required type="datetime-local" value={toLocalInput(form.preorderPlan.opensAtUtc)} onChange={e=>setForm(old=>({...old,preorderPlan:{...old.preorderPlan!,opensAtUtc:e.target.value?new Date(e.target.value).toISOString():""}}))}/></label>
                  <label>Thời điểm giao dự kiến<input required type="datetime-local" value={toLocalInput(form.preorderPlan.deliveryAtUtc)} onChange={e=>setForm(old=>({...old,preorderPlan:{...old.preorderPlan!,deliveryAtUtc:e.target.value?new Date(e.target.value).toISOString():""}}))}/></label>
                  <label>Giới hạn dự kiến<input required type="number" min={1} max={100000} step={1} value={form.preorderPlan.quantityLimit} onChange={e=>setForm(old=>({...old,preorderPlan:{...old.preorderPlan!,quantityLimit:Number(e.target.value)}}))}/></label>
                  <label>Giá đặt trước dự kiến<input required type="number" min={0.01} max={9999999999.99} step={0.01} value={form.preorderPlan.price} onChange={e=>setForm(old=>({...old,preorderPlan:{...old.preorderPlan!,price:Number(e.target.value)}}))}/></label>
                </>}
              </fieldset>
              <label>Đường dẫn game chính thức<input type="url" maxLength={1000} value={form.storeUrl ?? ""} onChange={e => setForm(old => ({...old, storeUrl: e.target.value}))}/></label>
              <label>Thời hạn bảo hành (ngày)<input type="number" min={0} max={3650} step={1} value={form.warrantyDays ?? ""} onChange={e => setForm(old => ({...old, warrantyDays: e.target.value === "" ? null : Number(e.target.value)}))}/></label>
              <details>
                <summary>Chính sách bản quyền</summary>
                <p className="muted">Chỉ nhập thông tin đã xác minh từ nhà phát hành hoặc nhà cung cấp. Để trống nếu chưa rõ.</p>
                {([ ["licenseType", "Loại bản quyền"], ["activationModel", "Hình thức kích hoạt"], ["deviceTransferPolicy", "Chính sách đổi thiết bị"], ["accountTransferPolicy", "Chính sách chuyển tài khoản"] ] as const).map(([key, label]) => <label key={key}>{label}<select value={form.licensePolicy?.[key] ?? ""} onChange={e => setForm(old => ({...old, licensePolicy: {...old.licensePolicy, [key]: e.target.value || null}}))}>
                  <option value="">Chưa xác minh</option>{policyChoices[key].map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </select></label>)}
                {([ ["redeemLimit", "Giới hạn nhận bản quyền"], ["activationLimit", "Giới hạn kích hoạt"], ["deviceLimit", "Giới hạn thiết bị"] ] as const).map(([key, label]) => <label key={key}>{label}<input type="number" min={1} max={10000} step={1} value={form.licensePolicy?.[key] ?? ""} onChange={e => setForm(old => ({...old, licensePolicy: {...old.licensePolicy, [key]: e.target.value === "" ? null : Number(e.target.value)}}))}/></label>)}
              </details>
              {!editingId && <label>
                Giá (VNĐ)
                <input
                  type="number"
                  required
                  min="0"
                  max="9999999999.99"
                  step="1"
                  value={form.price}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      price: Number(e.target.value),
                    }))
                  }
                />
              </label>}

              <label className="admin-form-full">
                Mô tả
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={form.description}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Mô tả sản phẩm..."
                />
              </label>

              <label className="admin-checkbox admin-form-full">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((old) => ({
                      ...old,
                      isActive: e.target.checked,
                    }))
                  }
                />
                Hiển thị sản phẩm trên cửa hàng
              </label>
            </div>

            <details className="card"><summary>Xem trước thông tin sản phẩm</summary><h3>{form.name || 'Tên game'}</h3><p>{[form.gameDetails?.system,form.platform,form.region,form.edition,form.gameDetails?.productType].filter(Boolean).join(' · ')}</p><p>{form.description}</p><p>{vnd(form.price)}</p><p>{form.gameDetails?.editionContents}</p><p className="muted">{form.isActive?(form.publishAtUtc ? `Mở bán từ ${new Date(form.publishAtUtc).toLocaleString()}` : 'Dự kiến mở bán'):'Bản nháp — không hiển thị trên cửa hàng'}</p></details>
            {editingId && <PriceReference key={editingId} id={editingId} name={form.name}
              pc={["pc", "steam", "gog", "epic", "epic games"].includes((products.find(p => p.id === editingId)?.platform ?? "").toLowerCase())}
              onBusy={setPricingBusy} onPrice={price => {setForm(old => ({...old, price})); setProducts(old => old.map(p => p.id === editingId ? {...p, price} : p));}} />}
            <div className="row">
              <button type="submit" className="btn" disabled={pricingBusy}>
                {saving
                  ? "Đang lưu..."
                  : editingId
                    ? "Lưu thay đổi"
                    : "Tạo sản phẩm"}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeForm}
                disabled={pricingBusy}
              >
                Hủy
              </button>
            </div>
          </fieldset>
        </form>
      )}



      <div className="admin-catalog-filter">
        <label>Tìm sản phẩm<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Tên game, Steam App ID hoặc danh mục" /></label>
        <label>Trạng thái<select value={visibility} onChange={e => setVisibility(e.target.value)}><option value="all">Tất cả</option><option value="active">Đang mở bán</option><option value="inactive">Đã ẩn</option></select></label>
        <span className="muted">{visibleProducts.length}/{products.length} sản phẩm</span>
      </div>
      {preorderProduct && <PreorderManagement key={preorderProduct.id} product={preorderProduct} onClose={()=>setPreorderProduct(null)}/>}
      {historyProduct && <CatalogHistory key={historyProduct.id} id={historyProduct.id} name={historyProduct.name} onClose={()=>setHistoryProduct(null)}/>}
      {selectedIds.length>0 && <section className="card"><div className="row"><strong>Đã chọn {selectedIds.length}/50 sản phẩm</strong><button type="button" className="btn btn-secondary" onClick={()=>setSelectedIds([])}>Bỏ chọn</button></div><div className="row" style={{flexWrap:'wrap'}}><label>Danh mục mới<input maxLength={80} value={bulkCategory} onChange={e=>setBulkCategory(e.target.value)} placeholder="Giữ nguyên"/></label><label>Trạng thái<select value={bulkVisibility} onChange={e=>setBulkVisibility(e.target.value)}><option value="">Giữ nguyên</option><option value="active">Mở bán</option><option value="inactive">Ẩn</option></select></label><button type="button" className="btn" disabled={saving||(!bulkCategory.trim()&&!bulkVisibility)} onClick={()=>void applyBulk()}>Áp dụng</button></div></section>}
      <div className="card admin-table-container">
        {loading ? (
          <p className="muted">Đang tải sản phẩm...</p>
        ) : products.length === 0 ? (
          <p className="muted">
            Chưa có sản phẩm nào.
            Hãy tạo sản phẩm đầu tiên.
          </p>
        ) : visibleProducts.length === 0 ? (
          <p className="muted">Không tìm thấy sản phẩm phù hợp. <button type="button" className="btn btn-secondary" onClick={() => { setSearch(""); setVisibility("all"); }}>Xóa bộ lọc</button></p>
        ) : (
          <PagedRows key={JSON.stringify([search,visibility])} rows={visibleProducts} render={pageRows => <div className="staff-table-scroll"><table className="admin-table">
            <thead>
              <tr>
                <th>Chọn</th>
                <th>Tên sản phẩm</th>
                <th>Danh mục</th>
                <th>Giá</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>

            <tbody>
              {pageRows.map((product) => (
                <tr key={product.id}>
                  <td><input type="checkbox" aria-label={`Chọn ${product.name}`} checked={selectedIds.includes(product.id)} disabled={saving||(!selectedIds.includes(product.id)&&selectedIds.length>=50)} onChange={e=>{const checked=e.target.checked;setSelectedIds(old=>checked?[...old,product.id]:old.filter(id=>id!==product.id));}}/></td>
                  <td>
                    <strong>{product.name}</strong>
                    <div className="muted">
                      {product.slug}
                    </div>
                    {product.publishAtUtc && <div className="muted">Mở bán từ {new Date(product.publishAtUtc).toLocaleString()}</div>}
                    <div className="muted">{[product.gameDetails?.system, product.platform, product.region, product.edition].filter(Boolean).join(" · ")}</div>
                    <div className="muted">Thông tin game: {metadataCompleteness(product)}/8</div>
                  </td>

                  <td>{product.category}</td>

                  <td>{vnd(product.price)}</td>

                  <td>
                    <span
                      style={{
                        color: product.isActive
                          ? "#16a34a"
                          : "#6b7280",
                        fontWeight: 600,
                      }}
                    >
                      {product.isActive
                        ? (product.publishAtUtc && Date.parse(product.publishAtUtc)>Date.now() ? "Chờ mở bán" : "Đang mở bán")
                        : "Đã ẩn"}
                    </span>
                  </td>

                  <td>
                    <div className="row">
                      <button
                        className="btn btn-secondary"
                        disabled={saving}
                        onClick={() => openEditForm(product)}
                      >
                        Sửa
                      </button>

                      <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => openCloneForm(product)}>Nhân bản</button>
                      <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setHistoryProduct(product)}>Lịch sử</button>
                      <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setPreorderProduct(product)}>Đơn đặt trước</button>
                      <button
                        className="btn btn-secondary"
                        disabled={saving}
                        onClick={() =>
                          void toggleProductVisibility(product)
                        }
                      >
                        {product.isActive ? "Ẩn" : "Mở bán"}
                      </button>

                      <button
                        className="btn btn-danger"
                        disabled={saving}
                        onClick={() =>
                          void handleDelete(product)
                        }
                      >
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>} />
        )}
      </div>
    </div>
  );
}
