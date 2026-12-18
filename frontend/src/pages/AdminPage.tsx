import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileText,
  FileUp,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { adminApi, authApi, syllabusApi } from "../api/client";
import PortalLoginLayout from "../components/PortalLoginLayout";
import { useAuth } from "../context/AuthContext";
import type {
  ConfidenceLevel,
  ExaminationAdmin,
  ExaminationAdminDetail,
  MatchOptions,
  QuestionAdmin,
  QuestionType,
  SubmissionAdminDetail,
  SubmissionAdminSummary,
  SyllabusBook,
} from "../types";

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: "Multiple Choice (MCQ)",
  fill_in_the_blanks: "Fill in the Blanks",
  match_the_following: "Match the Following",
  true_false: "True or False",
  short_answer: "Short Answer",
  long_answer: "Long Answer",
};

const STATUS_BADGES: Record<string, string> = {
  draft: "bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)] border-[var(--color-surface-border)]",
  processing: "bg-[var(--color-surface-blue)] text-[var(--color-text-primary)] border-[var(--color-accent-blue)]",
  ready_for_review: "bg-[var(--color-bg-cream)] text-[var(--color-text-primary)] border-[var(--color-accent-orange)]",
  approved: "bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] border-[var(--color-accent-purple)]",
  published: "bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] border-[var(--color-surface-border)]",
  failed: "bg-[var(--color-surface-pink)] text-[var(--color-text-primary)] border-[var(--color-accent-orange-dark)]",
};

const CONFIDENCE_BADGES: Record<ConfidenceLevel, string> = {
  high: "bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] border-[var(--color-surface-border)]",
  medium: "bg-[var(--color-bg-cream)] text-[var(--color-text-primary)] border-[var(--color-accent-orange)]",
  low: "bg-[var(--color-surface-pink)] text-[var(--color-text-primary)] border-[var(--color-accent-orange-dark)]",
  missing: "bg-[var(--color-surface-pink)] text-[var(--color-text-primary)] border-[var(--color-accent-orange-dark)]",
  manual: "bg-[var(--color-surface-blue)] text-[var(--color-text-primary)] border-[var(--color-accent-blue)]",
};

function formatDisplayValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "string") return val;
  if (typeof val === "object") {
    return Object.entries(val as Record<string, string>)
      .map(([k, v]) => `${k} → ${v}`)
      .join("; ");
  }
  return String(val);
}

function compareAnswers(
  questionType: QuestionType,
  selected: unknown,
  correct: unknown
): "correct" | "incorrect" | "unanswered" | "ungraded" {
  if (correct === null || correct === undefined || correct === "") {
    return "ungraded";
  }
  if (questionType === "short_answer" || questionType === "long_answer") {
    return "ungraded";
  }
  if (
    selected === null ||
    selected === undefined ||
    (typeof selected === "string" && selected.trim() === "")
  ) {
    return "unanswered";
  }

  if (questionType === "match_the_following") {
    if (typeof selected !== "object" || typeof correct !== "object") return "incorrect";
    const selObj = selected as Record<string, string>;
    const corObj = correct as Record<string, string>;
    const keys = Object.keys(corObj);
    if (keys.length === 0) return "ungraded";
    return keys.every(
      (k) => (selObj[k] || "").trim().toLowerCase() === (corObj[k] || "").trim().toLowerCase()
    )
      ? "correct"
      : "incorrect";
  }

  const normSelected = String(selected).trim().toLowerCase();
  const normCorrect = String(correct).trim().toLowerCase();
  return normSelected === normCorrect ? "correct" : "incorrect";
}

interface QuestionEditorCardProps {
  question: QuestionAdmin;
  onSave: (questionId: number, updates: Partial<QuestionAdmin>) => Promise<void>;
  onDelete: (questionId: number) => Promise<void>;
}

function QuestionEditorCard({ question, onSave, onDelete }: QuestionEditorCardProps) {
  const [questionNumber, setQuestionNumber] = useState(question.question_number);
  const [questionType, setQuestionType] = useState<QuestionType>(question.question_type);
  const [questionText, setQuestionText] = useState(question.question_text);
  const [marks, setMarks] = useState<number>(question.marks ?? 1);
  const [mcqOptionsText, setMcqOptionsText] = useState<string>(() =>
    Array.isArray(question.options) ? question.options.join("\n") : ""
  );
  const [matchLeftText, setMatchLeftText] = useState<string>(() => {
    const opts = question.options as MatchOptions | null;
    return opts && !Array.isArray(opts) && Array.isArray(opts.left) ? opts.left.join("\n") : "";
  });
  const [matchRightText, setMatchRightText] = useState<string>(() => {
    const opts = question.options as MatchOptions | null;
    return opts && !Array.isArray(opts) && Array.isArray(opts.right) ? opts.right.join("\n") : "";
  });
  const [correctAnswerText, setCorrectAnswerText] = useState<string>(() => {
    if (question.correct_answer === null || question.correct_answer === undefined) return "";
    if (typeof question.correct_answer === "string") return question.correct_answer;
    return JSON.stringify(question.correct_answer);
  });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const needsAttention =
    question.answer_confidence === "missing" || question.answer_confidence === "low";

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    try {
      let parsedOptions: unknown = null;
      if (questionType === "mcq") {
        parsedOptions = mcqOptionsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (questionType === "true_false") {
        parsedOptions = ["True", "False"];
      } else if (questionType === "match_the_following") {
        parsedOptions = {
          left: matchLeftText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          right: matchRightText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        };
      }

      let parsedCorrect: unknown = correctAnswerText.trim() || null;
      if (questionType === "match_the_following" && typeof parsedCorrect === "string") {
        try {
          parsedCorrect = JSON.parse(parsedCorrect);
        } catch {
          // keep string if not JSON
        }
      }

      await onSave(question.id, {
        question_number: questionNumber,
        question_type: questionType,
        question_text: questionText,
        options: parsedOptions as string[] | MatchOptions | null,
        correct_answer: parsedCorrect as string | Record<string, string> | null,
        answer_confidence: parsedCorrect ? "manual" : "missing",
        marks,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`bg-[var(--color-text-light)] rounded-[16px] border shadow-[var(--shadow-sm)] p-6 space-y-4 ${
        needsAttention ? "border-amber-300" : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-semibold text-slate-900">Q{questionNumber}</span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
              CONFIDENCE_BADGES[question.answer_confidence]
            }`}
          >
            Answer: {question.answer_confidence}
          </span>
          {needsAttention && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              Verify or enter answer
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {savedNotice && <span className="text-xs text-emerald-600 font-medium">Saved</span>}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save"}
          </button>
          <button
            type="button"
            onClick={() => onDelete(question.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>

      {question.extraction_notes && (
        <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
          Note: {question.extraction_notes}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Question #</label>
          <input
            type="number"
            min={1}
            value={questionNumber}
            onChange={(e) => setQuestionNumber(Number(e.target.value) || 1)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Question Type</label>
          <select
            value={questionType}
            onChange={(e) => setQuestionType(e.target.value as QuestionType)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Marks</label>
          <input
            type="number"
            min={0}
            step={0.5}
            value={marks}
            onChange={(e) => setMarks(Number(e.target.value) || 0)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">Question Text</label>
        <textarea
          rows={2}
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
        />
      </div>

      {questionType === "mcq" && (
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Options (one per line)
          </label>
          <textarea
            rows={4}
            value={mcqOptionsText}
            onChange={(e) => setMcqOptionsText(e.target.value)}
            placeholder={"Mumbai\nDelhi\nChennai\nBengaluru"}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
          />
        </div>
      )}

      {questionType === "match_the_following" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Left Column Items (one per line)
            </label>
            <textarea
              rows={3}
              value={matchLeftText}
              onChange={(e) => setMatchLeftText(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Right Column Items (one per line)
            </label>
            <textarea
              rows={3}
              value={matchRightText}
              onChange={(e) => setMatchRightText(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-slate-600 mb-1">
          Correct Answer{" "}
          {questionType === "match_the_following" ? '(JSON mapping e.g. {"A":"1"})' : ""}
        </label>
        {questionType === "true_false" ? (
          <select
            value={correctAnswerText}
            onChange={(e) => setCorrectAnswerText(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">-- Not set --</option>
            <option value="True">True</option>
            <option value="False">False</option>
          </select>
        ) : (
          <input
            type="text"
            value={correctAnswerText}
            onChange={(e) => setCorrectAnswerText(e.target.value)}
            placeholder="Enter verified correct answer (optional for open-ended questions)"
            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
        )}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { user, isLoading, setSession, logout } = useAuth();

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard state
  const [activeTab, setActiveTab] = useState<"exams" | "submissions" | "syllabus">("exams");
  const [exams, setExams] = useState<ExaminationAdmin[]>([]);
  const [syllabusBooks, setSyllabusBooks] = useState<SyllabusBook[]>([]);
  const [sylTitle, setSylTitle] = useState("");
  const [sylClass, setSylClass] = useState("Class 1");
  const [sylSubject, setSylSubject] = useState("Mathematics");
  const [sylSourceType, setSylSourceType] = useState("ncert");
  const [sylChapterNum, setSylChapterNum] = useState(1);
  const [sylChapterTitle, setSylChapterTitle] = useState("");
  const [sylFile, setSylFile] = useState<File | null>(null);
  const [sylUploading, setSylUploading] = useState(false);
  const [selectedExam, setSelectedExam] = useState<ExaminationAdminDetail | null>(null);
  const [examTitleEdit, setExamTitleEdit] = useState("");
  const [examInstructionsEdit, setExamInstructionsEdit] = useState("");

  // Upload & processing state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadStage, setUploadStage] = useState<"idle" | "uploading" | "processing">("idle");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const handleSelectUploadFile = (file: File | null) => {
    if (!file) {
      setUploadFile(null);
      return;
    }
    const allowed = [".pdf", ".png", ".jpg", ".jpeg"];
    const lowerName = file.name.toLowerCase();
    if (!allowed.some((ext) => lowerName.endsWith(ext))) {
      setActionError("Unsupported file format. Please upload a PDF, PNG, JPG, or JPEG file.");
      return;
    }
    setActionError(null);
    setUploadFile(file);
  };

  // Submissions state
  const [submissions, setSubmissions] = useState<SubmissionAdminSummary[]>([]);
  const [submissionFilterExamId, setSubmissionFilterExamId] = useState<string>("");
  const [selectedSubmission, setSelectedSubmission] = useState<SubmissionAdminDetail | null>(null);

  const loadExams = async () => {
    try {
      const list = await adminApi.listExaminations();
      setExams(list);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load examinations");
    }
  };

  const loadSubmissions = async (examIdStr = submissionFilterExamId) => {
    try {
      const idNum = examIdStr ? Number(examIdStr) : undefined;
      const list = await adminApi.listSubmissions(idNum);
      setSubmissions(list);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load submissions");
    }
  };

  const loadSyllabusBooks = async () => {
    try {
      const list = await syllabusApi.listBooks();
      setSyllabusBooks(list);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load syllabus books");
    }
  };

  useEffect(() => {
    if (user && user.role === "admin") {
      void loadExams();
      void loadSubmissions("");
      void loadSyllabusBooks();
    }
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await authApi.adminLogin(identifier, password);
      setSession(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid administrator credentials");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openExamReview = async (examId: number) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      const detail = await adminApi.getExamination(examId);
      setSelectedExam(detail);
      setExamTitleEdit(detail.title);
      setExamInstructionsEdit(detail.instructions || "");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load examination details");
    }
  };

  const handleUploadAndProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setActionError(null);
    setActionSuccess(null);
    setUploadStage("uploading");

    let createdExamId: number | null = null;
    try {
      const created = await adminApi.uploadDocument(uploadFile, uploadTitle);
      createdExamId = created.id;
      setUploadStage("processing");

      const processed = await adminApi.processDocument(created.id);
      setUploadFile(null);
      setUploadTitle("");
      await loadExams();
      setSelectedExam(processed);
      setExamTitleEdit(processed.title);
      setExamInstructionsEdit(processed.instructions || "");
      setActionSuccess(
        `Extracted ${processed.total_questions} questions. Please review and approve before publishing.`
      );
    } catch (err) {
      await loadExams();
      if (createdExamId) {
        await openExamReview(createdExamId);
      }
      setActionError(
        err instanceof Error
          ? err.message
          : "Document processing failed. You can add questions manually below."
      );
    } finally {
      setUploadStage("idle");
    }
  };

  const handleReprocess = async (examId: number) => {
    setActionError(null);
    setActionSuccess(null);
    setUploadStage("processing");
    try {
      const processed = await adminApi.processDocument(examId);
      await loadExams();
      setSelectedExam(processed);
      setExamTitleEdit(processed.title);
      setExamInstructionsEdit(processed.instructions || "");
      setActionSuccess(`Re-processed successfully: ${processed.total_questions} questions found.`);
    } catch (err) {
      await loadExams();
      setActionError(err instanceof Error ? err.message : "Re-processing failed");
    } finally {
      setUploadStage("idle");
    }
  };

  const handleSaveExamMeta = async () => {
    if (!selectedExam) return;
    setActionError(null);
    try {
      await adminApi.updateExamination(selectedExam.id, {
        title: examTitleEdit,
        instructions: examInstructionsEdit,
      });
      await openExamReview(selectedExam.id);
      await loadExams();
      setActionSuccess("Examination details updated.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update examination");
    }
  };

  const handleAddManualQuestion = async () => {
    if (!selectedExam) return;
    setActionError(null);
    const nextNum =
      selectedExam.questions.length > 0
        ? Math.max(...selectedExam.questions.map((q) => q.question_number)) + 1
        : 1;
    try {
      await adminApi.addQuestion(selectedExam.id, {
        question_number: nextNum,
        question_type: "mcq",
        question_text: "New Question",
        options: ["Option A", "Option B", "Option C", "Option D"],
        correct_answer: null,
        answer_confidence: "missing",
        marks: 1,
      });
      await openExamReview(selectedExam.id);
      await loadExams();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add question");
    }
  };

  const handleSaveQuestion = async (questionId: number, updates: Partial<QuestionAdmin>) => {
    setActionError(null);
    await adminApi.updateQuestion(questionId, updates);
    if (selectedExam) {
      await openExamReview(selectedExam.id);
      await loadExams();
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    setActionError(null);
    await adminApi.deleteQuestion(questionId);
    if (selectedExam) {
      await openExamReview(selectedExam.id);
      await loadExams();
    }
  };

  const handleApprove = async () => {
    if (!selectedExam) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await adminApi.approveExamination(selectedExam.id);
      await openExamReview(selectedExam.id);
      await loadExams();
      setActionSuccess("Examination approved. You can now publish it to students.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to approve examination");
    }
  };

  const handlePublish = async () => {
    if (!selectedExam) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await adminApi.publishExamination(selectedExam.id);
      await openExamReview(selectedExam.id);
      await loadExams();
      setActionSuccess("Examination is now published and visible on the student home page.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to publish examination");
    }
  };

  const handleDeleteExam = async (examId: number) => {
    setActionError(null);
    try {
      await adminApi.deleteExamination(examId);
      if (selectedExam?.id === examId) {
        setSelectedExam(null);
      }
      await loadExams();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete examination");
    }
  };

  const handleOpenSubmission = async (submissionId: number) => {
    setActionError(null);
    try {
      const detail = await adminApi.getSubmissionDetail(submissionId);
      setSelectedSubmission(detail);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load submission details");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <PortalLoginLayout
        portalName="System Admin Panel"
        badgeText="AI Document & Exam Studio"
        headline="Convert any question paper PDF or image into a live online exam."
        subtitle="Upload digital or scanned question papers, review AI-extracted questions and answer keys, publish exams, and inspect student submissions."
        accentBgClass="bg-[var(--color-bg-mint)]"
        accentTextClass="text-[var(--color-text-primary)]"
        icon={<Shield className="w-3.5 h-3.5" />}
        activePortal="admin"
        highlights={[
          {
            title: "PDF, OCR & AI Question Extraction",
            description: "Supports MCQs, Fill-in-the-blanks, Match the following, True/False, Short & Long answers.",
          },
          {
            title: "Interactive Question Review Studio",
            description: "Edit question text, verify answer confidence, adjust marks, and approve before publishing.",
          },
          {
            title: "Submission Audit & Syllabus Management",
            description: "Inspect every student's submitted answers alongside verified answer keys.",
          },
        ]}
      >
        {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Admin Email or Username
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@exam.edu"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              {authSubmitting ? "Signing In..." : "Sign In to Admin Panel"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)] flex items-center justify-between gap-3 text-[12px] text-[var(--color-text-muted)]">
            <div>
              <span className="font-medium text-[var(--color-text-primary)]">Demo Admin:</span>{" "}
              <code>admin@exam.edu</code> / <code>admin123</code>
            </div>
            <button
              type="button"
              onClick={() => {
                setIdentifier("admin@exam.edu");
                setPassword("admin123");
              }}
              className="px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] font-medium shrink-0"
            >
              Auto-fill
            </button>
          </div>
      </PortalLoginLayout>
    );
  }

  if (user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center shadow-sm">
          <ShieldAlert className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900">Access Denied</h2>
          <p className="text-sm text-slate-600 mt-1 mb-5">
            Administrator privileges are required to access <code>/admin</code>.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              to="/"
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
            >
              Go to Student Home
            </Link>
            <button
              onClick={logout}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg-subtle)]">
      <header className="bg-[var(--color-bg-white)] border-b border-[var(--color-surface-border)] sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-[var(--color-accent-purple)]" />
              <span className="font-semibold text-[var(--color-text-primary)]">Exam Admin</span>
            </div>

            <nav className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("exams");
                  setSelectedSubmission(null);
                }}
                className={`px-3 py-1.5 rounded-[8px] text-[14px] font-medium ${
                  activeTab === "exams"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Examinations
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("submissions");
                  setSelectedExam(null);
                  void loadSubmissions();
                }}
                className={`px-3 py-1.5 rounded-[8px] text-[14px] font-medium ${
                  activeTab === "submissions"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Submissions
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("syllabus");
                  setSelectedExam(null);
                  setSelectedSubmission(null);
                  void loadSyllabusBooks();
                }}
                className={`px-3 py-1.5 rounded-[8px] text-[14px] font-medium ${
                  activeTab === "syllabus"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Syllabus &amp; NCERT
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-medium text-slate-900">{user.name}</div>
              <div className="text-xs text-slate-500">{user.user_code}</div>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {actionError && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-start justify-between gap-4">
            <span>{actionError}</span>
            <button onClick={() => setActionError(null)} className="text-xs underline shrink-0">
              Dismiss
            </button>
          </div>
        )}
        {actionSuccess && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-start justify-between gap-4">
            <span>{actionSuccess}</span>
            <button onClick={() => setActionSuccess(null)} className="text-xs underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: EXAMINATIONS */}
        {activeTab === "exams" && !selectedExam && (
          <div className="space-y-8">
            {/* Upload Card */}
            <section className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 p-6 shadow-[var(--shadow-sm)]">
              <div className="flex items-center gap-2.5 mb-4">
                <FileUp className="w-5 h-5 text-indigo-600" />
                <h2 className="text-[18px] leading-[27px] font-bold text-slate-900">Upload Question Paper</h2>
              </div>
              <form onSubmit={handleUploadAndProcess} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Examination Title (optional)
                  </label>
                  <input
                    type="text"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="e.g. Midterm Physics 2026"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const dropped = e.dataTransfer.files?.[0] || null;
                    handleSelectUploadFile(dropped);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative rounded-[16px] border-2 border-dashed p-6 text-center cursor-pointer ${
                    isDragging
                      ? "border-indigo-500 bg-indigo-50/70"
                      : uploadFile
                      ? "border-emerald-300 bg-emerald-50/40"
                      : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50/70"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => handleSelectUploadFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />

                  {uploadFile ? (
                    <div className="flex items-center justify-center gap-3">
                      <FileText className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div className="text-left min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {uploadFile.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {(uploadFile.size / 1024).toFixed(1)} KB &middot; Click or drop to replace
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setUploadFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                        title="Remove file"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Upload className="w-7 h-7 text-slate-400 mx-auto" />
                      <p className="text-sm text-slate-700">
                        <span className="font-medium text-indigo-600">Click to browse</span> or drag
                        and drop your question paper here
                      </p>
                      <p className="text-xs text-slate-500">
                        Supports PDF, PNG, JPG, JPEG
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!uploadFile || uploadStage !== "idle"}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-bg-white)] text-[14px] font-medium shadow-[var(--shadow-sm)]"
                  >
                    {uploadStage !== "idle" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {uploadStage === "uploading"
                          ? "Uploading Document..."
                          : "Extracting Questions with AI..."}
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        Upload &amp; Extract Questions
                      </>
                    )}
                  </button>
                </div>
              </form>
            </section>

            {/* Examinations List */}
            <section className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 overflow-hidden shadow-[var(--shadow-sm)]">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Examinations</h2>
                <span className="text-xs text-slate-500">{exams.length} total</span>
              </div>
              {exams.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No examinations uploaded yet. Upload a PDF or image above to get started.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {exams.map((exam) => (
                    <div
                      key={exam.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50"
                    >
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-medium text-slate-900">{exam.title}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              STATUS_BADGES[exam.status] || STATUS_BADGES.draft
                            }`}
                          >
                            {exam.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
                          <span>File: {exam.original_filename || "Manual"}</span>
                          <span>Questions: {exam.total_questions}</span>
                          {exam.total_marks !== null && <span>Marks: {exam.total_marks}</span>}
                        </div>
                        {exam.processing_error && (
                          <p className="text-xs text-red-600 mt-1">{exam.processing_error}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {exam.status === "failed" || exam.status === "draft" ? (
                          <button
                            type="button"
                            disabled={uploadStage !== "idle"}
                            onClick={() => handleReprocess(exam.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Process
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openExamReview(exam.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Review &amp; Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExam(exam.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 1 DETAIL: QUESTION REVIEW & PUBLISH */}
        {activeTab === "exams" && selectedExam && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setSelectedExam(null)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Examinations
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-medium border ${
                    STATUS_BADGES[selectedExam.status] || STATUS_BADGES.draft
                  }`}
                >
                  Status: {selectedExam.status.replace(/_/g, " ")}
                </span>

                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={selectedExam.questions.length === 0 || selectedExam.status === "published"}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-600 text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 text-sm font-medium"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve Exam
                </button>

                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={selectedExam.status !== "approved"}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-sm font-medium"
                >
                  Publish to Students
                </button>
              </div>
            </div>

            {/* Exam Metadata */}
            <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Examination Title
                  </label>
                  <input
                    type="text"
                    value={examTitleEdit}
                    onChange={(e) => setExamTitleEdit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="flex items-end justify-between gap-4">
                  <div className="text-sm text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {selectedExam.total_questions}
                    </span>{" "}
                    Questions &middot;{" "}
                    <span className="font-semibold text-slate-900">
                      {selectedExam.total_marks ?? 0}
                    </span>{" "}
                    Total Marks
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveExamMeta}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                  >
                    Save Details
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Instructions (optional)
                </label>
                <textarea
                  rows={2}
                  value={examInstructionsEdit}
                  onChange={(e) => setExamInstructionsEdit(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            {/* Questions List */}
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Extracted Questions ({selectedExam.questions.length})
              </h3>
              <button
                type="button"
                onClick={handleAddManualQuestion}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
              >
                <Plus className="w-4 h-4" />
                Add Question Manually
              </button>
            </div>

            {selectedExam.questions.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                No questions extracted yet. Click "Add Question Manually" above to create questions.
              </div>
            ) : (
              <div className="space-y-4">
                {selectedExam.questions.map((q) => (
                  <QuestionEditorCard
                    key={q.id}
                    question={q}
                    onSave={handleSaveQuestion}
                    onDelete={handleDeleteQuestion}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SUBMISSIONS LIST */}
        {activeTab === "submissions" && !selectedSubmission && (
          <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 overflow-hidden shadow-[var(--shadow-sm)]">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">Student Submissions</h2>
              </div>
              <select
                value={submissionFilterExamId}
                onChange={(e) => {
                  setSubmissionFilterExamId(e.target.value);
                  void loadSubmissions(e.target.value);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">All Examinations</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={String(ex.id)}>
                    {ex.title}
                  </option>
                ))}
              </select>
            </div>

            {submissions.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No student submissions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-6 py-3 font-medium">Student</th>
                      <th className="px-6 py-3 font-medium">Student ID</th>
                      <th className="px-6 py-3 font-medium">Examination</th>
                      <th className="px-6 py-3 font-medium">Submitted At</th>
                      <th className="px-6 py-3 font-medium">Status</th>
                      <th className="px-6 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {submissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50/50">
                        <td className="px-6 py-3.5 font-medium text-slate-900">
                          {sub.student_name}
                        </td>
                        <td className="px-6 py-3.5 text-slate-600">{sub.student_code}</td>
                        <td className="px-6 py-3.5 text-slate-700">{sub.examination_title}</td>
                        <td className="px-6 py-3.5 text-slate-500">
                          {sub.submitted_at
                            ? new Date(sub.submitted_at).toLocaleString()
                            : "In Progress"}
                        </td>
                        <td className="px-6 py-3.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              sub.status === "submitted"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleOpenSubmission(sub.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2 DETAIL: INDIVIDUAL SUBMISSION REVIEW */}
        {activeTab === "submissions" && selectedSubmission && (
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setSelectedSubmission(null)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Submissions
            </button>

            <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {selectedSubmission.examination_title}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Student: <span className="font-medium">{selectedSubmission.student_name}</span> (
                    {selectedSubmission.student_code})
                  </p>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <div>
                    Status:{" "}
                    <span className="font-semibold text-slate-800">
                      {selectedSubmission.status}
                    </span>
                  </div>
                  {selectedSubmission.submitted_at && (
                    <div className="mt-1">
                      Submitted: {new Date(selectedSubmission.submitted_at).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {selectedSubmission.questions.map((q) => {
                const verdict = compareAnswers(q.question_type, q.selected_answer, q.correct_answer);
                const verdictBadge =
                  verdict === "correct"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : verdict === "incorrect" || verdict === "unanswered"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : "bg-slate-100 text-slate-600 border-slate-200";
                const verdictLabel =
                  verdict === "correct"
                    ? "Correct"
                    : verdict === "incorrect"
                    ? "Incorrect"
                    : verdict === "unanswered"
                    ? "Not Answered"
                    : "Manual Review";
                const studentBoxStyle =
                  verdict === "correct"
                    ? "bg-emerald-50/60 border-emerald-200"
                    : verdict === "incorrect" || verdict === "unanswered"
                    ? "bg-red-50/60 border-red-200"
                    : "bg-slate-50 border-slate-200";

                return (
                  <div key={q.question_id} className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Question {q.question_number} &middot; {QUESTION_TYPE_LABELS[q.question_type]}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${verdictBadge}`}>
                          {verdictLabel}
                        </span>
                      </div>
                      {q.marks !== null && (
                        <span className="text-xs font-medium text-slate-500">{q.marks} Marks</span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-900 mb-4 whitespace-pre-wrap">
                      {q.question_text}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div className={`p-3.5 rounded-lg border ${studentBoxStyle}`}>
                        <div className="text-xs font-medium text-slate-600 mb-1">
                          Student&apos;s Selected Answer
                        </div>
                        <div className="text-slate-900 font-medium whitespace-pre-wrap">
                          {formatDisplayValue(q.selected_answer)}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-xs font-medium text-slate-600 mb-1">
                          Verified Correct Answer
                        </div>
                        <div className="text-slate-900 whitespace-pre-wrap">
                          {formatDisplayValue(q.correct_answer)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: DIGITIZED SYLLABUS & NCERT BOOKS */}
        {activeTab === "syllabus" && (
          <div className="space-y-6">
            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                Upload &amp; Digitise NCERT / Dynamic Syllabus
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!sylFile || !sylTitle.trim()) return;
                  setSylUploading(true);
                  setActionError(null);
                  setActionSuccess(null);
                  try {
                    const created = await syllabusApi.uploadBook({
                      file: sylFile,
                      title: sylTitle,
                      class_level: sylClass,
                      subject: sylSubject,
                      source_type: sylSourceType,
                      chapter_number: sylChapterNum,
                      chapter_title: sylChapterTitle || undefined,
                    });
                    setSylTitle("");
                    setSylChapterTitle("");
                    setSylFile(null);
                    await loadSyllabusBooks();
                    setActionSuccess(
                      `Digitised "${created.title}" (${created.chapters.length} chapter(s)). Teachers can now search and assign it.`
                    );
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : "Syllabus upload failed");
                  } finally {
                    setSylUploading(false);
                  }
                }}
                className="grid grid-cols-1 md:grid-cols-3 gap-4"
              >
                <input
                  type="text"
                  required
                  value={sylTitle}
                  onChange={(e) => setSylTitle(e.target.value)}
                  placeholder="Textbook Title (e.g. NCERT Class 1 Math)"
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <select
                  value={sylClass}
                  onChange={(e) => setSylClass(e.target.value)}
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                >
                  {Array.from({ length: 10 }, (_, i) => `Class ${i + 1}`).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="JEE">JEE</option>
                </select>
                <input
                  type="text"
                  required
                  value={sylSubject}
                  onChange={(e) => setSylSubject(e.target.value)}
                  placeholder="Subject (e.g. Mathematics)"
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <select
                  value={sylSourceType}
                  onChange={(e) => setSylSourceType(e.target.value)}
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                >
                  <option value="ncert">NCERT Textbook</option>
                  <option value="dynamic">School Dynamic Syllabus</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={sylChapterNum}
                  onChange={(e) => setSylChapterNum(Number(e.target.value) || 1)}
                  placeholder="Chapter #"
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <input
                  type="text"
                  value={sylChapterTitle}
                  onChange={(e) => setSylChapterTitle(e.target.value)}
                  placeholder="Chapter Title (optional)"
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <div className="md:col-span-2">
                  <input
                    type="file"
                    required
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => setSylFile(e.target.files?.[0] || null)}
                    className="w-full text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sylUploading || !sylFile}
                  className="py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[14px] font-medium"
                >
                  {sylUploading ? "Digitising..." : "Upload & Digitise"}
                </button>
              </form>
            </section>

            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                Digitised Textbooks ({syllabusBooks.length})
              </h2>
              <div className="space-y-3">
                {syllabusBooks.map((book) => (
                  <div
                    key={book.id}
                    className="p-4 rounded-[8px] border border-[var(--color-surface-border)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[14px] text-[var(--color-text-primary)]">
                        {book.title}
                      </div>
                      <div className="text-[12px] text-[var(--color-text-muted)]">
                        {book.class_level} · {book.subject} · {book.source_type.toUpperCase()} ·{" "}
                        {book.chapters.length} chapter(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await syllabusApi.deleteBook(book.id);
                        await loadSyllabusBooks();
                      }}
                      className="px-3 py-1.5 rounded-[8px] border border-[var(--color-accent-orange-dark)] text-[var(--color-accent-orange-dark)] text-[12px]"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
