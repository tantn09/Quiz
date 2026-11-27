"use client";

import { useErrorToast } from "@/components/ui/toast";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, BookOpenCheck, ClipboardCheck, GraduationCap, Plus, UserCheck, Users } from "lucide-react";
import { DashboardContent, DashboardLoading } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { useLocale, useTranslation } from "@/lib/i18n";

type SharedMetrics = { students: number; quizzes: number; openQuizzes: number; submitted: number; needsReview: number };
type Overview = {
  submissionsByDay: { date: string; count: number }[];
} & (
  | { role: "admin"; metrics: SharedMetrics & { teachers: number; pendingTeachers: number } }
  | { role: "teacher"; metrics: SharedMetrics & { pendingRequests: number } }
);

export function DashboardOverview({ admin }: { admin: boolean }) {
  const t = useTranslation();
  const showError = useErrorToast();
  const locale = useLocale() === "en" ? "en-US" : "vi-VN";
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const root = admin ? "/admin" : "/teacher";
  const number = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", timeZone: "UTC" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard/overview", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: Overview = await response.json();
        if (!controller.signal.aborted) setOverview(data);
      })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); showError(t("Không tải được số liệu tổng quan.")); } });
    return () => controller.abort();
  }, [showError, t]);

  const metrics = overview ? [
    ...(overview.role === "admin" ? [
      { label: "Giáo viên", value: overview.metrics.teachers, icon: GraduationCap },
      { label: "Giáo viên chờ duyệt", value: overview.metrics.pendingTeachers, icon: UserCheck },
    ] : []),
    { label: "Hồ sơ học sinh", value: overview.metrics.students, icon: Users },
    { label: "Bài kiểm tra", value: overview.metrics.quizzes, icon: BookOpenCheck, open: overview.metrics.openQuizzes },
    { label: "Lượt đã nộp", value: overview.metrics.submitted, icon: BarChart3 },
    { label: "Bài cần chấm", value: overview.metrics.needsReview, icon: ClipboardCheck },
    ...(overview.role === "teacher" ? [{ label: "Yêu cầu làm bài chờ duyệt", value: overview.metrics.pendingRequests, icon: UserCheck }] : []),
  ] : [];
  const peak = Math.max(1, ...(overview?.submissionsByDay.map(({ count }) => count) ?? []));
  const weeklyTotal = overview?.submissionsByDay.reduce((total, point) => total + point.count, 0) ?? 0;
  const today = overview?.submissionsByDay.at(-1)?.date;
  const resultsLink = { href: root + "/results", label: "Xem kết quả", icon: BarChart3 };
  const links = admin ? [
    { href: "/admin/quiz", label: "Bài kiểm tra", icon: BookOpenCheck },
    resultsLink,
    { href: "/admin/teachers?status=pending", label: "Giáo viên chờ duyệt", icon: UserCheck },
  ] : [
    { href: "/teacher/quiz/new", label: "Tạo bài kiểm tra mới", icon: Plus },
    resultsLink,
    { href: "/teacher/classes", label: "Quản lý lớp học", icon: Users },
  ];

  if (!overview && !failed) return <DashboardLoading />;

  return <DashboardContent>
    <PageHeader title={t("Tổng quan")} />
    <div className={`mt-6 grid gap-4 ${overview ? "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}`}>
      {overview && <Card>
        <h2 className="text-lg font-bold">{t("Lượt nộp bài trong 7 ngày")}</h2>
        <p className="mt-2 text-4xl font-bold tabular-nums text-brand">{number.format(weeklyTotal)}</p>
        {weeklyTotal === 0 && <p className="mt-2 text-sm text-content-muted">{t("Chưa có lượt nộp trong 7 ngày qua.")}</p>}
        <ul className="mt-5 grid grid-cols-7 gap-1.5 text-center sm:gap-3">
          {overview.submissionsByDay.map((point) => <li key={point.date} className="min-w-0">
            <p className="mb-1 break-words text-xs font-semibold tabular-nums sm:text-sm">{number.format(point.count)}</p>
            <div className="mx-auto flex h-24 max-w-12 items-end rounded-lg bg-surface-subtle sm:h-32" aria-hidden="true">
              <div className={`w-full rounded-lg ${point.date === today ? "bg-brand" : "bg-brand/45"}`} style={{ height: (point.count / peak) * 100 + "%" }} />
            </div>
            <time dateTime={point.date} className={`mt-2 block text-xs ${point.date === today ? "font-bold text-brand" : "text-content-muted"}`}>{date.format(new Date(point.date + "T00:00:00Z"))}</time>
          </li>)}
        </ul>
      </Card>}
      <Card>
        <h2 className="text-lg font-bold">{t("Truy cập nhanh")}</h2>
        <div className="mt-4 grid gap-2 md:grid-cols-3 xl:grid-cols-1">
          {links.map(({ href, label, icon: Icon }) => (
            <Button key={href} asChild variant="outline" className="h-full min-h-14 justify-start whitespace-normal px-3 text-left">
              <Link href={href}>
                <span className="shrink-0 rounded-lg bg-surface-accent p-2 text-brand"><Icon size={18} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">{t(label)}</span>
                <ArrowRight size={16} className="shrink-0 text-content-muted" aria-hidden="true" />
              </Link>
            </Button>
          ))}
        </div>
      </Card>
    </div>
    {overview && <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(({ label, value, icon: Icon, open }) => <Card key={label} className="flex items-start gap-3">
          <span className={`shrink-0 rounded-xl p-2.5 ${Icon === UserCheck || Icon === ClipboardCheck ? "ds-warning" : Icon === BarChart3 ? "ds-success" : "bg-surface-accent text-brand"}`}><Icon size={20} aria-hidden="true" /></span>
          <div className="min-w-0"><h2 className="text-sm font-medium text-content-muted">{t(label)}</h2><p className="mt-1 text-2xl font-bold tabular-nums">{number.format(value)}</p>
            {open !== undefined && <p className="mt-1 text-xs text-content-muted">{t("Đang mở")} · {number.format(open)}</p>}
          </div>
        </Card>)}
      </div>}
  </DashboardContent>;
}
