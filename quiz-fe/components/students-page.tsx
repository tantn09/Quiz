"use client";

import { IconButton } from "@/components/ui/icon-button";
import { Pencil, Trash2 } from "lucide-react";
import { useErrorToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/field";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ClassNameForm, type Classroom } from "@/features/students/class-picker";
import { StudentForm, StudentImport, type Student } from "@/features/students/student-forms";
import { DashboardContent, DashboardLoading } from "@/components/dashboard-shell";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/select";
import { Table } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Modal } from "@/components/modal";
import { useLocale, useTranslation } from "@/lib/i18n";

const blank = { id: "", name: "", className: "", classId: "" };
const endpoint = "/api/teacher/students";
type Teacher = { id: string; displayName: string; username: string };

export default function StudentsPage({ admin }: { admin: boolean }) {
  const t = useTranslation();
  const locale = useLocale() === "en" ? "en-US" : "vi-VN";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });
  const showError = useErrorToast();
  const searchRef = useRef<HTMLInputElement>(null);
  const [teachersLoading, setTeachersLoading] = useState(admin);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherId, setTeacherId] = useState("");
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [classForm, setClassForm] = useState<Classroom | "new" | null>(null);
  const [classToDelete, setClassToDelete] = useState<Classroom | null>(null);
  const [classDeleteError, setClassDeleteError] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [draft, setDraft] = useState<Student | null>(null);
  const [remove, setRemove] = useState<Student | null>(null);
  const [search, setSearch] = useState("");
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">(admin ? "ready" : "loading");

  const teacher = teachers.find((item) => item.id === teacherId);
  const suffix = admin && teacherId && teacherId !== "self" ? "?teacherId=" + encodeURIComponent(teacherId) : "";
  const canManage = !admin || Boolean(teacher) || teacherId === "self";
  const teacherName = teacher?.displayName;

  async function load(signal?: AbortSignal) {
    try {
      const [studentResponse, classResponse] = await Promise.all([
        fetch(endpoint + suffix, { cache: "no-store", signal }),
        fetch("/api/teacher/classes" + suffix, { cache: "no-store", signal }),
      ]);
      if (!studentResponse.ok || !classResponse.ok) throw new Error();
      const [roster, catalog] = await Promise.all([studentResponse.json(), classResponse.json()]);
      if (!signal?.aborted) { setStudents(roster.students); setClasses(catalog.classes); setLoadState("ready"); }
    } catch {
      if (signal?.aborted) return;
      setLoadState("error");
      showError(t("Không tải được danh sách học sinh."));
    }
  }

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    fetch("/api/admin/teachers", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) setTeachers(data.teachers);
    }).catch(() => {
      if (!controller.signal.aborted) showError(t("Không tải được danh sách giáo viên."));
    }).finally(() => { if (!controller.signal.aborted) setTeachersLoading(false); });
    return () => controller.abort();
  }, [admin, showError, t]);

  useEffect(() => {
    if (admin && !teacherId) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [admin, teacherId]);

  async function save(event?: FormEvent, names?: string[]) {
    event?.preventDefault();
    if (!canManage || busy || (!draft && !remove)) return;
    setBusy(true);
    try {
      const id = remove?.id ?? draft?.id;
      const response = await fetch(endpoint + (id ? "/" + id : "") + suffix, {
        method: remove ? "DELETE" : id ? "PUT" : "POST",
        headers: draft && !remove ? { "content-type": "application/json" } : undefined,
        body: draft && !remove ? JSON.stringify(names ? { names, classId: draft.classId } : { name: draft.name, classId: draft.classId }) : undefined,
      });
      if (response.status === 409) { showError(t("Họ tên bị trùng trong lớp.")); return; }
      if (!response.ok) throw new Error();
      setNotice(t("Đã cập nhật danh sách học sinh."));
      await load();
      setDraft(null);
      setRemove(null);
      if (remove) requestAnimationFrame(() => searchRef.current?.focus());
    } catch { showError(t("Không cập nhật được danh sách học sinh.")); }
    finally { setBusy(false); }
  }

  const activeClass = classes.find((item) => item.id === classId);
  const visible = students.filter((item) => item.classId === activeClass?.id && item.name.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")));

  function openStudent(student: Student) {
    setDraft(student);
  }

  function openClass(id: string) {
    setClassId(id);
    setSearch("");
  }

  async function deleteClass() {
    if (!classToDelete || busy) return;
    setBusy(true);
    setClassDeleteError("");
    try {
      const response = await fetch("/api/teacher/classes/" + classToDelete.id + suffix, { method: "DELETE" });
      if (response.status === 409) {
        setClassDeleteError(t("Không thể xóa lớp đã có hồ sơ học sinh hoặc bài kiểm tra."));
        return;
      }
      if (!response.ok) throw new Error();
      setClasses((current) => current.filter(({ id }) => id !== classToDelete.id));
      setClassToDelete(null);
      if (classId === classToDelete.id) openClass("");
    } catch {
      setClassDeleteError(t("Không xóa được lớp học."));
    } finally {
      setBusy(false);
    }
  }

  if (teachersLoading || loadState === "loading") return <DashboardLoading />;

  return <DashboardContent>
    <PageHeader title={activeClass?.name ?? t("Lớp học")} action={
      <div className="flex flex-wrap gap-2">
        {activeClass ? <>
          <Button type="button" variant="outline" disabled={busy} onClick={() => { setClassId(""); setSearch(""); }}>{t("Tất cả lớp")}</Button>
          <Button type="button" disabled={busy} onClick={() => openStudent({ ...blank, classId: activeClass.id, className: activeClass.name })}>{t("Thêm học sinh")}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setImportOpen(true)}>{t("Nhập Excel")}</Button>
        </> : <Button type="button" disabled={!canManage || busy} onClick={() => setClassForm("new")}>{t("Tạo lớp")}</Button>}
      </div>
    } />
    {notice && <Alert tone="success" className="mt-4">{notice}</Alert>}
    {activeClass && <dl className="mt-5 grid gap-3 rounded-xl border border-line/60 bg-surface p-4 text-sm sm:grid-cols-3">
      <div><dt className="text-content-muted">{t("Trường")}</dt><dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{activeClass.school || "—"}</dd></div>
      <div><dt className="text-content-muted">{t("Ngày tạo")}</dt><dd className="mt-1 font-semibold">{activeClass.createdAt ? <time dateTime={activeClass.createdAt}>{date.format(new Date(activeClass.createdAt))}</time> : "—"}</dd></div>
      <div><dt className="text-content-muted">{t("Số học sinh")}</dt><dd className="mt-1 font-semibold tabular-nums">{activeClass.studentCount}</dd></div>
    </dl>}
    <section className={`mt-7 min-w-0 ${activeClass ? "rounded-2xl border border-line bg-surface p-5 sm:p-6" : ""}`}>
      <div className="flex flex-col gap-3 sm:flex-row">
        {admin && <Select value={teacherId} onValueChange={(id) => {
          setTeacherId(id); setClassId(""); setClasses([]); setStudents([]); setNotice("");
          setLoadState(id ? "loading" : "ready");
        }} disabled={busy} ariaLabel={t("Giáo viên")} options={[{ value: "", label: t("Chọn giáo viên") }, { value: "self", label: t("Lớp của tôi") }, ...teachers.map((item) => ({ value: item.id, label: item.displayName + " · " + item.username }))]} className="sm:w-56" />}
        {activeClass && <Input ref={searchRef} type="search" aria-label={t("Tìm theo họ tên")} placeholder={t("Tìm theo họ tên")} className="min-w-0 flex-1 rounded-xl px-4 py-3" value={search} onChange={(event) => setSearch(event.target.value)} />}
      </div>
      {!canManage && <p className="mt-5 text-sm text-content-muted">{t(teachers.length ? "Chọn giáo viên để quản lý danh sách theo lớp." : "Chưa có giáo viên để chọn.")}</p>}
      {canManage && loadState === "error" && <p className="mt-4 text-sm text-error">{t("Không tải được danh sách lớp.")}</p>}
      {canManage && !activeClass && loadState === "ready" && <div className="mt-5 overflow-hidden rounded-xl border border-line/60 bg-surface">
        <Table aria-label={t("Lớp học")} className="min-w-[38rem] [&>thead]:border-line/60">
          <thead><tr>
            <th scope="col">{t("Tên lớp")}</th>
            <th scope="col">{t("Trường")}</th>
            <th scope="col">{t("Ngày tạo")}</th>
            <th scope="col">{t("Số học sinh")}</th>
            <th scope="col" className="w-px text-right">{t("Thao tác")}</th>
          </tr></thead>
          <tbody>
            {classes.map((classroom) => <tr key={classroom.id} className="cursor-pointer border-b border-line/50 last:border-b-0 hover:bg-surface-subtle" onClick={(event) => {
              if (event.target instanceof Element && !event.target.closest("button")) openClass(classroom.id);
            }}>
              <th scope="row" className="py-2 font-medium [overflow-wrap:anywhere]">
                <Button type="button" variant="ghost" size="sm" className="max-w-full justify-start whitespace-normal px-0 text-left text-brand shadow-none" onClick={() => openClass(classroom.id)}>{classroom.name}</Button>
              </th>
              <td className="py-3 [overflow-wrap:anywhere]">{classroom.school || "—"}</td>
              <td className="whitespace-nowrap py-3">{classroom.createdAt ? <time dateTime={classroom.createdAt}>{date.format(new Date(classroom.createdAt))}</time> : "—"}</td>
              <td className="py-4 tabular-nums">{classroom.studentCount}</td>
              <td className="py-2 text-right">
                <div className="flex justify-end gap-1">
                  <IconButton icon={Pencil} label={t("Sửa lớp") + " " + classroom.name} title={t("Sửa")} type="button" disabled={busy} onClick={() => setClassForm(classroom)} />
                  <IconButton icon={Trash2} label={t("Xóa lớp") + " " + classroom.name} title={t("Xóa")} danger type="button" disabled={busy} onClick={() => { setClassToDelete(classroom); setClassDeleteError(""); }} />
                </div>
              </td>
            </tr>)}
            {!classes.length && <tr><td colSpan={5} className="py-10 text-center text-content-muted">{t("Chưa có lớp học.")}</td></tr>}
          </tbody>
        </Table>
      </div>}
      {activeClass && loadState === "ready" && <div className="mt-5">
        <Table>
          <thead><tr>
            <th scope="col">{t("Họ và tên")}</th>
            <th scope="col">{t("Lớp")}</th>
            <th scope="col" className="w-px">{t("Thao tác")}</th>
          </tr></thead>
          <tbody>
            {visible.map((item) => <tr key={item.id} className="border-b border-line last:border-b-0">
              <th scope="row" className="break-words py-4 text-left font-medium [overflow-wrap:anywhere]">{item.name}</th>
              <td className="py-4 [overflow-wrap:anywhere]">{item.className}</td>
              <td className="py-4"><div className="flex flex-col items-start gap-2 sm:flex-row">
                <IconButton icon={Pencil} label={t("Sửa") + " " + item.name} title={t("Sửa")} type="button" disabled={busy} onClick={() => openStudent(item)} />
                <IconButton icon={Trash2} label={t("Xóa") + " " + item.name} title={t("Xóa")} danger type="button" disabled={busy} onClick={() => { setRemove(item); }} />
              </div></td>
            </tr>)}
            {!visible.length && <tr><td colSpan={3} className="py-10 text-center text-content-muted" role="status">
              {t(activeClass.studentCount ? "Không tìm thấy học sinh phù hợp." : "Chưa có học sinh.")}
            </td></tr>}
          </tbody>
        </Table>
      </div>}
    </section>
    {classForm && <Modal title={t(classForm === "new" ? "Tạo lớp" : "Sửa lớp")} closeLabel={t("Đóng")} onClose={() => setClassForm(null)}>
      <ClassNameForm classroom={classForm === "new" ? undefined : classForm} suffix={suffix} onCancel={() => setClassForm(null)} onCreated={(classroom) => {
        setClassForm(null);
        if (classForm === "new") {
          setClasses((current) => [...current, classroom]);
          openClass(classroom.id);
        } else {
          setClasses((current) => current.map((item) => item.id === classroom.id ? classroom : item));
          setStudents((current) => current.map((item) => item.classId === classroom.id ? { ...item, className: classroom.name } : item));
        }
      }} />
    </Modal>}
    {classToDelete && <Modal title={t("Xóa lớp")} closeLabel={t("Đóng")} onClose={() => { if (!busy) setClassToDelete(null); }}>
      <p className="font-semibold">{classToDelete.name}</p>
      {classDeleteError && <Alert role="alert" tone="error" className="mt-3">{classDeleteError}</Alert>}
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => setClassToDelete(null)}>{t("Hủy")}</Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void deleteClass()}>{t("Xóa lớp")}</Button>
      </div>
    </Modal>}
    {draft && <StudentForm classes={classes} teacherName={teacherName} draft={draft} setDraft={setDraft} save={save} close={() => setDraft(null)} busy={busy} />}
    {remove && <Modal title={t("Xóa khỏi danh sách lớp")} closeLabel={t("Đóng")} onClose={() => !busy && setRemove(null)}>
      <p className="font-medium">{remove.name}</p><p className="mt-1 text-sm text-content-muted">{t("Lớp")} {remove.className}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => setRemove(null)}>{t("Hủy")}</Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void save()}>{t("Xóa học sinh")}</Button>
      </div>
    </Modal>}
    {importOpen && activeClass && <StudentImport endpoint={endpoint} suffix={suffix + (suffix ? "&" : "?") + "classId=" + encodeURIComponent(activeClass.id)} teacherName={teacherName} busy={busy} setBusy={setBusy} close={() => setImportOpen(false)} onImported={async (count) => {
      setNotice(t("Đã nhập {count} học sinh.").replace("{count}", String(count)));
      await load();
      setImportOpen(false);
    }} />}
  </DashboardContent>;
}
