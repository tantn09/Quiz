import { useTranslation } from "@/lib/i18n";
import { apiFetch, reportApiError } from "@/lib/api-request";
import { useErrorToast } from "@/components/ui/toast";
import { useEffect, useState } from "react";
import { promptImages, type PromptDocument } from "@/lib/prompt-document";
import type { QuestionDraft } from "./quiz-controls";

export type SavedDraft = { savedAt: number; title: string; description: string; promptDocument: PromptDocument; duration: number; expiresAt: string; subject: string; assignedClassId?: string; gradeLevel: string; questions: QuestionDraft[] };
const DRAFT_TTL = 30 * 24 * 60 * 60 * 1000;

type DraftOptions = Omit<SavedDraft, "savedAt"> & {
  mode: "list" | "create" | "view" | "edit";
  quizId?: string;
  formOpen: boolean;
  draftOwner?: string;
};

export function useQuizDraft({ mode, quizId, formOpen, draftOwner, title, description, promptDocument, duration, expiresAt, subject, assignedClassId, gradeLevel, questions }: DraftOptions) {
  const showError = useErrorToast();
  const t = useTranslation();
  const [draftCandidate, setDraftCandidate] = useState<SavedDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState("");
  const draftKey = draftOwner && (mode === "create" || mode === "edit" && quizId) ? `quiz-draft:${draftOwner}:${mode === "create" ? "new" : quizId}` : null;
  useEffect(() => {
    if (!draftKey || !formOpen) return;
    setDraftReady(false);
    try {
      if (mode === "create" && sessionStorage.getItem("quiz-import-override")) { sessionStorage.removeItem("quiz-import-override"); localStorage.removeItem(draftKey); setDraftReady(true); return; }
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as SavedDraft;
        if (draft.savedAt > Date.now() - DRAFT_TTL && Array.isArray(draft.questions) && draft.promptDocument?.type === "doc") setDraftCandidate(draft);
        else localStorage.removeItem(draftKey);
      }
    } catch { localStorage.removeItem(draftKey); }
    setDraftReady(true);
  }, [draftKey, formOpen]);
  useEffect(() => {
    if (!draftKey || !formOpen || !draftReady || draftCandidate) return;
    const draft: SavedDraft = { savedAt: Date.now(), title, description, promptDocument, duration, expiresAt, subject, assignedClassId, gradeLevel, questions };
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft));
        setDraftStatus("Đã lưu bản nháp");
        if (promptImages(promptDocument).length) void apiFetch("/api/teacher/assets/reserve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: promptImages(promptDocument) }) }).catch((error) => reportApiError(error, "Đã lưu bản nháp, nhưng chưa giữ được ảnh tạm.", t, showError));
      } catch { setDraftStatus("Không lưu được bản nháp trên trình duyệt."); }
    }, 800);
    return () => clearTimeout(timer);
  }, [draftKey, formOpen, draftReady, draftCandidate, title, description, promptDocument, duration, expiresAt, subject, assignedClassId, gradeLevel, questions]);
  useEffect(() => {
    if (!draftKey || !formOpen || !draftReady || draftCandidate) return;
    const flush = () => { try { localStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), title, description, promptDocument, duration, expiresAt, subject, assignedClassId, gradeLevel, questions } satisfies SavedDraft)); } catch { /* The visible status reports quota errors during autosave. */ } };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [draftKey, formOpen, draftReady, draftCandidate, title, description, promptDocument, duration, expiresAt, subject, assignedClassId, gradeLevel, questions]);
  function discardDraft() { if (draftKey) localStorage.removeItem(draftKey); setDraftCandidate(null); setDraftStatus(""); }
  return { draftKey, draftCandidate, draftReady, draftStatus, setDraftCandidate, setDraftStatus, discardDraft };
}
