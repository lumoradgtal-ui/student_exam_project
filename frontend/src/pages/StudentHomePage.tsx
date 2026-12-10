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
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] text-[14px]">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center bg-[var(--color-bg-subtle)] px-4 py-12">
        <div className="w-full max-w-md bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 rounded-[8px] bg-[var(--color-bg-peach)] text-[var(--color-accent-orange)]">
              <BookOpen className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-[20px] leading-[28px] font-semibold text-[var(--color-text-primary)]">
                Student Examination Portal
              </h1>
              <p className="text-[14px] leading-[21px] text-[var(--color-text-muted)]">
                Sign in to view and attend examinations
              </p>
            </div>
          </div>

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
            <div className="mb-4 p-3 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px] text-[var(--color-text-primary)]">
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
                    placeholder="e.g. Aarav Sharma"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] text-[var(--color-text-primary)]"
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
                    placeholder="student@exam.edu"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] text-[var(--color-text-primary)]"
                  />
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
                  placeholder="STU-001 or student1@exam.edu"
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] text-[var(--color-text-primary)]"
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
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--color-surface-border)] bg-[var(--color-bg-white)] text-[14px] text-[var(--color-text-primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-bg-white)] text-[16px] font-medium shadow-[var(--shadow-sm)]"
            >
              {authSubmitting
                ? "Please wait..."
                : mode === "login"
                ? "Sign In"
                : "Register & Sign In"}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)] flex items-center justify-between gap-3 text-[14px] text-[var(--color-text-muted)]">
              <div>
                <p className="font-medium text-[var(--color-text-primary)]">Demo Account</p>
                <p className="text-[12px] mt-0.5">
                  <code className="bg-[var(--color-bg-muted)] px-1.5 py-0.5 rounded-[4px] text-[var(--color-text-primary)]">
                    STU-001
                  </code>{" "}
                  /{" "}
                  <code className="bg-[var(--color-bg-muted)] px-1.5 py-0.5 rounded-[4px] text-[var(--color-text-primary)]">
                    student123
                  </code>
                </p>
              </div>
              <button
                type="button"
                onClick={fillSampleStudent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-accent-purple)] bg-[var(--color-surface-lavender)] hover:opacity-90 text-[var(--color-text-primary)] text-[12px] font-medium shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent-purple)]" />
                Auto-fill
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 text-[14px] text-[var(--color-text-muted)]">
          Are you an administrator or teacher?{" "}
          <Link
            to="/admin"
            className="text-[var(--color-accent-purple)] hover:underline font-medium"
          >
            Go to Admin Panel
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== "student") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] px-4">
        <div className="max-w-md w-full bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] rounded-[16px] p-6 text-center shadow-[var(--shadow-md)]">
          <ShieldAlert className="w-10 h-10 text-[var(--color-accent-orange)] mx-auto mb-3" />
          <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
            Administrator Session Active
          </h2>
          <p className="text-[14px] text-[var(--color-text-secondary)] mt-1 mb-5">
            You are signed in as <span className="font-medium">{user.name}</span> ({user.role}).
            Student examinations require a student account.
          </p>
          <div className="flex gap-3 justify-center">
            <Link
              to="/admin"
              className="px-4 py-2 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              Open Admin Panel
            </Link>
            <button
              onClick={logout}
              className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[var(--color-text-primary)] text-[14px] font-medium hover:bg-[var(--color-bg-muted)]"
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
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-[8px] bg-[var(--color-bg-peach)] text-[var(--color-accent-orange)]">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-[16px] font-semibold text-[var(--color-text-primary)]">
              Online Examinations
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-[14px] font-medium text-[var(--color-text-primary)]">
                {user.name}
              </div>
              <div className="text-[12px] text-[var(--color-text-muted)]">
                Student ID: {user.user_code}
              </div>
            </div>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[14px] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-muted)]"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Welcome & Status Summary */}
        <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-md)] p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-surface-lavender)] text-[var(--color-text-primary)] mb-2">
                Student ID: {user.user_code}
              </span>
              <h1 className="text-[32px] leading-[38.4px] font-semibold text-[var(--color-text-primary)]">
                Welcome, {user.name.split(" ")[0]}
              </h1>
              <p className="text-[14px] leading-[22.4px] text-[var(--color-text-secondary)] mt-1">
                Select a published examination below. Your answers auto-save as you progress.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="px-4 py-3 rounded-[8px] bg-[var(--color-surface-blue)] text-center">
                <div className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                  {stats.available}
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">To Take</div>
              </div>
              <div className="px-4 py-3 rounded-[8px] bg-[var(--color-bg-cream)] text-center">
                <div className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                  {stats.inProgress}
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">In Progress</div>
              </div>
              <div className="px-4 py-3 rounded-[8px] bg-[var(--color-bg-mint)] text-center">
                <div className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                  {stats.completed}
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">Completed</div>
              </div>
            </div>
          </div>
        </section>

        {examsError && (
          <div className="p-4 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px] text-[var(--color-text-primary)]">
            {examsError}
          </div>
        )}

        {examsLoading ? (
          <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-10 text-center text-[14px] text-[var(--color-text-muted)]">
            Loading published examinations...
          </div>
        ) : exams.length === 0 ? (
          <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-12 text-center">
            <FileText className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
            <h3 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
              No Examinations Published Yet
            </h3>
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
                  className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] p-6 flex flex-col justify-between shadow-[var(--shadow-md)] hover:border-[var(--color-accent-purple)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-[18px] leading-[24px] font-semibold text-[var(--color-text-primary)]">
                        {exam.title}
                      </h2>
                      {isSubmitted ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-bg-mint)] text-[var(--color-text-primary)] shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Submitted
                        </span>
                      ) : isInProgress ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-bg-cream)] text-[var(--color-text-primary)] shrink-0">
                          <Clock className="w-3.5 h-3.5" />
                          In Progress
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-[50px] text-[12px] font-medium bg-[var(--color-bg-muted)] text-[var(--color-text-secondary)] shrink-0">
                          Not Started
                        </span>
                      )}
                    </div>

                    {exam.instructions && (
                      <p className="text-[14px] leading-[21px] text-[var(--color-text-secondary)] mt-2 line-clamp-2">
                        {exam.instructions}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[var(--color-text-secondary)]">
                        <HelpCircle className="w-3.5 h-3.5 text-[var(--color-accent-blue)]" />
                        <span className="font-medium text-[var(--color-text-primary)]">
                          {exam.total_questions}
                        </span>{" "}
                        {exam.total_questions === 1 ? "Question" : "Questions"}
                      </span>
                      {exam.total_marks !== null && exam.total_marks > 0 && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[var(--color-text-secondary)]">
                          <Award className="w-3.5 h-3.5 text-[var(--color-accent-purple)]" />
                          <span className="font-medium text-[var(--color-text-primary)]">
                            {exam.total_marks}
                          </span>{" "}
                          Marks
                        </span>
                      )}
                      {exam.published_at && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] text-[var(--color-text-muted)]">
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
                        className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--color-bg-muted)] text-[var(--color-text-muted)] text-[14px] font-medium cursor-not-allowed disabled:opacity-80"
                      >
                        Examination Completed
                      </button>
                    ) : (
                      <button
                        onClick={() => navigate(`/exam/${exam.id}`)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-orange)] hover:bg-[var(--color-accent-orange-dark)] text-[var(--color-bg-white)] text-[14px] font-medium shadow-[var(--shadow-sm)]"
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
