import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  HelpCircle,
  LogOut,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { authApi, getMediaFileUrl, homeworkApi, mediaApi, studentApi } from "../api/client";
import PortalLoginLayout from "../components/PortalLoginLayout";
import StudentAiTutor from "../components/StudentAiTutor";
import { useAuth } from "../context/AuthContext";
import type {
  AppNotification,
  ExaminationStudent,
  Homework,
  HomeworkSubmission,
  StudyPlanItem,
} from "../types";

export default function StudentHomePage() {
  const { user, isLoading, setSession, logout } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [classLevel, setClassLevel] = useState("Class 1");
  const [demoStudentClass, setDemoStudentClass] = useState("1");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<"homework" | "study_plan" | "exams">("homework");
  const [studyPlan, setStudyPlan] = useState<StudyPlanItem[]>([]);
  const [studyMinutes, setStudyMinutes] = useState(60);
  const [studyGoal, setStudyGoal] = useState("");
  const [generatingPlan, setGeneratingPlan] = useState(false);

  // Homework & notifications state
  const [homeworks, setHomeworks] = useState<Homework[]>([]);
  const [hwSubmissions, setHwSubmissions] = useState<HomeworkSubmission[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [activeHomework, setActiveHomework] = useState<Homework | null>(null);
  const [hwQuestionAnswers, setHwQuestionAnswers] = useState<Record<number, string>>({});
  const [answerText, setAnswerText] = useState("");
  const [uploadedFiles, setUploadedFiles] = useState<
    Array<{ title: string; file_path: string; mime_type?: string | null }>
  >([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [submittingHw, setSubmittingHw] = useState(false);
  const [hwMessage, setHwMessage] = useState<string | null>(null);
  const [aiTutorOpen, setAiTutorOpen] = useState(false);

  // Examinations state
  const [exams, setExams] = useState<ExaminationStudent[]>([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState<string | null>(null);

  const loadStudentData = async () => {
    setExamsLoading(true);
    setExamsError(null);
    try {
      const [exData, hwData, subData, notifData, planData] = await Promise.all([
        studentApi.listPublishedExaminations(),
        homeworkApi.listStudentHomeworks(),
        homeworkApi.listMySubmissions(),
        homeworkApi.listNotifications(),
        homeworkApi.getStudyPlan(),
      ]);
      setExams(exData);
      setHomeworks(hwData);
      setHwSubmissions(subData);
      setNotifications(notifData);
      setStudyPlan(planData);
    } catch (err) {
      setExamsError(err instanceof Error ? err.message : "Failed to load student data");
    } finally {
      setExamsLoading(false);
    }
  };

  useEffect(() => {
    if (!user || user.role !== "student") return;
    void loadStudentData();
  }, [user]);

  const submissionByHwId = useMemo(() => {
    const map: Record<number, HomeworkSubmission> = {};
    for (const s of hwSubmissions) {
      map[s.homework_id] = s;
    }
    return map;
  }, [hwSubmissions]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.is_read === 0).length,
    [notifications]
  );

  const hwStats = useMemo(() => {
    let pending = 0;
    let submitted = 0;
    let correction = 0;
    let completed = 0;
    for (const hw of homeworks) {
      const st = submissionByHwId[hw.id]?.status || "pending";
      if (st === "completed") completed += 1;
      else if (st === "correction_required") correction += 1;
      else if (st === "submitted") submitted += 1;
      else pending += 1;
    }
    return { pending, submitted, correction, completed };
  }, [homeworks, submissionByHwId]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      if (mode === "login") {
        const res = await authApi.studentLogin(identifier, password);
        setSession(res);
      } else {
        const res = await authApi.register({
          name,
          email,
          password,
          role: "student",
          class_level: classLevel,
        });
        setSession(res);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openHomeworkWorkspace = (hw: Homework) => {
    const existing = submissionByHwId[hw.id];
    setActiveHomework(hw);
    const savedText = existing?.answer_text || "";
    const parsedMap: Record<number, string> = {};
    if (savedText && hw.selected_questions && hw.selected_questions.length > 0) {
      for (const line of savedText.split("\n")) {
        const match = line.match(/^Q(\d+):\s*(.+)$/);
        if (match) {
          parsedMap[Number(match[1]) - 1] = match[2].trim();
        }
      }
    }
    setHwQuestionAnswers(parsedMap);
    setAnswerText(Object.keys(parsedMap).length > 0 ? "" : savedText);
    setUploadedFiles(existing?.uploaded_files || []);
    setHwMessage(null);
  };

  const handleStudentFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const asset = await mediaApi.uploadAsset(file, file.name);
      setUploadedFiles((prev) => [
        ...prev,
        { title: asset.title, file_path: asset.file_path, mime_type: asset.mime_type },
      ]);
    } catch (err) {
      setHwMessage(err instanceof Error ? err.message : "File upload failed");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSubmitHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHomework) return;
    setSubmittingHw(true);
    setHwMessage(null);
    try {
      const qs = activeHomework.selected_questions || [];
      const structuredLines = qs
        .map((q, idx) => {
          const val = (hwQuestionAnswers[idx] || "").trim();
          return val ? `Q${q.question_number ?? idx + 1}: ${val}` : "";
        })
        .filter(Boolean);
      const combinedParts = [...structuredLines];
      if (answerText.trim()) combinedParts.push(answerText.trim());
      const finalAnswerText = combinedParts.join("\n");

      await homeworkApi.submitHomework(activeHomework.id, {
        answer_text: finalAnswerText || undefined,
        uploaded_files: uploadedFiles,
      });
      await loadStudentData();
      setActiveHomework(null);
      setHwQuestionAnswers({});
      setHwMessage("Homework submitted to your teacher!");
    } catch (err) {
      setHwMessage(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmittingHw(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] text-[14px]">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <PortalLoginLayout
        portalName="Student Learning Portal"
        badgeText="Class 1 – Class 10 & JEE"
        headline="Learn smarter with your personal NCERT AI Mentor."
        subtitle="Access assigned chapter homework, ask doubts by voice or photo, build daily study plans, and take interactive online examinations."
        accentBgClass="bg-[var(--color-bg-peach)]"
        accentTextClass="text-[var(--color-accent-orange)]"
        icon={<BookOpen className="w-3.5 h-3.5" />}
        activePortal="student"
        highlights={[
          {
            title: "24/7 NCERT-Grounded AI Mentor",
            description: "Ask questions by text, voice, or notebook photo in English, Hindi, or Hinglish.",
          },
          {
            title: "Interactive Homework & Study Plan",
            description: "Complete MCQ or written tasks and generate a personalized daily study schedule.",
          },
          {
            title: "One-Question-at-a-Time Exams",
            description: "Distraction-free online examinations with instant submission tracking.",
          },
        ]}
      >
        <div className="flex border-b border-[var(--color-surface-border)] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setAuthError(null);
              }}
              className={`flex-1 pb-2.5 text-[14px] font-medium border-b-2 ${
                mode === "login"
                  ? "border-[var(--color-accent-orange)] text-[var(--color-accent-orange-dark)]"
                  : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              Student Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setAuthError(null);
              }}
              className={`flex-1 pb-2.5 text-[14px] font-medium border-b-2 ${
                mode === "register"
                  ? "border-[var(--color-accent-orange)] text-[var(--color-accent-orange-dark)]"
                  : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px]">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {mode === "register" ? (
              <>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ananya Verma"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@school.edu"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Class / Track
                  </label>
                  <select
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                  >
                    {Array.from({ length: 10 }, (_, i) => `Class ${i + 1}`).map((c) => (
                      <option key={c} value={c}>
                        {c} (NCERT)
                      </option>
                    ))}
                    <option value="JEE">JEE Preparation</option>
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                  Student ID or Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="STU-C1-001 or STU-JEE-001"
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
              </div>
            )}

            <div>
              <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[16px] font-medium"
            >
              {authSubmitting ? "Please wait..." : mode === "login" ? "Sign In" : "Register & Sign In"}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)] space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-[var(--color-text-primary)]">
                  Quick Demo Login (Class 1–10):
                </p>
                <select
                  value={demoStudentClass}
                  onChange={(e) => setDemoStudentClass(e.target.value)}
                  className="px-2 py-1 rounded-[6px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[12px]"
                >
                  {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
                    <option key={n} value={n}>
                      Class {n}
                    </option>
                  ))}
                  <option value="JEE">JEE</option>
                </select>
              </div>
              {demoStudentClass === "JEE" ? (
                <button
                  type="button"
                  onClick={() => {
                    setIdentifier("STU-JEE-001");
                    setPassword("student123");
                  }}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-[8px] bg-[var(--color-surface-blue)] text-[var(--color-text-primary)] font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  JEE Student (STU-JEE-001)
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIdentifier(`STU-C${demoStudentClass}-01`);
                      setPassword("student123");
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-[8px] bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Student 1 (STU-C{demoStudentClass}-01)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIdentifier(`STU-C${demoStudentClass}-02`);
                      setPassword("student123");
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-[8px] bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Student 2 (STU-C{demoStudentClass}-02)
                  </button>
                </div>
              )}
            </div>
          )}
      </PortalLoginLayout>
    );
  }

  if (user.role !== "student") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] px-4">
        <div className="max-w-md w-full bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] rounded-[16px] p-6 text-center shadow-[var(--shadow-md)]">
          <ShieldAlert className="w-10 h-10 text-[var(--color-accent-orange)] mx-auto mb-3" />
          <h2 className="text-[18px] font-semibold">
            {user.role.toUpperCase()} Session Active
          </h2>
          <p className="text-[14px] text-[var(--color-text-secondary)] mt-1 mb-5">
            You are signed in as <span className="font-medium">{user.name}</span>.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              to={user.role === "teacher" ? "/teacher" : user.role === "ceo" ? "/ceo" : "/admin"}
              className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              Open My Dashboard
            </Link>
            <button
              onClick={logout}
              className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isClass1 = user.class_level === "Class 1";

  return (
    <div className="min-h-screen bg-[var(--color-bg-subtle)]">
      <header className="bg-[var(--color-bg-white)] border-b border-[var(--color-surface-border)] sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-[8px] bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[16px] font-semibold text-[var(--color-text-primary)] block leading-tight">
                  Smart School 360°
                </span>
                <span className="text-[11px] text-[var(--color-text-muted)] hidden sm:block leading-tight">
                  Student Portal
                </span>
              </div>
            </div>

            <nav className="flex items-center gap-1 bg-[var(--color-bg-subtle)] p-1 rounded-[50px] border border-[var(--color-surface-border)]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("homework");
                  setActiveHomework(null);
                }}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold ${
                  activeTab === "homework"
                    ? "bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                My Homework
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("study_plan");
                  setActiveHomework(null);
                }}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold ${
                  activeTab === "study_plan"
                    ? "bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                AI Study Plan
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("exams")}
                className={`px-3.5 py-1.5 rounded-[50px] text-[13px] font-semibold ${
                  activeTab === "exams"
                    ? "bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                Examinations
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3 relative">
            <button
              type="button"
              onClick={() => setShowNotifs((v) => !v)}
              className="relative p-2 rounded-[8px] border border-[var(--color-surface-border)] hover:bg-[var(--color-bg-muted)]"
              title="Notifications"
            >
              <Bell className="w-4 h-4 text-[var(--color-text-primary)]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--color-accent-orange)] text-[var(--color-bg-white)] text-[10px] flex items-center justify-center font-semibold">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifs && (
              <div className="absolute right-0 top-12 w-80 bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-xl)] p-4 z-20 space-y-2">
                <div className="text-[14px] font-semibold">Notifications</div>
                {notifications.length === 0 ? (
                  <p className="text-[12px] text-[var(--color-text-muted)]">No notifications yet.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-2">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={async () => {
                          if (n.is_read === 0) {
                            await homeworkApi.markNotificationRead(n.id);
                            await loadStudentData();
                          }
                          setShowNotifs(false);
                        }}
                        className={`w-full text-left p-2.5 rounded-[8px] border text-[12px] ${
                          n.is_read === 0
                            ? "bg-[var(--color-bg-cream)] border-[var(--color-accent-orange)]"
                            : "bg-[var(--color-bg-subtle)] border-[var(--color-surface-border)]"
                        }`}
                      >
                        <div className="font-semibold text-[var(--color-text-primary)]">{n.title}</div>
                        <div className="text-[var(--color-text-secondary)] mt-0.5">{n.message}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="text-right hidden sm:block">
              <div className="text-[14px] font-medium text-[var(--color-text-primary)]">
                {user.name}
              </div>
              <div className="text-[12px] text-[var(--color-text-muted)]">
                {user.user_code} · {user.class_level || "Student"}
              </div>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px] font-medium hover:bg-[var(--color-bg-muted)]"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Welcome & Status Summary */}
        <section
          className={`rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-6 ${
            isClass1 ? "bg-[var(--color-bg-peach)]" : "bg-[var(--color-bg-white)]"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] mb-2">
                {isClass1 ? "Class 1 · Simple Learning Mode" : `${user.class_level || "Student"} · Tablet Mode`}
              </span>
              <h1 className="text-[32px] leading-[38.4px] font-semibold text-[var(--color-text-primary)]">
                {isClass1 ? `Hi ${user.name.split(" ")[0]}!` : `Welcome, ${user.name.split(" ")[0]}`}
              </h1>
              <p className="text-[14px] text-[var(--color-text-secondary)] mt-1">
                {isClass1
                  ? "Look at your homework cards below. Tap a card to finish and send a photo!"
                  : "Review your assigned syllabus tasks, submit solutions, and track teacher feedback."}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-2.5 shrink-0">
              <div className="px-3 py-2.5 rounded-[8px] bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] text-center">
                <div className="text-[18px] font-semibold">{hwStats.pending}</div>
                <div className="text-[11px] text-[var(--color-text-muted)]">To Do</div>
              </div>
              <div className="px-3 py-2.5 rounded-[8px] bg-[var(--color-surface-blue)] text-center">
                <div className="text-[18px] font-semibold">{hwStats.submitted}</div>
                <div className="text-[11px] text-[var(--color-text-secondary)]">Reviewing</div>
              </div>
              <div className="px-3 py-2.5 rounded-[8px] bg-[var(--color-bg-cream)] text-center">
                <div className="text-[18px] font-semibold">{hwStats.correction}</div>
                <div className="text-[11px] text-[var(--color-text-secondary)]">Fix Needed</div>
              </div>
              <div className="px-3 py-2.5 rounded-[8px] bg-[var(--color-bg-mint)] text-center">
                <div className="text-[18px] font-semibold">{hwStats.completed}</div>
                <div className="text-[11px] text-[var(--color-text-secondary)]">Done</div>
              </div>
            </div>
          </div>
        </section>

        {hwMessage && (
          <div className="p-4 rounded-[8px] bg-[var(--color-bg-mint)] border border-[var(--color-surface-border)] text-[14px] flex justify-between">
            <span>{hwMessage}</span>
            <button onClick={() => setHwMessage(null)} className="underline text-[12px]">
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: HOMEWORK */}
        {activeTab === "homework" && !activeHomework && (
          <div className="grid gap-5 sm:grid-cols-2">
            {homeworks.length === 0 ? (
              <div className="sm:col-span-2 bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-10 text-center text-[14px] text-[var(--color-text-muted)]">
                No homework assigned for {user.class_level || "your class"} yet.
              </div>
            ) : (
              homeworks.map((hw) => {
                const sub = submissionByHwId[hw.id];
                const status = sub?.status || "pending";
                const needsFix = status === "correction_required";
                const isDone = status === "completed";

                return (
                  <div
                    key={hw.id}
                    className={`rounded-[16px] border p-6 flex flex-col justify-between shadow-[var(--shadow-md)] ${
                      needsFix
                        ? "bg-[var(--color-bg-cream)] border-[var(--color-accent-orange)]"
                        : "bg-[var(--color-bg-white)] border-[var(--color-surface-border)]"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                          {hw.title}
                        </h2>
                        <span
                          className={`px-2.5 py-1 rounded-[50px] text-[12px] font-medium shrink-0 ${
                            isDone
                              ? "bg-[var(--color-bg-mint)]"
                              : needsFix
                              ? "bg-[var(--color-accent-orange)] text-[var(--color-bg-white)]"
                              : status === "submitted"
                              ? "bg-[var(--color-surface-blue)]"
                              : "bg-[var(--color-bg-muted)]"
                          }`}
                        >
                          {isDone
                            ? isClass1
                              ? "All Done!"
                              : "Completed"
                            : needsFix
                            ? isClass1
                              ? "Fix & Send Again"
                              : "Correction Required"
                            : status === "submitted"
                            ? "Submitted"
                            : isClass1
                            ? "New Homework"
                            : "Pending"}
                        </span>
                      </div>

                      <div className="text-[12px] text-[var(--color-text-muted)] mt-1">
                        {hw.subject}
                        {hw.chapter_number ? ` · Chapter ${hw.chapter_number}` : ""}
                        {hw.teacher_name ? ` · Assigned by ${hw.teacher_name}` : ""}
                      </div>

                      {hw.instructions && (
                        <p className="text-[14px] text-[var(--color-text-secondary)] mt-3">
                          {hw.instructions}
                        </p>
                      )}

                      {needsFix && (sub?.pending_highlights || sub?.teacher_feedback) && (
                        <div className="mt-3 p-3 rounded-[8px] bg-[var(--color-bg-white)] border border-[var(--color-accent-orange)] text-[12px] space-y-1">
                          <div className="font-semibold flex items-center gap-1 text-[var(--color-accent-orange-dark)]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Teacher Asked for Correction:
                          </div>
                          <div>{sub.pending_highlights || sub.teacher_feedback}</div>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)]">
                      {isDone ? (
                        <div className="text-[13px] font-medium text-[var(--color-text-primary)] flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-[var(--color-accent-teal)]" />
                          Completed! {sub?.teacher_feedback ? `— "${sub.teacher_feedback}"` : ""}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openHomeworkWorkspace(hw)}
                          className={`w-full py-3 px-4 rounded-[8px] text-[var(--color-bg-white)] font-medium ${
                            isClass1 ? "text-[16px]" : "text-[14px]"
                          } ${
                            needsFix
                              ? "bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)]"
                              : "bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)]"
                          }`}
                        >
                          {needsFix
                            ? isClass1
                              ? "Fix Homework Now"
                              : "Review Feedback & Resubmit"
                            : status === "submitted"
                            ? "View / Update Submission"
                            : isClass1
                            ? "Open My Homework"
                            : "Open & Solve"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* HOMEWORK WORKSPACE */}
        {activeTab === "homework" && activeHomework && (
          <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--color-bg-muted)] pb-4">
              <div>
                <h2 className="text-[20px] font-semibold text-[var(--color-text-primary)]">
                  {activeHomework.title}
                </h2>
                <p className="text-[12px] text-[var(--color-text-muted)]">
                  {activeHomework.subject}
                  {activeHomework.chapter_title ? ` · ${activeHomework.chapter_title}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiTutorOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] text-[13px] font-medium"
                >
                  <Bot className="w-4 h-4 text-[var(--color-accent-purple)]" />
                  Ask AI Teacher
                </button>
                <button
                  type="button"
                  onClick={() => setActiveHomework(null)}
                  className="px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                >
                  Back
                </button>
              </div>
            </div>

            {activeHomework.chapter_summary && (
              <div className="p-4 rounded-[8px] bg-[var(--color-surface-blue)] text-[13px] text-[var(--color-text-primary)]">
                <span className="font-semibold">Linked Textbook Reference: </span>
                {activeHomework.chapter_summary}
              </div>
            )}

            {activeHomework.selected_questions && activeHomework.selected_questions.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                    Interactive Questions
                  </h3>
                  <span className="px-3 py-1 rounded-[50px] bg-[var(--color-bg-mint)] text-[12px] font-medium text-[var(--color-text-primary)]">
                    {
                      activeHomework.selected_questions.filter(
                        (_, i) => (hwQuestionAnswers[i] || "").trim().length > 0
                      ).length
                    }{" "}
                    / {activeHomework.selected_questions.length} Answered
                  </span>
                </div>
                <div className="h-1.5 rounded-[50px] bg-[var(--color-bg-muted)] overflow-hidden">
                  <div
                    className="h-1.5 bg-[var(--color-accent-purple)] transition-all duration-300"
                    style={{
                      width: `${
                        (activeHomework.selected_questions.filter(
                          (_, i) => (hwQuestionAnswers[i] || "").trim().length > 0
                        ).length /
                          activeHomework.selected_questions.length) *
                        100
                      }%`,
                    }}
                  />
                </div>

                {activeHomework.selected_questions.map((q, idx) => {
                  const selectedVal = hwQuestionAnswers[idx] || "";
                  const hasOptions = Array.isArray(q.options) && q.options.length > 0;
                  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

                  return (
                    <div
                      key={idx}
                      className={`p-4 rounded-[16px] border transition-all ${
                        selectedVal
                          ? "border-[var(--color-accent-purple)] bg-[var(--color-bg-white)] shadow-[var(--shadow-sm)]"
                          : "border-[var(--color-surface-border)] bg-[var(--color-bg-subtle)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="text-[15px] font-semibold text-[var(--color-text-primary)]">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 mr-2 rounded-[4px] bg-[var(--color-surface-blue)] text-[12px]">
                            Q{q.question_number ?? idx + 1}
                          </span>
                          {q.question_text}
                        </div>
                        {q.marks && (
                          <span className="text-[12px] text-[var(--color-text-muted)] shrink-0">
                            {q.marks} {q.marks === 1 ? "Mark" : "Marks"}
                          </span>
                        )}
                      </div>

                      {hasOptions ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {q.options!.map((opt, oIdx) => {
                            const isSelected = selectedVal === opt;
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() =>
                                  setHwQuestionAnswers((prev) => ({ ...prev, [idx]: opt }))
                                }
                                className={`flex items-center gap-2.5 p-3 rounded-[8px] border text-left text-[14px] transition-all ${
                                  isSelected
                                    ? "border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] font-medium shadow-[var(--shadow-sm)]"
                                    : "border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[var(--color-text-secondary)] hover:border-[var(--color-accent-violet)] hover:bg-[var(--color-bg-peach)]"
                                }`}
                              >
                                <span
                                  className={`w-6 h-6 rounded-[6px] flex items-center justify-center text-[12px] font-semibold shrink-0 border ${
                                    isSelected
                                      ? "bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] border-[var(--color-accent-purple)]"
                                      : "bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-surface-border)]"
                                  }`}
                                >
                                  {letters[oIdx] || oIdx + 1}
                                </span>
                                <span className="flex-1">{opt}</span>
                                {isSelected && (
                                  <CheckCircle2 className="w-4 h-4 text-[var(--color-accent-purple)] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={selectedVal}
                          onChange={(e) =>
                            setHwQuestionAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          placeholder="Type your answer for this question..."
                          className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {activeHomework.attachments && activeHomework.attachments.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[14px] font-semibold">Teacher Attachments</h3>
                <div className="flex flex-wrap gap-2">
                  {activeHomework.attachments.map((att, idx) => (
                    <a
                      key={idx}
                      href={getMediaFileUrl(att.file_path)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--color-surface-lavender)] text-[12px] font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {att.title}
                    </a>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmitHomework} className="space-y-4 pt-2 border-t border-[var(--color-bg-muted)]">
              <div>
                <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                  {isClass1 ? "Write your answer here (or ask a parent to help)" : "Your Solution / Working Steps"}
                </label>
                <textarea
                  rows={isClass1 ? 3 : 6}
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Type your answers here..."
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                />
              </div>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] border border-dashed border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)] text-[14px] font-medium cursor-pointer">
                  <Camera className="w-4 h-4 text-[var(--color-accent-purple)]" />
                  {uploadingFile
                    ? "Uploading..."
                    : isClass1
                    ? "Take / Upload Notebook Photo"
                    : "Upload Solution Sheet (Photo / PDF)"}
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    className="hidden"
                    onChange={(e) => void handleStudentFileUpload(e.target.files?.[0] || null)}
                  />
                </label>

                {uploadedFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {uploadedFiles.map((f, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[50px] bg-[var(--color-bg-mint)] text-[12px]"
                      >
                        {f.title}
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedFiles((prev) => prev.filter((_, idx) => idx !== i))
                          }
                          className="font-bold"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  submittingHw ||
                  (!answerText.trim() &&
                    uploadedFiles.length === 0 &&
                    Object.values(hwQuestionAnswers).every((v) => !v.trim()))
                }
                className="inline-flex items-center gap-2 py-3 px-6 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 text-[var(--color-bg-white)] text-[16px] font-medium"
              >
                <Send className="w-4 h-4" />
                {submittingHw ? "Sending..." : "Submit Homework to Teacher"}
              </button>
            </form>
          </section>
        )}

        {/* TAB: AI STUDY & REVISION PLAN (Section 09) */}
        {activeTab === "study_plan" && (
          <div className="space-y-6">
            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <div>
                <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                  AI Study &amp; Revision Planner
                </h2>
                <p className="text-[13px] text-[var(--color-text-muted)]">
                  AI suggests a realistic study plan with breaks based on your pending work. You can accept, complete, or skip any item.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setGeneratingPlan(true);
                  setHwMessage(null);
                  try {
                    const items = await homeworkApi.generateStudyPlan(studyMinutes, studyGoal);
                    setStudyPlan(items);
                  } catch (err) {
                    setHwMessage(
                      err instanceof Error ? err.message : "Could not generate study plan"
                    );
                  } finally {
                    setGeneratingPlan(false);
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Available Minutes Today
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    value={studyMinutes}
                    onChange={(e) => setStudyMinutes(Number(e.target.value) || 60)}
                    className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[12px] font-medium text-[var(--color-text-secondary)] mb-1">
                    Today&apos;s Goal (optional)
                  </label>
                  <input
                    type="text"
                    value={studyGoal}
                    onChange={(e) => setStudyGoal(e.target.value)}
                    placeholder="e.g. Finish Chapter 3 and revise counting"
                    className="w-full px-3 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={generatingPlan}
                  className="py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-purple)] hover:bg-[var(--color-accent-indigo)] disabled:opacity-50 text-[var(--color-bg-white)] text-[14px] font-medium"
                >
                  {generatingPlan ? "Planning..." : "Suggest Study Plan"}
                </button>
              </form>
            </section>

            <div className="space-y-3">
              {studyPlan.length === 0 ? (
                <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-8 text-center text-[14px] text-[var(--color-text-muted)]">
                  Click &quot;Suggest Study Plan&quot; above to generate a personalized schedule with breaks.
                </div>
              ) : (
                studyPlan.map((item) => (
                  <div
                    key={item.id}
                    className={`p-4 rounded-[12px] border flex flex-wrap items-center justify-between gap-4 ${
                      item.task_type === "break"
                        ? "bg-[var(--color-bg-cream)] border-[var(--color-accent-orange)]"
                        : item.status === "completed"
                        ? "bg-[var(--color-bg-mint)] border-[var(--color-surface-border)]"
                        : "bg-[var(--color-bg-white)] border-[var(--color-surface-border)]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-[50px] bg-[var(--color-surface-blue)] text-[11px] font-medium">
                          {item.task_type.toUpperCase()} · {item.duration_minutes} min
                        </span>
                        <span className="text-[12px] text-[var(--color-text-muted)]">
                          {item.subject}
                        </span>
                      </div>
                      <div className="font-semibold text-[15px] text-[var(--color-text-primary)] mt-1">
                        {item.title}
                      </div>
                      {item.reason && (
                        <div className="text-[12px] text-[var(--color-text-secondary)] mt-0.5">
                          Why: {item.reason}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {item.status === "suggested" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const upd = await homeworkApi.updateStudyPlanStatus(item.id, "accepted");
                            setStudyPlan((prev) => prev.map((x) => (x.id === item.id ? upd : x)));
                          }}
                          className="px-3 py-1.5 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] text-[12px] font-medium"
                        >
                          Accept
                        </button>
                      )}
                      {item.status !== "completed" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const upd = await homeworkApi.updateStudyPlanStatus(item.id, "completed");
                            setStudyPlan((prev) => prev.map((x) => (x.id === item.id ? upd : x)));
                          }}
                          className="px-3 py-1.5 rounded-[8px] bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] text-[12px] font-medium border border-[var(--color-surface-border)]"
                        >
                          Mark Done
                        </button>
                      )}
                      {item.status !== "skipped" && item.status !== "completed" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const upd = await homeworkApi.updateStudyPlanStatus(item.id, "skipped");
                            setStudyPlan((prev) => prev.map((x) => (x.id === item.id ? upd : x)));
                          }}
                          className="px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[12px]"
                        >
                          Skip
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: EXAMINATIONS (Existing Standalone Exam Portal) */}
        {activeTab === "exams" && (
          <>
            {examsError && (
              <div className="p-4 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px]">
                {examsError}
              </div>
            )}

            {examsLoading ? (
              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-10 text-center text-[14px] text-[var(--color-text-muted)]">
                Loading published examinations...
              </div>
            ) : exams.length === 0 ? (
              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-12 text-center">
                <FileText className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
                <h3 className="text-[18px] font-semibold">No Examinations Published Yet</h3>
                <p className="text-[14px] text-[var(--color-text-muted)] mt-1">
                  Check back later when your instructor publishes an examination.
                </p>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2">
                {exams.map((exam) => {
                  const isSubmitted = exam.submission_status === "submitted";
                  const isInProgress = exam.submission_status === "in_progress";
                  return (
                    <div
                      key={exam.id}
                      className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-6 flex flex-col justify-between shadow-[var(--shadow-md)]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="text-[18px] font-semibold">{exam.title}</h2>
                          {isSubmitted ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-bg-mint)]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Submitted
                            </span>
                          ) : isInProgress ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-bg-cream)]">
                              <Clock className="w-3.5 h-3.5" />
                              In Progress
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)]">
                            <HelpCircle className="w-3.5 h-3.5 text-[var(--color-accent-blue)]" />
                            {exam.total_questions} Questions
                          </span>
                          {exam.total_marks !== null && exam.total_marks > 0 && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)]">
                              <Award className="w-3.5 h-3.5 text-[var(--color-accent-purple)]" />
                              {exam.total_marks} Marks
                            </span>
                          )}
                          {exam.published_at && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)]">
                              <Calendar className="w-3.5 h-3.5" />
                              {new Date(exam.published_at).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mt-6 pt-4 border-t border-[var(--color-bg-muted)]">
                        {isSubmitted ? (
                          <button
                            disabled
                            className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)] text-[14px] cursor-not-allowed"
                          >
                            Examination Completed
                          </button>
                        ) : (
                          <button
                            onClick={() => navigate(`/exam/${exam.id}`)}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] text-[var(--color-bg-white)] text-[14px] font-medium"
                          >
                            <Play className="w-4 h-4" />
                            {isInProgress ? "Resume Examination" : "Start Examination"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      <StudentAiTutor
        studentName={user.name}
        classLevel={user.class_level}
        activeHomework={activeHomework}
        isOpen={aiTutorOpen}
        onOpenChange={setAiTutorOpen}
      />
    </div>
  );
}
