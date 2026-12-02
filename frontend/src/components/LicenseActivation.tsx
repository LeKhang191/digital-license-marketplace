import { useEffect, useState } from "react";
import type { ActivationRequest, ActivationState, LicensePolicy, StaffActivation } from "../api/types";
import { changeMyActivation, getMyActivation, getStaffActivation, setupMockActivation } from "../api/licenses";
import { activationStatusLabel, policyRows } from "../pages/licensePolicy";

export function LicensePolicySummary({policy}: {policy?: LicensePolicy | null}) {
  const rows = policyRows(policy);
  if (!rows.length) return null;
  return <div>{rows.map(([label, value]) => <p key={label}>{label}: {value}</p>)}</div>;
}

function StateSummary({state}: {state: ActivationState}) {
  if (state.mode === "EXTERNAL") return <p>Trạng thái kích hoạt: Chưa xác minh từ nhà phát hành.</p>;
  if (state.mode === "MOCK_UNCONFIGURED") return <p><strong>License mô phỏng — chưa cấu hình kích hoạt.</strong></p>;
  return <>
    <p><strong>License mô phỏng — chỉ dùng kiểm thử</strong></p>
    <p>Trạng thái: {activationStatusLabel(state.activationStatus)}</p>
    <p>Lần nhận bản quyền: {state.redeemCount ?? "—"}/{state.redeemLimit ?? "—"}</p>
    <p>Số lần kích hoạt: {state.activationCount ?? "—"}/{state.activationLimit ?? "—"}</p>
    <p>Thiết bị hoạt động: {state.activeDeviceCount ?? "—"}/{state.deviceLimit ?? "—"}</p>
    <p>Đổi thiết bị: {state.allowTransfer ? "Cho phép" : "Không cho phép"}</p>
    <p>Hạn bản quyền: {state.expiresAtUtc ? new Date(state.expiresAtUtc).toLocaleString("vi-VN") : "Không giới hạn thời hạn"}</p>
    {!state.canManage && <p className="muted">Không thể thay đổi kích hoạt ở trạng thái hiện tại.</p>}
  </>;
}

function History({state}: {state: ActivationState}) {
  if (!state.history?.length) return null;
  return <details><summary>Lịch sử kích hoạt mô phỏng ({state.history.length})</summary>
    <ul>{state.history.map(e => <li key={e.requestId}>{e.action === "ACTIVATE" ? "Kích hoạt" : e.action === "TRANSFER" ? "Đổi thiết bị" : "Hủy kích hoạt"}{e.deviceName ? ` · ${e.deviceName}` : ""} · {new Date(e.atUtc).toLocaleString("vi-VN")}</li>)}</ul>
  </details>;
}

export function CustomerActivation({id, policy, revealed}: {id: string; policy?: LicensePolicy | null; revealed: boolean}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ActivationState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [previous, setPrevious] = useState("");
  const [existingDevice, setExistingDevice] = useState("");
  const [pending, setPending] = useState<ActivationRequest | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState(null); setError(""); setBusy(true);
    getMyActivation(id).then(s => {if (!cancelled) setState(s);})
      .catch(e => {if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được bản quyền.");})
      .finally(() => {if (!cancelled) setBusy(false);});
    return () => { cancelled = true; };
  }, [id, open]);

  async function submit(request: ActivationRequest) {
    if (busy) return;
    setBusy(true); setError(""); setPending(request);
    try {
      const result = await changeMyActivation(id, request);
      setState(result); setName(""); setPrevious(""); setExistingDevice(""); setPending(null);
    } catch (e) {
      // Retain request ID on failure; refreshing or retrying never creates a new device ID for the same action.
      setError(e instanceof Error ? e.message : "Không thể cập nhật kích hoạt.");
    } finally { setBusy(false); }
  }
  function activate() {
    if (!name.trim() || pending || busy) return;
    void submit({requestId: crypto.randomUUID(), action: previous ? "TRANSFER" : "ACTIVATE", deviceId: existingDevice || crypto.randomUUID(), deviceName: name.trim(), ...(previous ? {previousDeviceId: previous} : {})});
  }
  async function refresh() {
    if (busy) return;
    setBusy(true); setError("");
    try { setState(await getMyActivation(id)); setPending(null); setPrevious(""); setExistingDevice(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Không tải được bản quyền."); }
    finally { setBusy(false); }
  }
  return <div>
    <LicensePolicySummary policy={policy}/>
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setOpen(v => !v)}>{open ? "Ẩn thông tin kích hoạt" : "Thông tin kích hoạt"}</button>
    {open && <div>
      {busy && <p role="status">Đang tải...</p>}
      {error && <p role="alert">{error}</p>}
      {state && <StateSummary state={state}/>}
      {state?.mode === "MOCK_MANAGED" && <>
        {!revealed && <p>Hãy xem key trước khi kích hoạt mô phỏng.</p>}
        <ul>{state.devices?.map(d => <li key={d.id}>{d.name} {state.canManage && revealed && <button type="button" className="btn btn-secondary" disabled={busy || Boolean(pending)} onClick={() => void submit({requestId: crypto.randomUUID(), action: "DEACTIVATE", deviceId: d.id})}>Hủy kích hoạt</button>}</li>)}</ul>
        {state.canManage && revealed && state.activationStatus !== "EXPIRED" && (state.activationCount ?? 0) < (state.activationLimit ?? 0) && <div>
          {state.allowTransfer && !!state.devices?.length && <label>Thiết bị cần chuyển<select value={previous} disabled={busy || !!pending} onChange={e => setPrevious(e.target.value)}><option value="">Không chuyển, thêm thiết bị</option>{state.devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
          {!!state.knownDevices?.some(d => !state.devices?.some(active => active.id === d.id)) && <label>Thiết bị đã dùng<select value={existingDevice} disabled={busy || !!pending} onChange={e => {setExistingDevice(e.target.value); setName(state.knownDevices?.find(d => d.id === e.target.value)?.name ?? "");}}><option value="">Thiết bị mới</option>{state.knownDevices?.filter(d => !state.devices?.some(active => active.id === d.id)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
          <label>Tên thiết bị<input value={name} maxLength={80} disabled={busy || !!pending} onChange={e => setName(e.target.value)} placeholder="Ví dụ: Laptop mới"/></label>
          <button type="button" className="btn" disabled={busy || !!pending || !name.trim() || (!previous && (state.activeDeviceCount ?? 0) >= (state.deviceLimit ?? 0)) || (!state.allowTransfer && !existingDevice && (state.knownDevices?.length ?? 0) >= (state.deviceLimit ?? 0))} onClick={activate}>{previous ? "Đổi thiết bị" : "Kích hoạt thiết bị"}</button>
        </div>}
        <History state={state}/>
      </>}
      {pending && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void submit(pending)}>Thử lại yêu cầu</button>}
      {(error || state?.mode === "MOCK_MANAGED") && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void refresh()}>Cập nhật trạng thái</button>}
    </div>}
  </div>;
}

export function CoordinatorActivation({id}: {id: string}) {
  const [result, setResult] = useState<StaffActivation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(5);
  const [deviceLimit, setDeviceLimit] = useState(2);
  const [allowTransfer, setAllowTransfer] = useState(true);
  const [validity, setValidity] = useState("");
  useEffect(() => {
    let cancelled = false;
    setResult(null); setBusy(true); setError("");
    getStaffActivation(id).then(r => {if (!cancelled) setResult(r);})
      .catch(e => {if (!cancelled) setError(e instanceof Error ? e.message : "Không tải được thông tin.");})
      .finally(() => {if (!cancelled) setBusy(false);});
    return () => {cancelled = true;};
  }, [id]);
  async function setup() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await setupMockActivation(id, {activationLimit: limit, deviceLimit, allowTransfer, validityDays: validity === "" ? null : Number(validity)});
      setResult(await getStaffActivation(id));
    } catch (e) {setError(e instanceof Error ? e.message : "Không thể cấu hình.");}
    finally {setBusy(false);}
  }
  return <div>
    {busy && <p>Đang tải...</p>}
    {error && <p role="alert">{error}</p>}
    {result && <><StateSummary state={result.activation}/><History state={result.activation}/></>}
    {result?.canConfigureMock && <form onSubmit={e => {e.preventDefault(); void setup();}}>
      <p><strong>Cấu hình license mô phỏng</strong> — chỉ dùng với key kiểm thử đã bàn giao.</p>
      <label>Giới hạn kích hoạt<input type="number" min={1} max={100} step={1} required value={limit} onChange={e => setLimit(Number(e.target.value))}/></label>
      <label>Giới hạn thiết bị<input type="number" min={1} max={Math.min(10, limit)} step={1} required value={deviceLimit} onChange={e => setDeviceLimit(Number(e.target.value))}/></label>
      <label>Thời hạn mô phỏng (ngày)<input type="number" min={1} max={3650} step={1} value={validity} placeholder="Không giới hạn" onChange={e => setValidity(e.target.value)}/></label>
      <label><input type="checkbox" checked={allowTransfer} onChange={e => setAllowTransfer(e.target.checked)}/> Cho phép đổi thiết bị</label>
      <button className="btn" disabled={busy}>Bắt đầu mô phỏng</button>
    </form>}
  </div>;
}
