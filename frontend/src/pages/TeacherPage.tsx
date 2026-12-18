import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  LogOut,
  Plus,
  Search,
  Send,
  Sparkles,
  Upload,
} from "lucide-react";
import { authApi, getMediaFileUrl, homeworkApi, mediaApi, syllabusApi } from "../api/client";
import PortalLoginLayout from "../components/PortalLoginLayout";
import { useAuth } from "../context/AuthContext";
import type {
  AiTutorHistoryItem,
  Homework,
  HomeworkSubmission,
  MediaAsset,
  MediaFolder,
  QuestionType,
  SyllabusBook,
  SyllabusQuestion,
  SyllabusSearchHit,
  User,
} from "../types";

const HW_STATUS_BADGES: Record<string, string> = {
  pending: "bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)]",
  submitted: "bg-[var(--color-surface-blue)] text-[var(--color-text-primary)]",
  correction_required: "bg-[var(--color-bg-cream)] text-[var(--color-text-primary)]",
  completed: "bg-[var(--color-bg-mint)] text-[var(--color-text-primary)]",
};

export default function TeacherPage() {
  const { user, isLoading, setSession, logout } = useAuth();

  // Auth state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [demoTeacherClass, setDemoTeacherClass] = useState("1");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<"assign" | "textbooks" | "submissions" | "doubts" | "library">("assign");
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Syllabus books & search state
  const [books, setBooks] = useState<SyllabusBook[]>([]);
  const [filterBookId, setFilterBookId] = useState<string>("");
  const [filterClass, setFilterClass] = useState("");
  const [filterSubject, setFilterSubject] = useState("");
  const [filterChapter, setFilterChapter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SyllabusSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  // Teacher full-textbook upload state
  const [tbTitle, setTbTitle] = useState("");
  const [tbClass, setTbClass] = useState("Class 1");
  const [tbSubject, setTbSubject] = useState("Mathematics");
  const [tbSourceType, setTbSourceType] = useState("ncert");
  const [tbFile, setTbFile] = useState<File | null>(null);
  const [tbUploading, setTbUploading] = useState(false);

  // Homework / Exam builder state
  const [builderMode, setBuilderMode] = useState<"homework" | "exam">("homework");
  const [customQuestionText, setCustomQuestionText] = useState("");
  const [selectedChapter, setSelectedChapter] = useState<SyllabusSearchHit | null>(null);
  const [selectedQuestions, setSelectedQuestions] = useState<SyllabusQuestion[]>([]);
  const [hwTitle, setHwTitle] = useState("");
  const [hwInstructions, setHwInstructions] = useState("");
  const [hwDeadline, setHwDeadline] = useState("");
  const [classStudents, setClassStudents] = useState<User[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [hwAttachments, setHwAttachments] = useState<
    Array<{ title: string; file_path: string; mime_type?: string | null }>
  >([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [assigning, setAssigning] = useState(false);

  // Aurax Media Library state
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [newFolderName, setNewFolderName] = useState("");
  const [uploadFolderId, setUploadFolderId] = useState<string>("");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Track & Review state
  const [homeworks, setHomeworks] = useState<Homework[]>([]);
  const [selectedHomework, setSelectedHomework] = useState<Homework | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [reviewTarget, setReviewTarget] = useState<HomeworkSubmission | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [pendingHighlights, setPendingHighlights] = useState("");
  const [resubmitDate, setResubmitDate] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // AI batch auto-grade state
  const [answerKeyText, setAnswerKeyText] = useState("");
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null);
  const [autoGrading, setAutoGrading] = useState(false);

  // AI Doubts & Escalations state
  const [aiDoubts, setAiDoubts] = useState<AiTutorHistoryItem[]>([]);
  const [doubtDrafts, setDoubtDrafts] = useState<Record<number, string>>({});

  const runSearch = async (overrideBookId?: string) => {
    setSearching(true);
    try {
      const bId = overrideBookId !== undefined ? overrideBookId : filterBookId;
      const hits = await syllabusApi.search({
        book_id: bId ? Number(bId) : "",
        class_level: filterClass || undefined,
        subject: filterSubject || undefined,
        chapter_number: filterChapter ? Number(filterChapter) : "",
        q: searchQuery || undefined,
      });
      setSearchHits(hits);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to search syllabus");
    } finally {
      setSearching(false);
    }
  };

  const loadBooks = async (cls?: string) => {
    try {
      const targetClass = cls ?? (user?.class_level || undefined);
      const list = await syllabusApi.listBooks(targetClass);
      setBooks(list);
    } catch {
      // ignore
    }
  };

  const loadLibrary = async () => {
    try {
      const list = await mediaApi.listFolders();
      setFolders(list);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to load Aurax library");
    }
  };

  const loadTeacherHomeworks = async () => {
    try {
      const list = await homeworkApi.listTeacherHomeworks();
      setHomeworks(list);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to load homeworks");
    }
  };

  const loadAiDoubts = async () => {
    try {
      const list = await homeworkApi.listEscalatedDoubts();
      setAiDoubts(list);
    } catch {
      // ignore
    }
  };

  const loadClassStudents = async (cls?: string) => {
    try {
      const target = cls || user?.class_level || "Class 1";
      const list = await homeworkApi.listClassStudents(target);
      setClassStudents(list);
      setSelectedStudentIds(list.map((s) => s.id));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user && (user.role === "teacher" || user.role === "admin")) {
      const defaultCls = user.class_level || "";
      if (defaultCls) {
        setFilterClass(defaultCls);
        setTbClass(defaultCls);
      }
      void syllabusApi
        .search({ class_level: defaultCls || undefined })
        .then(setSearchHits)
        .catch(() => {});
      void loadBooks(defaultCls || undefined);
      void loadLibrary();
      void loadTeacherHomeworks();
      void loadAiDoubts();
      void loadClassStudents(defaultCls || "Class 1");
    }
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await authApi.teacherLogin(identifier, password);
      setSession(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Teacher login failed");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const toggleQuestion = (hit: SyllabusSearchHit, q: SyllabusQuestion) => {
    if (!selectedChapter || selectedChapter.chapter_id !== hit.chapter_id) {
      setSelectedChapter(hit);
      setSelectedQuestions([q]);
      void loadClassStudents(hit.class_level);
      if (!hwTitle) {
        setHwTitle(`${hit.subject}: Chapter ${hit.chapter_number} - ${hit.chapter_title}`);
      }
      return;
    }
    const exists = selectedQuestions.some((item) => item.id === q.id);
    if (exists) {
      setSelectedQuestions((prev) => prev.filter((item) => item.id !== q.id));
    } else {
      setSelectedQuestions((prev) => [...prev, q]);
    }
  };

  const selectWholeChapter = (hit: SyllabusSearchHit) => {
    setSelectedChapter(hit);
    setSelectedQuestions(hit.questions);
    void loadClassStudents(hit.class_level);
    setHwTitle(`${hit.subject}: Chapter ${hit.chapter_number} - ${hit.chapter_title}`);
    if (!hwInstructions.trim() && hit.content_summary) {
      setHwInstructions(`Complete exercises from Chapter ${hit.chapter_number}: ${hit.content_summary}`);
    }
  };

  const addCustomQuestionToBuilder = () => {
    const text = customQuestionText.trim();
    if (!text) return;
    const nextNum = selectedQuestions.length + 1;
    setSelectedQuestions((prev) => [
      ...prev,
      {
        id: -Date.now(),
        chapter_id: selectedChapter?.chapter_id ?? 0,
        question_number: nextNum,
        question_type: "short_answer",
        question_text: text,
        options: null,
        marks: 1,
        page_reference: null,
      },
    ]);
    setCustomQuestionText("");
  };

  const handleDirectPhotoUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingMedia(true);
    setBannerError(null);
    try {
      const asset = await mediaApi.uploadAsset(
        file,
        file.name,
        uploadFolderId ? Number(uploadFolderId) : null
      );
      setHwAttachments((prev) => [
        ...prev,
        { title: asset.title, file_path: asset.file_path, mime_type: asset.mime_type },
      ]);
      await loadLibrary();
      setBannerSuccess(`Uploaded "${asset.title}" and attached to homework.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Photo upload failed");
    } finally {
      setUploadingMedia(false);
    }
  };

  const attachFromLibrary = (asset: MediaAsset) => {
    if (hwAttachments.some((a) => a.file_path === asset.file_path)) return;
    setHwAttachments((prev) => [
      ...prev,
      { title: asset.title, file_path: asset.file_path, mime_type: asset.mime_type },
    ]);
  };

  const handleAssignHomework = async () => {
    if (!hwTitle.trim()) {
      setBannerError("Please enter a homework title.");
      return;
    }
    const classLevel = selectedChapter?.class_level || filterClass || "Class 1";
    const subject = selectedChapter?.subject || filterSubject || "Mathematics";

    setAssigning(true);
    setBannerError(null);
    try {
      if (builderMode === "exam") {
        if (selectedQuestions.length === 0) {
          setBannerError("Please select at least 1 question from a chapter to create an exam.");
          setAssigning(false);
          return;
        }
        await homeworkApi.createExamFromSyllabus({
          title: hwTitle.trim(),
          instructions: hwInstructions.trim() || undefined,
          questions: selectedQuestions.map((q, idx) => ({
            question_number: idx + 1,
            question_type: (q.question_type || "short_answer") as QuestionType,
            question_text: q.question_text,
            options: q.options ?? null,
            correct_answer: null,
            answer_confidence: "missing",
            marks: q.marks ?? 1,
          })),
          publish: true,
        });
        setShowConfirmModal(false);
        setSelectedQuestions([]);
        setHwInstructions("");
        setHwTitle("");
        setBannerSuccess(
          `Online Exam "${hwTitle.trim()}" published! Students can now attend it in their Examinations tab.`
        );
      } else {
        await homeworkApi.createHomework({
          title: hwTitle.trim(),
          class_level: classLevel,
          subject,
          chapter_id: selectedChapter?.chapter_id ?? null,
          instructions: hwInstructions.trim() || undefined,
          selected_questions: selectedQuestions.map((q) => ({
            question_number: q.question_number,
            question_type: q.question_type,
            question_text: q.question_text,
            options: q.options,
            marks: q.marks,
            page_reference: q.page_reference,
          })),
          attachments: hwAttachments,
          target_student_ids: selectedStudentIds.length > 0 ? selectedStudentIds : undefined,
          deadline: hwDeadline ? new Date(hwDeadline).toISOString() : null,
          status: "assigned",
        });
        setShowConfirmModal(false);
        setSelectedQuestions([]);
        setHwAttachments([]);
        setHwInstructions("");
        setHwTitle("");
        setBannerSuccess(`Homework assigned to ${classLevel} students!`);
        await loadTeacherHomeworks();
        setActiveTab("submissions");
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to create task/exam");
    } finally {
      setAssigning(false);
    }
  };

  const openSubmissionsForHomework = async (hw: Homework) => {
    setSelectedHomework(hw);
    setReviewTarget(null);
    setAnswerKeyText(hw.answer_key_text || "");
    setAnswerKeyFile(null);
    try {
      const list = await homeworkApi.listSubmissions(hw.id);
      setSubmissions(list);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to load submissions");
    }
  };

  const handleAutoGradeAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHomework) return;
    setAutoGrading(true);
    setBannerError(null);
    setBannerSuccess(null);
    try {
      const updated = await homeworkApi.autoGradeHomework(selectedHomework.id, {
        answerKeyText,
        file: answerKeyFile,
      });
      setSubmissions(updated);
      setAnswerKeyFile(null);
      setBannerSuccess("AI finished checking all submitted student work!");
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "AI auto-check failed");
    } finally {
      setAutoGrading(false);
    }
  };

  const handleReviewSubmit = async (action: "request_correction" | "mark_completed") => {
    if (!reviewTarget) return;
    setReviewSubmitting(true);
    setBannerError(null);
    try {
      await homeworkApi.reviewSubmission(reviewTarget.id, {
        action,
        teacher_feedback: feedbackText.trim() || undefined,
        pending_highlights: action === "request_correction" ? pendingHighlights.trim() || undefined : undefined,
        resubmission_deadline:
          action === "request_correction" && resubmitDate
            ? new Date(resubmitDate).toISOString()
            : null,
      });
      setBannerSuccess(
        action === "mark_completed"
          ? `Marked ${reviewTarget.student_name}'s homework as Completed!`
          : `Sent correction request to ${reviewTarget.student_name}.`
      );
      setReviewTarget(null);
      setFeedbackText("");
      setPendingHighlights("");
      setResubmitDate("");
      if (selectedHomework) {
        await openSubmissionsForHomework(selectedHomework);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await mediaApi.createFolder(newFolderName.trim());
      setNewFolderName("");
      await loadLibrary();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Failed to create folder");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)]">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <PortalLoginLayout
        portalName="Teacher Command Center"
        badgeText="Class 1 – Class 10 Faculty"
        headline="Turn any textbook into interactive homework & exams in minutes."
        subtitle="Upload your class textbook once, select chapters and questions, auto-check all student submissions with AI, and resolve escalated student doubts."
        accentBgClass="bg-[var(--color-surface-lavender)]"
        accentTextClass="text-[var(--color-accent-purple)]"
        icon={<BookOpen className="w-3.5 h-3.5" />}
        activePortal="teacher"
        highlights={[
          {
            title: "Chapter-Wise Textbook Ingestion",
            description: "Upload PDFs to auto-extract chapters and questions scoped strictly to your class.",
          },
          {
            title: "AI Auto-Check All Submissions",
            description: "Provide the answer key once and let AI grade every student submission for your approval.",
          },
          {
            title: "Student AI Doubt Escalations",
            description: "Review and resolve doubts whenever students ask for a human teacher.",
          },
        ]}
      >
        {authError && (
            <div className="mb-4 p-3 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px] text-[var(--color-text-primary)]">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                Teacher Email or ID
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="teacher@school.edu or TCH-001"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] disabled:opacity-50 text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              {authSubmitting ? "Signing In..." : "Sign In as Teacher"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)] space-y-2 text-[12px] text-[var(--color-text-muted)]">
            <div className="font-medium text-[var(--color-text-primary)]">
              Quick Demo Teacher Login (Class 1 – Class 10):
            </div>
            <div className="flex items-center gap-2">
              <select
                value={demoTeacherClass}
                onChange={(e) => setDemoTeacherClass(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-[6px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[12px] text-[var(--color-text-primary)]"
              >
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={String(n)}>
                    Class {n} Teacher (teacher{n}@school.edu)
                  </option>
                ))}
                <option value="all">General Teacher (teacher@school.edu)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setIdentifier(
                    demoTeacherClass === "all"
                      ? "teacher@school.edu"
                      : `teacher${demoTeacherClass}@school.edu`
                  );
                  setPassword("teacher123");
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[6px] bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] font-medium shrink-0"
              >
                <Sparkles className="w-3 h-3 text-[var(--color-accent-purple)]" />
                Auto-fill
              </button>
            </div>
          </div>
      </PortalLoginLayout>
    );
  }

  if (user.role !== "teacher" && user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] px-4">
        <div className="max-w-md w-full bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] rounded-[16px] p-6 text-center shadow-[var(--shadow-md)]">
          <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
            Teacher Access Required
          </h2>
          <p className="text-[14px] text-[var(--color-text-secondary)] mt-1 mb-5">
            Please sign in with a Teacher account to access <code>/teacher</code>.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              to="/"
              className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              Student Home
            </Link>
            <button
              onClick={logout}
              className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px] font-medium"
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
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="p-2 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <span className="font-semibold text-[16px] text-[var(--color-text-primary)] block leading-tight">
                  Smart School 360°
                </span>
                <span className="text-[11px] text-[var(--color-text-muted)] hidden sm:block leading-tight">
                  Teacher · {user.class_level || "All Classes"}
                </span>
              </div>
            </div>
            <nav className="flex items-center gap-1 bg-[var(--color-bg-subtle)] p-1 rounded-[50px] border border-[var(--color-surface-border)] overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab("assign")}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold whitespace-nowrap ${
                  activeTab === "assign"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Search &amp; Assign
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("textbooks");
                  void loadBooks();
                }}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold whitespace-nowrap ${
                  activeTab === "textbooks"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Textbooks
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("submissions");
                  void loadTeacherHomeworks();
                }}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold whitespace-nowrap ${
                  activeTab === "submissions"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Submissions &amp; Review
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("doubts");
                  void loadAiDoubts();
                }}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold whitespace-nowrap ${
                  activeTab === "doubts"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                AI Doubts{aiDoubts.filter((d) => !d.teacher_resolution).length > 0 ? ` (${aiDoubts.filter((d) => !d.teacher_resolution).length})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("library")}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold whitespace-nowrap ${
                  activeTab === "library"
                    ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Aurax Library
              </button>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-[14px] font-medium text-[var(--color-text-primary)]">
                {user.name}
              </div>
              <div className="text-[12px] text-[var(--color-text-muted)]">{user.user_code}</div>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[12px] font-medium hover:bg-[var(--color-bg-muted)]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Friendly Teacher Welcome & 3-Step Workflow Strip */}
        <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-[50px] text-[12px] font-medium bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)]">
                {user.class_level || "All Classes"}
              </span>
              <span className="text-[12px] text-[var(--color-text-muted)]">
                1. Pick Chapter &rarr; 2. Customize &amp; Select Students &rarr; 3. Assign Homework or Publish Exam
              </span>
            </div>
            <h1 className="text-[20px] leading-[28px] font-semibold text-[var(--color-text-primary)]">
              Welcome, {user.name.split("(")[0].trim()}
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-[8px] bg-[var(--color-surface-blue)] text-center">
              <div className="text-[16px] font-semibold text-[var(--color-text-primary)]">{books.length}</div>
              <div className="text-[11px] text-[var(--color-text-secondary)]">Textbooks</div>
            </div>
            <div className="px-3.5 py-2 rounded-[8px] bg-[var(--color-bg-cream)] text-center">
              <div className="text-[16px] font-semibold text-[var(--color-text-primary)]">{homeworks.length}</div>
              <div className="text-[11px] text-[var(--color-text-secondary)]">Assigned</div>
            </div>
            <div className="px-3.5 py-2 rounded-[8px] bg-[var(--color-bg-mint)] text-center">
              <div className="text-[16px] font-semibold text-[var(--color-text-primary)]">{classStudents.length}</div>
              <div className="text-[11px] text-[var(--color-text-secondary)]">Students</div>
            </div>
          </div>
        </section>
        {bannerError && (
          <div className="p-4 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px] flex justify-between">
            <span>{bannerError}</span>
            <button onClick={() => setBannerError(null)} className="underline text-[12px]">
              Dismiss
            </button>
          </div>
        )}
        {bannerSuccess && (
          <div className="p-4 rounded-[8px] bg-[var(--color-bg-mint)] border border-[var(--color-surface-border)] text-[14px] flex justify-between">
            <span>{bannerSuccess}</span>
            <button onClick={() => setBannerSuccess(null)} className="underline text-[12px]">
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: SEARCH SYLLABUS & ASSIGN HOMEWORK */}
        {activeTab === "assign" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 cols: Digitised Syllabus Search */}
            <div className="lg:col-span-2 space-y-5">
              <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5">
                <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)] mb-3">
                  Search Digitised Syllabus (NCERT &amp; Dynamic)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <select
                    value={filterClass}
                    disabled={Boolean(user.class_level)}
                    onChange={(e) => {
                      setFilterClass(e.target.value);
                      if (e.target.value) void loadClassStudents(e.target.value);
                    }}
                    className="px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] disabled:opacity-75"
                  >
                    <option value="">All Classes</option>
                    {Array.from({ length: 10 }, (_, i) => `Class ${i + 1}`).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="JEE">JEE Preparation</option>
                  </select>
                  <input
                    type="text"
                    value={filterSubject}
                    onChange={(e) => setFilterSubject(e.target.value)}
                    placeholder="Subject (e.g. Mathematics)"
                    className="px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                  <input
                    type="number"
                    min={1}
                    value={filterChapter}
                    onChange={(e) => setFilterChapter(e.target.value)}
                    placeholder="Chapter # (e.g. 8)"
                    className="px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                  <button
                    type="button"
                    onClick={() => void runSearch()}
                    disabled={searching}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] text-[var(--color-bg-white)] text-[14px] font-medium"
                  >
                    <Search className="w-4 h-4" />
                    {searching ? "Searching..." : "Search"}
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={filterBookId}
                    onChange={(e) => {
                      setFilterBookId(e.target.value);
                      void runSearch(e.target.value);
                    }}
                    className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                  >
                    <option value="">All Uploaded Textbooks</option>
                    {books.map((b) => (
                      <option key={b.id} value={String(b.id)}>
                        [{b.class_level}] {b.title} ({b.chapters.length} ch)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void runSearch()}
                    placeholder="Search chapter title or question keywords..."
                    className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
              </section>

              {searchHits.length === 0 ? (
                <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-8 text-center text-[14px] text-[var(--color-text-muted)]">
                  No matching chapters found. Try clearing filters or ask Admin to upload a textbook.
                </div>
              ) : (
                <div className="space-y-4">
                  {searchHits.map((hit) => {
                    const isSelectedChapter = selectedChapter?.chapter_id === hit.chapter_id;
                    return (
                    <div
                      key={hit.chapter_id}
                      className={`bg-[var(--color-bg-white)] rounded-[16px] border shadow-[var(--shadow-md)] p-5 space-y-3 ${
                        isSelectedChapter
                          ? "border-[var(--color-accent-purple)] border-l-4"
                          : "border-[var(--color-surface-border)] hover:border-[var(--color-accent-violet)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-[50px] text-[12px] font-medium bg-[var(--color-surface-blue)] text-[var(--color-text-primary)]">
                              {hit.class_level}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-[50px] text-[12px] font-medium bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)]">
                              {hit.subject}
                            </span>
                            <span className="text-[12px] text-[var(--color-text-muted)]">
                              {hit.book_title}
                            </span>
                          </div>
                          <h3 className="text-[16px] font-semibold text-[var(--color-text-primary)] mt-1.5">
                            Chapter {hit.chapter_number}: {hit.chapter_title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => selectWholeChapter(hit)}
                          className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium shrink-0 ${
                            selectedChapter?.chapter_id === hit.chapter_id
                              ? "bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] border border-[var(--color-surface-border)]"
                              : "bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] text-[var(--color-bg-white)]"
                          }`}
                        >
                          {selectedChapter?.chapter_id === hit.chapter_id
                            ? "Selected ✓"
                            : "Select Chapter"}
                        </button>
                      </div>
                      {hit.content_summary && (
                        <p className="text-[12px] text-[var(--color-text-secondary)]">
                          {hit.content_summary}
                        </p>
                      )}

                      <div className="space-y-2 pt-2 border-t border-[var(--color-bg-muted)]">
                        {hit.questions.length === 0 ? (
                          <div className="text-[12px] text-[var(--color-text-muted)] italic">
                            No exercise questions extracted for this chapter. Click &quot;Select Chapter&quot; above to assign this chapter&apos;s work or add custom questions in the Builder.
                          </div>
                        ) : (
                          hit.questions.map((q) => {
                          const checked =
                            selectedChapter?.chapter_id === hit.chapter_id &&
                            selectedQuestions.some((sq) => sq.id === q.id);
                          return (
                            <label
                              key={q.id}
                              className={`flex items-start gap-3 p-3 rounded-[8px] border cursor-pointer ${
                                checked
                                  ? "border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)]"
                                  : "border-[var(--color-surface-border)] hover:bg-[var(--color-bg-subtle)]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleQuestion(hit, q)}
                                className="mt-1 h-4 w-4 accent-[var(--color-accent-purple)]"
                              />
                              <div className="flex-1 text-[14px]">
                                <div className="font-medium text-[var(--color-text-primary)]">
                                  Q{q.question_number}. {q.question_text}
                                </div>
                                <div className="text-[12px] text-[var(--color-text-muted)] mt-0.5">
                                  {q.question_type.replace(/_/g, " ")} &middot; {q.marks ?? 1} Marks
                                  {q.page_reference ? ` · ${q.page_reference}` : ""}
                                </div>
                              </div>
                            </label>
                          );
                        })
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right col: Compact Fold-Friendly Builder */}
            <div className="space-y-4">
              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-4 space-y-3 sticky top-20">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                    {builderMode === "exam" ? "Exam Builder" : "Homework Builder"}
                  </h2>
                  <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-bg-peach)] text-[11px] font-medium text-[var(--color-text-primary)]">
                    {selectedQuestions.length} Qs
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[8px] bg-[var(--color-bg-muted)] text-[12px] font-medium">
                  <button
                    type="button"
                    onClick={() => setBuilderMode("homework")}
                    className={`py-1.5 rounded-[6px] ${
                      builderMode === "homework"
                        ? "bg-[var(--color-bg-white)] text-[var(--color-text-primary)] shadow-[var(--shadow-sm)]"
                        : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    Homework / Task
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderMode("exam")}
                    className={`py-1.5 rounded-[6px] ${
                      builderMode === "exam"
                        ? "bg-[var(--color-bg-white)] text-[var(--color-text-primary)] shadow-[var(--shadow-sm)]"
                        : "text-[var(--color-text-secondary)]"
                    }`}
                  >
                    Online Exam
                  </button>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    {builderMode === "exam" ? "Examination Title" : "Homework Title"}
                  </label>
                  <input
                    type="text"
                    value={hwTitle}
                    onChange={(e) => setHwTitle(e.target.value)}
                    placeholder="e.g. Chapter 3 Practice"
                    className="w-full px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[13px]"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <div>
                    <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                      Notes / Instructions
                    </label>
                    <textarea
                      rows={2}
                      value={hwInstructions}
                      onChange={(e) => setHwInstructions(e.target.value)}
                      placeholder="Add instructions for students..."
                      className="w-full px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[13px]"
                    />
                  </div>
                  {builderMode === "homework" && (
                    <div>
                      <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                        Submission Deadline
                      </label>
                      <input
                        type="datetime-local"
                        value={hwDeadline}
                        onChange={(e) => setHwDeadline(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[13px]"
                      />
                    </div>
                  )}
                </div>

                {/* Selected Questions Count + Add Custom Question */}
                <div className="p-3 rounded-[8px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[12px] space-y-2">
                  <div>
                    <span className="font-semibold text-[var(--color-text-primary)]">
                      {selectedQuestions.length}
                    </span>{" "}
                    question(s) selected
                    {selectedChapter && (
                      <span className="block text-[var(--color-text-muted)] mt-0.5">
                        {selectedChapter.class_level} · {selectedChapter.subject} · Ch.{" "}
                        {selectedChapter.chapter_number}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={customQuestionText}
                      onChange={(e) => setCustomQuestionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomQuestionToBuilder();
                        }
                      }}
                      placeholder="Add custom question..."
                      className="flex-1 px-2.5 py-1.5 rounded-[6px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={addCustomQuestionToBuilder}
                      className="px-2.5 py-1.5 rounded-[6px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[12px] font-medium shrink-0"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Select Target Students */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[var(--color-text-secondary)]">
                      Assign To Students ({selectedStudentIds.length}/{classStudents.length})
                    </span>
                    {classStudents.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStudentIds(
                            selectedStudentIds.length === classStudents.length
                              ? []
                              : classStudents.map((s) => s.id)
                          )
                        }
                        className="text-[var(--color-accent-purple)] hover:underline"
                      >
                        {selectedStudentIds.length === classStudents.length ? "Clear" : "Select All"}
                      </button>
                    )}
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-1 border border-[var(--color-surface-border)] rounded-[8px] p-2">
                    {classStudents.length === 0 ? (
                      <div className="text-[11px] text-[var(--color-text-muted)]">
                        No students found for this class.
                      </div>
                    ) : (
                      classStudents.map((stu) => {
                        const checked = selectedStudentIds.includes(stu.id);
                        return (
                          <label
                            key={stu.id}
                            className="flex items-center gap-2 text-[12px] cursor-pointer py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedStudentIds((prev) =>
                                  checked ? prev.filter((id) => id !== stu.id) : [...prev, stu.id]
                                )
                              }
                              className="h-3.5 w-3.5 accent-[var(--color-accent-purple)]"
                            />
                            <span className="truncate">
                              {stu.name} ({stu.user_code})
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Upload Photo / Pick from Aurax Library */}
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)]">
                    Attach Photo or Aurax Library Image
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-[8px] border border-dashed border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)] text-[12px] font-medium cursor-pointer hover:opacity-90">
                    <Upload className="w-4 h-4 text-[var(--color-accent-purple)]" />
                    {uploadingMedia ? "Uploading..." : "Upload Photo / Screenshot"}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      className="hidden"
                      onChange={(e) => void handleDirectPhotoUpload(e.target.files?.[0] || null)}
                    />
                  </label>

                  {folders.some((f) => f.assets.length > 0) && (
                    <div className="max-h-32 overflow-y-auto space-y-1 border border-[var(--color-surface-border)] rounded-[8px] p-2">
                      <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                        Quick-pick from Aurax Folders:
                      </div>
                      {folders.flatMap((f) =>
                        f.assets.map((asset) => (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => attachFromLibrary(asset)}
                            className="w-full text-left px-2 py-1 rounded-[4px] hover:bg-[var(--color-bg-muted)] text-[12px] flex items-center gap-1.5"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-[var(--color-accent-blue)] shrink-0" />
                            <span className="truncate">
                              [{f.name}] {asset.title}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {hwAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {hwAttachments.map((att, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[50px] bg-[var(--color-bg-mint)] text-[12px]"
                        >
                          {att.title}
                          <button
                            type="button"
                            onClick={() =>
                              setHwAttachments((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            className="ml-1 font-bold"
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowConfirmModal(true)}
                  disabled={!hwTitle.trim()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[14px] font-medium"
                >
                  <Send className="w-4 h-4" />
                  {builderMode === "exam" ? "Review & Publish Exam" : "Review & Assign Homework"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB: UPLOAD & BROWSE TEXTBOOKS */}
        {activeTab === "textbooks" && (
          <div className="space-y-6">
            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <div>
                <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                  Upload Full Textbook (PDF / Image)
                </h2>
                <p className="text-[13px] text-[var(--color-text-muted)]">
                  Upload a full textbook PDF to automatically split it into chapters and questions.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!tbFile || !tbTitle.trim()) return;
                  setTbUploading(true);
                  setBannerError(null);
                  setBannerSuccess(null);
                  try {
                    const created = await syllabusApi.uploadBook({
                      file: tbFile,
                      title: tbTitle,
                      class_level: tbClass,
                      subject: tbSubject,
                      source_type: tbSourceType,
                    });
                    setTbTitle("");
                    setTbFile(null);
                    await loadBooks();
                    setFilterBookId(String(created.id));
                    setFilterClass(created.class_level);
                    await runSearch(String(created.id));
                    setBannerSuccess(
                      `Uploaded "${created.title}" with ${created.chapters.length} chapter(s)! Select any chapter in Search & Assign.`
                    );
                  } catch (err) {
                    setBannerError(err instanceof Error ? err.message : "Textbook upload failed");
                  } finally {
                    setTbUploading(false);
                  }
                }}
                className="grid grid-cols-1 md:grid-cols-4 gap-4"
              >
                <input
                  type="text"
                  required
                  value={tbTitle}
                  onChange={(e) => setTbTitle(e.target.value)}
                  placeholder="Textbook Title (e.g. Class 5 Science)"
                  className="md:col-span-2 px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <select
                  value={tbClass}
                  disabled={Boolean(user.class_level)}
                  onChange={(e) => setTbClass(e.target.value)}
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] disabled:opacity-75"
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
                  value={tbSubject}
                  onChange={(e) => setTbSubject(e.target.value)}
                  placeholder="Subject"
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
                <select
                  value={tbSourceType}
                  onChange={(e) => setTbSourceType(e.target.value)}
                  className="px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                >
                  <option value="ncert">NCERT Textbook</option>
                  <option value="dynamic">School Dynamic Syllabus</option>
                </select>
                <div className="md:col-span-2">
                  <input
                    type="file"
                    required
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => setTbFile(e.target.files?.[0] || null)}
                    className="w-full text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={tbUploading || !tbFile}
                  className="py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[14px] font-medium"
                >
                  {tbUploading ? "Extracting Chapters..." : "Upload Full Textbook"}
                </button>
              </form>
            </section>

            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                Uploaded Textbooks ({books.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {books.map((bk) => (
                  <div
                    key={bk.id}
                    className="p-4 rounded-[12px] border border-[var(--color-surface-border)] flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-surface-blue)] text-[11px] font-medium">
                          {bk.class_level}
                        </span>
                        <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-surface-lavender)] text-[11px] font-medium">
                          {bk.subject}
                        </span>
                      </div>
                      <div className="font-semibold text-[15px] text-[var(--color-text-primary)]">
                        {bk.title}
                      </div>
                      <div className="text-[12px] text-[var(--color-text-muted)] mt-1">
                        {bk.chapters.length} chapter(s):{" "}
                        {bk.chapters.map((c) => `Ch ${c.chapter_number}`).join(", ")}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFilterBookId(String(bk.id));
                          setFilterClass(bk.class_level);
                          setActiveTab("assign");
                          void runSearch(String(bk.id));
                        }}
                        className="px-3.5 py-1.5 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[12px] font-medium"
                      >
                        Select Chapters &amp; Create Exam / Homework
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await syllabusApi.deleteBook(bk.id);
                          await loadBooks();
                          await runSearch();
                        }}
                        className="px-3 py-1.5 rounded-[8px] border border-[var(--color-accent-orange-dark)] text-[var(--color-accent-orange-dark)] text-[12px] font-medium"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: SUBMISSIONS & CORRECTION REVIEW */}
        {activeTab === "submissions" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5 space-y-3">
              <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                Assigned Homeworks ({homeworks.length})
              </h2>
              {homeworks.map((hw) => (
                <button
                  key={hw.id}
                  type="button"
                  onClick={() => void openSubmissionsForHomework(hw)}
                  className={`w-full text-left p-3.5 rounded-[8px] border ${
                    selectedHomework?.id === hw.id
                      ? "border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)]"
                      : "border-[var(--color-surface-border)] hover:bg-[var(--color-bg-subtle)]"
                  }`}
                >
                  <div className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                    {hw.title}
                  </div>
                  <div className="text-[12px] text-[var(--color-text-muted)] mt-1">
                    {hw.class_level} &middot; {hw.subject}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 space-y-4">
              {!selectedHomework ? (
                <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-10 text-center text-[14px] text-[var(--color-text-muted)]">
                  Select an assigned homework on the left to review student submissions.
                </div>
              ) : (
                <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[var(--color-bg-muted)] pb-3">
                    <div>
                      <h3 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                        {selectedHomework.title}
                      </h3>
                      <p className="text-[12px] text-[var(--color-text-muted)]">
                        {selectedHomework.class_level} · {submissions.length} student(s)
                      </p>
                    </div>
                  </div>

                  {/* Assigned Questions & Instructions Reference */}
                  <div className="p-4 rounded-[12px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] space-y-2">
                    <div className="text-[13px] font-semibold text-[var(--color-text-primary)]">
                      Assigned Questions &amp; Instructions
                    </div>
                    {selectedHomework.instructions && (
                      <p className="text-[12px] text-[var(--color-text-secondary)]">
                        {selectedHomework.instructions}
                      </p>
                    )}
                    {selectedHomework.selected_questions && selectedHomework.selected_questions.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {selectedHomework.selected_questions.map((q, qIdx) => (
                          <div
                            key={qIdx}
                            className="p-2.5 rounded-[8px] bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] text-[12px]"
                          >
                            <span className="font-semibold text-[var(--color-text-primary)]">
                              Q{q.question_number ?? qIdx + 1}.
                            </span>{" "}
                            <span className="text-[var(--color-text-primary)]">{q.question_text}</span>
                            {q.options && q.options.length > 0 && (
                              <span className="block text-[11px] text-[var(--color-text-muted)] mt-0.5">
                                Options: {q.options.join(" | ")}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[12px] text-[var(--color-text-muted)] italic">
                        Chapter-level assignment (no individual questions selected).
                      </div>
                    )}
                  </div>

                  {/* AI Batch Auto-Check Box */}
                  <form
                    onSubmit={handleAutoGradeAll}
                    className="p-4 rounded-[12px] bg-[var(--color-surface-lavender)] border border-[var(--color-accent-purple)] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-[var(--color-accent-purple)]" />
                          AI Auto-Check All Submissions
                        </div>
                        <p className="text-[12px] text-[var(--color-text-secondary)]">
                          Upload or type the answer key once — AI checks every submitted student&apos;s work automatically. You can still review any student below if needed.
                        </p>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={answerKeyText}
                      onChange={(e) => setAnswerKeyText(e.target.value)}
                      placeholder="Type reference answer key (e.g. Q1: 9 mangoes, Q2: 12 stars)..."
                      className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[13px]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        onChange={(e) => setAnswerKeyFile(e.target.files?.[0] || null)}
                        className="text-[12px]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={autoGrading || (!answerKeyText.trim() && !answerKeyFile)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[13px] font-medium"
                        >
                          <Sparkles className="w-4 h-4" />
                          {autoGrading ? "AI Checking All..." : "Upload Answer Key & Auto-Check All"}
                        </button>
                        {submissions.some((s) => s.ai_verdict && s.ai_approved === 0) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const updated = await homeworkApi.approveAiGrades(selectedHomework.id);
                              setSubmissions(updated);
                              setBannerSuccess("Approved all AI-suggested grades and notified students!");
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[13px] font-medium"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            Approve All AI Suggestions
                          </button>
                        )}
                      </div>
                    </div>
                  </form>

                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-4 rounded-[8px] border border-[var(--color-surface-border)] space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[14px] text-[var(--color-text-primary)]">
                            {sub.student_name}
                          </span>{" "}
                          <span className="text-[12px] text-[var(--color-text-muted)]">
                            ({sub.student_code})
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-[50px] text-[12px] font-medium ${
                            HW_STATUS_BADGES[sub.status] || HW_STATUS_BADGES.pending
                          }`}
                        >
                          {sub.status.replace(/_/g, " ")}
                        </span>
                      </div>

                      {sub.answer_text && (
                        <div className="p-3 rounded-[8px] bg-[var(--color-bg-subtle)] text-[14px] whitespace-pre-wrap">
                          {sub.answer_text}
                        </div>
                      )}

                      {sub.ai_evaluation && (
                        <div className="p-3 rounded-[8px] bg-[var(--color-bg-peach)] border border-[var(--color-accent-orange)] text-[12px] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--color-text-primary)]">
                            <span>
                              AI Suggested Result:{" "}
                              {(sub.ai_verdict || "checked").replace(/_/g, " ").toUpperCase()}
                              {sub.ai_approved === 1 ? " (Approved)" : " (Pending Approval)"}
                            </span>
                            {sub.ai_score !== null && sub.ai_score !== undefined && (
                              <span>
                                Score: {sub.ai_score} / {sub.ai_max_score ?? 10}
                              </span>
                            )}
                          </div>
                          <div className="text-[var(--color-text-secondary)]">{sub.ai_evaluation}</div>
                          {sub.ai_approved === 0 && selectedHomework && (
                            <button
                              type="button"
                              onClick={async () => {
                                const updated = await homeworkApi.approveAiGrades(selectedHomework.id, sub.id);
                                setSubmissions(updated);
                                setBannerSuccess(`Approved AI result for ${sub.student_name}.`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[11px] font-medium"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Approve AI Result
                            </button>
                          )}
                        </div>
                      )}

                      {sub.uploaded_files && sub.uploaded_files.length > 0 && (
                        <div className="flex flex-wrap gap-3">
                          {sub.uploaded_files.map((f, idx) => (
                            <a
                              key={idx}
                              href={getMediaFileUrl(f.file_path)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--color-surface-blue)] text-[12px] font-medium text-[var(--color-text-primary)]"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              {f.title}
                            </a>
                          ))}
                        </div>
                      )}

                      {sub.status !== "pending" && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewTarget(sub);
                              setFeedbackText(sub.teacher_feedback || "");
                              setPendingHighlights(sub.pending_highlights || "");
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-accent-orange)] bg-[var(--color-bg-cream)] text-[12px] font-medium text-[var(--color-text-primary)]"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            Review / Request Correction
                          </button>
                          {sub.status !== "completed" && (
                            <button
                              type="button"
                              onClick={async () => {
                                setReviewTarget(sub);
                                await handleReviewSubmit("mark_completed");
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--color-bg-mint)] text-[12px] font-medium text-[var(--color-text-primary)]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Mark Completed
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: AI DOUBTS & ESCALATIONS */}
        {activeTab === "doubts" && (
          <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
            <div>
              <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                Escalated Student Doubts &amp; Reported AI Answers
              </h2>
              <p className="text-[13px] text-[var(--color-text-muted)]">
                Review doubts students sent to a human teacher or flagged as wrong, and send a verified explanation.
              </p>
            </div>
            {aiDoubts.length === 0 ? (
              <div className="p-8 text-center text-[14px] text-[var(--color-text-muted)]">
                No escalated doubts or reported AI errors yet.
              </div>
            ) : (
              <div className="space-y-4">
                {aiDoubts.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-[12px] border border-[var(--color-surface-border)] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                        {d.student_name} ({d.student_code}) · {d.class_level}
                      </div>
                      <div className="flex gap-1.5 text-[11px] font-medium">
                        {d.is_reported_wrong === 1 && (
                          <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-surface-pink)]">
                            Reported Wrong
                          </span>
                        )}
                        {d.escalated_to_teacher === 1 && (
                          <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-bg-cream)]">
                            Escalated to Teacher
                          </span>
                        )}
                        {d.teacher_resolution && (
                          <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-bg-mint)]">
                            Resolved
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-3 rounded-[8px] bg-[var(--color-bg-subtle)] text-[13px] whitespace-pre-wrap">
                      <span className="font-semibold">AI Explanation: </span>
                      {d.content}
                    </div>
                    {d.teacher_resolution ? (
                      <div className="p-3 rounded-[8px] bg-[var(--color-bg-mint)] text-[13px]">
                        <span className="font-semibold">Your Resolution: </span>
                        {d.teacher_resolution}
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={doubtDrafts[d.id] || ""}
                          onChange={(e) =>
                            setDoubtDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="Write your verified teacher explanation..."
                          className="flex-1 px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[13px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const txt = (doubtDrafts[d.id] || "").trim();
                            if (!txt) return;
                            await homeworkApi.resolveEscalatedDoubt(d.id, txt);
                            await loadAiDoubts();
                            setBannerSuccess("Sent verified explanation to student!");
                          }}
                          className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[13px] font-medium shrink-0"
                        >
                          Send Resolution
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AURAX MEDIA LIBRARY */}
        {activeTab === "library" && (
          <div className="space-y-6">
            <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5 flex flex-wrap items-end justify-between gap-4">
              <form onSubmit={handleCreateFolder} className="flex items-end gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    New Aurax Library Folder
                  </label>
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="e.g. Geometry Diagrams"
                    className="px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[14px] font-medium"
                >
                  <FolderPlus className="w-4 h-4" />
                  Create Folder
                </button>
              </form>

              <div className="flex items-end gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Upload to Folder
                  </label>
                  <select
                    value={uploadFolderId}
                    onChange={(e) => setUploadFolderId(e.target.value)}
                    className="px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                  >
                    <option value="">Select folder...</option>
                    {folders.map((f) => (
                      <option key={f.id} value={String(f.id)}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] text-[14px] font-medium cursor-pointer">
                  <Plus className="w-4 h-4" />
                  Upload Image / PDF
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    className="hidden"
                    onChange={(e) => void handleDirectPhotoUpload(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {folders.map((folder) => (
                <div
                  key={folder.id}
                  className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-5 space-y-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-[16px] text-[var(--color-text-primary)]">
                    <Layers className="w-4 h-4 text-[var(--color-accent-purple)]" />
                    {folder.name} ({folder.assets.length})
                  </div>
                  {folder.assets.length === 0 ? (
                    <p className="text-[12px] text-[var(--color-text-muted)]">No assets yet.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {folder.assets.map((asset) => (
                        <a
                          key={asset.id}
                          href={getMediaFileUrl(asset.file_path)}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 rounded-[8px] border border-[var(--color-surface-border)] hover:bg-[var(--color-bg-subtle)] text-[12px] truncate flex items-center gap-1.5"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-[var(--color-accent-blue)] shrink-0" />
                          <span className="truncate">{asset.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Confirm Assignment Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#01202B]/40 px-4">
          <div className="bg-[var(--color-bg-white)] rounded-[16px] max-w-lg w-full p-6 shadow-[var(--shadow-xl)] border border-[var(--color-surface-border)] space-y-4">
            <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
              {builderMode === "exam" ? "Confirm & Publish Online Exam" : "Confirm & Assign Homework"}
            </h2>
            <div className="p-3.5 rounded-[8px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[14px] space-y-1">
              <div className="font-semibold">{hwTitle}</div>
              <div className="text-[12px] text-[var(--color-text-muted)]">
                {builderMode === "exam"
                  ? `Mode: Published Online Exam · Questions: ${selectedQuestions.length}`
                  : `Class: ${selectedChapter?.class_level || filterClass || "Class 1"} · Questions: ${selectedQuestions.length} · Attachments: ${hwAttachments.length}`}
              </div>
              {hwInstructions && <p className="text-[12px] mt-1">{hwInstructions}</p>}
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={assigning}
                onClick={handleAssignHomework}
                className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] text-[var(--color-bg-white)] text-[14px] font-medium"
              >
                {assigning
                  ? "Processing..."
                  : builderMode === "exam"
                  ? "Publish Exam Now"
                  : "Confirm & Notify Students"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Review / Request Correction Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#01202B]/40 px-4">
          <div className="bg-[var(--color-bg-white)] rounded-[16px] max-w-lg w-full p-6 shadow-[var(--shadow-xl)] border border-[var(--color-surface-border)] space-y-4">
            <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
              Review Submission — {reviewTarget.student_name}
            </h2>
            <div>
              <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                What is Pending / Needs Correction (highlighted to student)
              </label>
              <input
                type="text"
                value={pendingHighlights}
                onChange={(e) => setPendingHighlights(e.target.value)}
                placeholder="e.g. Please re-check Q2 calculation and upload clear photo"
                className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                Teacher Feedback
              </label>
              <textarea
                rows={3}
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Add encouraging feedback or hints..."
                className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                Resubmission Deadline (optional)
              </label>
              <input
                type="datetime-local"
                value={resubmitDate}
                onChange={(e) => setResubmitDate(e.target.value)}
                className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reviewSubmitting}
                onClick={() => void handleReviewSubmit("request_correction")}
                className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] text-[var(--color-bg-white)] text-[14px] font-medium"
              >
                Send Back for Correction
              </button>
              <button
                type="button"
                disabled={reviewSubmitting}
                onClick={() => void handleReviewSubmit("mark_completed")}
                className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] text-[var(--color-bg-white)] text-[14px] font-medium"
              >
                Mark Completed
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
