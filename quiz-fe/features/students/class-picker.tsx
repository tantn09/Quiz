"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/modal";
import { apiFetch, ApiError } from "@/lib/api-request";
import { useTranslation } from "@/lib/i18n";

export type Classroom = { id: string; name: string; studentCount: number; school: string | null; createdAt: string | null };
const createClassOption = "new-class";

export function ClassNameForm({ onCreated, onCancel, suffix = "", classroom }: { onCreated: (classroom: Classroom) => void; onCancel: () => void; suffix?: string; classroom?: Classroom }) {
  const t = useTranslation();
  const [name, setName] = useState(classroom?.name ?? "");
  const [school, setSchool] = useState(classroom?.school ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function create() {
    if (!name.trim() || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/teacher/classes" + (classroom ? "/" + classroom.id : "") + suffix, {
        method: classroom ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, school }), signal: controller.signal,
      });
      const saved = (await response.json()).classroom;
      if (!controller.signal.aborted) onCreated({ ...saved, studentCount: saved.studentCount ?? classroom?.studentCount ?? 0 });
    } catch (error) {
      if (!controller.signal.aborted) setError(t(error instanceof ApiError && error.status === 409 ? "Tên lớp đã tồn tại." : classroom ? "Không lưu được lớp học." : "Không tạo được lớp học."));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="space-y-3">
    <label className="block text-sm font-medium">{t("Tên lớp")}<Input className="mt-2" value={name} maxLength={80} disabled={busy} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); void create(); }
    }} /></label>
    <label className="block text-sm font-medium">{t("Trường")}<Input className="mt-2" value={school} maxLength={200} disabled={busy} onChange={(event) => setSchool(event.target.value)} onKeyDown={(event) => {
      if (event.key === "Enter") { event.preventDefault(); void create(); }
    }} /></label>
    {!classroom && <p className="text-sm text-content-muted">{t("Để trống để dùng nơi công tác trong hồ sơ.")}</p>}
    {error && <p role="alert" className="text-sm text-error">{error}</p>}
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={onCancel}>{t("Hủy")}</Button>
      <Button type="button" disabled={busy || !name.trim()} onClick={() => void create()}>{t(busy ? "Đang lưu…" : classroom ? "Lưu thông tin" : "Tạo lớp")}</Button>
    </div>
  </div>;
}

export function ClassPicker({ value, onChange, teacherId, label, invalid, createInModal = false }: { value: string; onChange: (id: string) => void; teacherId?: string; label: string; invalid?: boolean; createInModal?: boolean }) {
  const t = useTranslation();
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const suffix = teacherId ? "?teacherId=" + encodeURIComponent(teacherId) : "";
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void apiFetch("/api/teacher/classes" + suffix, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!controller.signal.aborted) setClasses(data.classes);
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [suffix]);
  const createForm = creating &&
    <ClassNameForm suffix={suffix} onCancel={() => setCreating(false)} onCreated={(classroom) => {
      setClasses((current) => [...current, classroom]);
      onChange(classroom.id);
      setCreating(false);
    }} />;
  return <div className="space-y-2">
    <p className="text-sm font-medium">{label} <span aria-hidden="true">*</span></p>
    <Select ariaLabel={label} required invalid={invalid} disabled={loading || failed} value={value} onValueChange={(id) => {
      if (id === createClassOption) setCreating(true);
      else { onChange(id); setCreating(false); }
    }} options={[
      { value: "", label: t(loading ? "Đang tải chi tiết…" : "Chọn lớp") },
      ...classes.map(({ id, name }) => ({ value: id, label: name })),
      { value: createClassOption, label: t("Tạo lớp mới…") },
    ]} />
    {failed && <p role="alert" className="text-sm text-error">{t("Không tải được danh sách lớp.")}</p>}
    {!loading && !failed && value && !classes.some(({ id }) => id === value) && <p role="alert" className="text-sm text-error">{t("Lớp không còn khả dụng. Hãy chọn lớp khác.")}</p>}
    {creating && (createInModal
      ? <Modal portal title={t("Tạo lớp")} closeLabel={t("Đóng")} onClose={() => setCreating(false)}>{createForm}</Modal>
      : <div className="rounded-xl border border-line bg-surface-subtle p-4">{createForm}</div>)}
  </div>;
}
