import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  LogOut,
  Play,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { authApi, studentApi } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { ExaminationStudent } from "../types";

export default function StudentHomePage() {
  const { user, isLoading, setSession, logout } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [exams, setExams] = useState<ExaminationStudent[]>([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || user.role !== "student") return;
    let active = true;
    async function loadExams() {
      setExamsLoading(true);
      setExamsError(null);
      try {
        const data = await studentApi.listPublishedExaminations();
        if (active) setExams(data);
      } catch (err) {
        if (active) setExamsError(err instanceof Error ? err.message : "Failed to load examinations");
      } finally {
        if (active) setExamsLoading(false);
      }
    }
    loadExams();
    return () => {
      active = false;
    };
  }, [user]);

  const stats = useMemo(() => {
    const completed = exams.filter((e) => e.submission_status === "submitted").length;
    const inProgress = exams.filter((e) => e.submission_status === "in_progress").length;
    const available = exams.length - completed;
    return { total: exams.length, available, inProgress, completed };
  }, [exams]);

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
        });
        setSession(res);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const fillSampleStudent = () => {
    setMode("login");
    setIdentifier("STU-001");
    setPassword("student123");
    setAuthError(null);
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
      <div className="min-h-screen flex flex-col justify-center items-center bg-slate-50 px-4 py-12">
        <div className="w-full max-w-md bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-md)] p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 rounded-[8px] bg-indigo-50 text-indigo-600">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-[18px] leading-[27px] font-bold text-slate-900">
                Student Examination Portal
              </h1>
              <p className="text-[14px] leading-[21.6px] text-slate-500">
                Sign in to view and attend examinations
              </p>
            </div>
          </div>

          <div className="flex border-b border-slate-200 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setAuthError(null);
              }}
              className={`flex-1 pb-2.5 text-[14px] font-medium border-b-2 ${
                mode === "login"
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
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
                  ? "border-indigo-600 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-[8px] bg-red-50 border border-red-200 text-[14px] text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {mode === "register" ? (
              <>
                <div>
                  <label className="block text-[14px] font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-slate-300 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@exam.edu"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-slate-300 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="block text-[14px] font-medium text-slate-700 mb-1">
                  Student ID or Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="STU-001 or student1@exam.edu"
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-slate-300 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}

            <div>
              <label className="block text-[14px] font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-slate-300 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 px-4 rounded-[8px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-text-light)] text-[16px] font-medium"
            >
              {authSubmitting
                ? "Please wait..."
                : mode === "login"
                ? "Sign In"
                : "Register & Sign In"}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-[14px] text-slate-500">
              <div>
                <p className="font-medium text-slate-700">Demo Account</p>
                <p className="text-xs mt-0.5">
                  <code className="bg-slate-100 px-1.5 py-0.5 rounded-[4px]">STU-001</code> /{" "}
                  <code className="bg-slate-100 px-1.5 py-0.5 rounded-[4px]">student123</code>
                </p>
              </div>
              <button
                type="button"
                onClick={fillSampleStudent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-medium shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-fill
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 text-[14px] text-slate-500">
          Are you an administrator or teacher?{" "}
          <Link to="/admin" className="text-indigo-600 hover:underline font-medium">
            Go to Admin Panel
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== "student") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-[var(--color-text-light)] border border-slate-200 rounded-[16px] p-6 text-center shadow-[var(--shadow-sm)]">
          <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h2 className="text-[18px] font-bold text-slate-900">Administrator Session Active</h2>
          <p className="text-[14px] text-slate-600 mt-1 mb-5">
            You are signed in as <span className="font-medium">{user.name}</span> ({user.role}).
            Student examinations require a student account.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              to="/admin"
              className="px-4 py-2 rounded-[8px] bg-indigo-600 text-[var(--color-text-light)] text-[14px] font-medium hover:bg-indigo-700"
            >
              Open Admin Panel
            </Link>
            <button
              onClick={logout}
              className="px-4 py-2 rounded-[8px] border border-slate-300 text-slate-700 text-[14px] font-medium hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-[var(--color-text-light)] border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-[8px] bg-indigo-50 text-indigo-600">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-[16px] font-bold text-slate-900">Online Examinations</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-[14px] font-medium text-slate-900">{user.name}</div>
              <div className="text-xs text-slate-500">Student ID: {user.user_code}</div>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-slate-200 text-[14px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Welcome & Status Summary */}
        <section className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 mb-2">
                Student ID: {user.user_code}
              </span>
              <h1 className="text-[32px] leading-[38.4px] font-bold text-slate-900">
                Welcome, {user.name.split(" ")[0]}
              </h1>
              <p className="text-[16px] leading-[25.6px] text-slate-500 mt-1">
                Select a published examination below. Your answers auto-save as you progress.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="px-4 py-3 rounded-[8px] bg-slate-50 border border-slate-200 text-center">
                <div className="text-[18px] font-bold text-slate-900">{stats.available}</div>
                <div className="text-xs text-slate-500">To Take</div>
              </div>
              <div className="px-4 py-3 rounded-[8px] bg-amber-50/70 border border-amber-200 text-center">
                <div className="text-[18px] font-bold text-amber-800">{stats.inProgress}</div>
                <div className="text-xs text-amber-700">In Progress</div>
              </div>
              <div className="px-4 py-3 rounded-[8px] bg-emerald-50/70 border border-emerald-200 text-center">
                <div className="text-[18px] font-bold text-emerald-800">{stats.completed}</div>
                <div className="text-xs text-emerald-700">Completed</div>
              </div>
            </div>
          </div>
        </section>

        {examsError && (
          <div className="p-4 rounded-[8px] bg-red-50 border border-red-200 text-[14px] text-red-700">
            {examsError}
          </div>
        )}

        {examsLoading ? (
          <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-10 text-center text-[14px] text-slate-500">
            Loading published examinations...
          </div>
        ) : exams.length === 0 ? (
          <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-12 text-center">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-[18px] font-medium text-slate-900">No Examinations Published Yet</h3>
            <p className="text-[14px] text-slate-500 mt-1">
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
                  className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 p-6 flex flex-col justify-between shadow-[var(--shadow-sm)] hover:shadow-[var(--shadow-md)] hover:border-slate-300"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-[18px] leading-[27px] font-bold text-slate-900">
                        {exam.title}
                      </h2>
                      {isSubmitted ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Submitted
                        </span>
                      ) : isInProgress ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                          <Clock className="w-3.5 h-3.5" />
                          In Progress
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                          Not Started
                        </span>
                      )}
                    </div>

                    {exam.instructions && (
                      <p className="text-[14px] leading-[21.6px] text-slate-600 mt-2 line-clamp-2">
                        {exam.instructions}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2.5 text-[14px]">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-slate-50 border border-slate-200 text-slate-700">
                        <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-medium">{exam.total_questions}</span>{" "}
                        {exam.total_questions === 1 ? "Question" : "Questions"}
                      </span>
                      {exam.total_marks !== null && exam.total_marks > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-slate-50 border border-slate-200 text-slate-700">
                          <Award className="w-3.5 h-3.5 text-slate-500" />
                          <span className="font-medium">{exam.total_marks}</span> Marks
                        </span>
                      )}
                      {exam.published_at && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-slate-50 border border-slate-200 text-slate-600">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {new Date(exam.published_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100">
                    {isSubmitted ? (
                      <button
                        disabled
                        className="w-full py-2.5 px-4 rounded-[8px] bg-slate-100 text-slate-500 text-[14px] font-medium cursor-not-allowed disabled:opacity-75"
                      >
                        Examination Completed
                      </button>
                    ) : (
                      <button
                        onClick={() => navigate(`/exam/${exam.id}`)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[8px] bg-indigo-600 hover:bg-indigo-700 text-[var(--color-text-light)] text-[14px] font-medium"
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
      </main>
    </div>
  );
}
