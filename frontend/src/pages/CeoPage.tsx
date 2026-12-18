import React, { useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  LogOut,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
} from "lucide-react";
import { authApi, ceoApi } from "../api/client";
import PortalLoginLayout from "../components/PortalLoginLayout";
import { useAuth } from "../context/AuthContext";
import type { CeoAnalytics } from "../types";

export default function CeoPage() {
  const { user, isLoading, setSession, logout } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [analytics, setAnalytics] = useState<CeoAnalytics | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoadingData(true);
    setError(null);
    try {
      const data = await ceoApi.getAnalytics();
      setAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load CEO analytics");
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (user && (user.role === "ceo" || user.role === "admin")) {
      void loadAnalytics();
    }
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await authApi.ceoLogin(identifier, password);
      setSession(res);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "CEO login failed");
    } finally {
      setAuthSubmitting(false);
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
        portalName="Executive CEO Dashboard"
        badgeText="School-Wide Live Telemetry"
        headline="Monitor every class, teacher, and student outcome in real time."
        subtitle="Track textbook digitisation, daily homework assignments, AI-assisted grading, and class-by-class completion rates from a single executive view."
        accentBgClass="bg-[var(--color-surface-blue)]"
        accentTextClass="text-[var(--color-accent-blue)]"
        icon={<BarChart3 className="w-3.5 h-3.5" />}
        activePortal="ceo"
        highlights={[
          {
            title: "Class-by-Class Completion Tracking",
            description: "Compare pending, submitted, correction-requested, and completed work across Class 1–10.",
          },
          {
            title: "Teacher & Student Workflow Visibility",
            description: "See active textbooks, chapter assignments, and submission velocity at a glance.",
          },
          {
            title: "Action-Needed Alerts",
            description: "Spot bottlenecks where submissions are waiting for review or corrections.",
          },
        ]}
      >
        {authError && (
            <div className="mb-4 p-3 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px]">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[14px] font-medium text-[var(--color-text-secondary)] mb-1">
                CEO Email or ID
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ceo@school.edu or CEO-001"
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
              className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--color-accent-blue)] hover:bg-[var(--color-accent-teal)] text-[var(--color-bg-white)] text-[14px] font-medium"
            >
              {authSubmitting ? "Signing In..." : "Sign In to CEO Dashboard"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[var(--color-bg-muted)] flex items-center justify-between gap-3 text-[12px] text-[var(--color-text-muted)]">
            <div>
              <span className="font-medium text-[var(--color-text-primary)]">Demo CEO:</span>{" "}
              <code>ceo@school.edu</code> / <code>ceo123</code>
            </div>
            <button
              type="button"
              onClick={() => {
                setIdentifier("ceo@school.edu");
                setPassword("ceo123");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[var(--color-surface-blue)] text-[var(--color-text-primary)] font-medium"
            >
              <Sparkles className="w-3 h-3 text-[var(--color-accent-blue)]" />
              Auto-fill
            </button>
          </div>
      </PortalLoginLayout>
    );
  }

  if (user.role !== "ceo" && user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg-subtle)] px-4">
        <div className="max-w-md w-full bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] rounded-[16px] p-6 text-center shadow-[var(--shadow-md)]">
          <Shield className="w-10 h-10 text-[var(--color-accent-orange)] mx-auto mb-3" />
          <h2 className="text-[18px] font-semibold">CEO Access Required</h2>
          <p className="text-[14px] text-[var(--color-text-secondary)] mt-1 mb-5">
            Please sign in with the CEO account to view system-wide analytics.
          </p>
          <button
            onClick={logout}
            className="px-4 py-2 rounded-[8px] border border-[var(--color-surface-border)] text-[14px]"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg-subtle)]">
      <header className="bg-[var(--color-bg-white)] border-b border-[var(--color-surface-border)] sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-[8px] bg-[var(--color-accent-blue)] text-[var(--color-bg-white)] shadow-[var(--shadow-sm)]">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <span className="font-semibold text-[16px] text-[var(--color-text-primary)] block leading-tight">
                Smart School 360°
              </span>
              <span className="text-[11px] text-[var(--color-text-muted)] hidden sm:block leading-tight">
                Main CEO Dashboard
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--color-surface-border)] text-[12px] font-medium hover:bg-[var(--color-bg-muted)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? "animate-spin" : ""}`} />
              Refresh
            </button>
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

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {error && (
          <div className="p-4 rounded-[8px] bg-[var(--color-surface-pink)] border border-[var(--color-accent-orange-dark)] text-[14px]">
            {error}
          </div>
        )}

        {analytics && (
          <>
            {/* Executive Overview Banner */}
            <section className="rounded-[20px] bg-[var(--color-text-primary)] text-[var(--color-bg-white)] p-6 sm:p-8 shadow-[var(--shadow-lg)]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[50px] bg-white/10 text-[12px] font-semibold mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--color-bg-mint)]" />
                    Executive Command View
                  </span>
                  <h1 className="text-[24px] sm:text-[28px] font-semibold leading-tight">
                    School-Wide Learning &amp; Completion Telemetry
                  </h1>
                  <p className="text-[14px] text-white/75 mt-1">
                    Live overview across {analytics.total_books} digitised books, {analytics.total_teachers} faculty, and {analytics.total_students} students.
                  </p>
                </div>
                <div className="bg-white/10 rounded-[16px] px-5 py-3.5 border border-white/15 shrink-0">
                  <div className="text-[12px] text-white/75">Overall Completion Rate</div>
                  <div className="text-[28px] font-semibold tabular-nums mt-0.5">
                    {analytics.completion_rate}%
                  </div>
                </div>
              </div>
            </section>

            {/* KPI Summary Cards */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5">
                <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-muted)]">
                  <BookOpen className="w-4 h-4 text-[var(--color-accent-purple)]" />
                  Digitised Syllabus
                </div>
                <div className="text-[28px] font-semibold text-[var(--color-text-primary)] mt-2">
                  {analytics.total_books} Books
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  {analytics.total_chapters} Chapters indexed
                </div>
              </div>

              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5">
                <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-muted)]">
                  <Activity className="w-4 h-4 text-[var(--color-accent-orange)]" />
                  Homeworks Assigned
                </div>
                <div className="text-[28px] font-semibold text-[var(--color-text-primary)] mt-2">
                  {analytics.total_homeworks_assigned}
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  {analytics.total_teachers} Teachers · {analytics.total_students} Students
                </div>
              </div>

              <div className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5">
                <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-muted)]">
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-accent-teal)]" />
                  Completion Rate
                </div>
                <div className="text-[28px] font-semibold text-[var(--color-text-primary)] mt-2">
                  {analytics.completion_rate}%
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  {analytics.status_counts.completed ?? 0} Completed submissions
                </div>
              </div>

              <div className="bg-[var(--color-bg-cream)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-5">
                <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-secondary)]">
                  <Users className="w-4 h-4 text-[var(--color-accent-orange-dark)]" />
                  Action Needed
                </div>
                <div className="text-[28px] font-semibold text-[var(--color-text-primary)] mt-2">
                  {(analytics.status_counts.submitted ?? 0) +
                    (analytics.status_counts.correction_required ?? 0)}
                </div>
                <div className="text-[12px] text-[var(--color-text-secondary)]">
                  {analytics.status_counts.submitted ?? 0} Awaiting review ·{" "}
                  {analytics.status_counts.correction_required ?? 0} In correction
                </div>
              </div>
            </section>

            {/* Class-wise Breakdown (Class 1 vs JEE) */}
            <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-4">
              <h2 className="text-[18px] font-semibold text-[var(--color-text-primary)]">
                Class-Wise Completion Analytics (Class 1 vs. JEE)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="bg-[var(--color-bg-subtle)] text-[12px] text-[var(--color-text-muted)] border-b border-[var(--color-surface-border)]">
                    <tr>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Assigned</th>
                      <th className="px-4 py-3">Pending</th>
                      <th className="px-4 py-3">Submitted</th>
                      <th className="px-4 py-3">Correction</th>
                      <th className="px-4 py-3">Completed</th>
                      <th className="px-4 py-3">Completion %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-bg-muted)]">
                    {analytics.by_class.map((row) => (
                      <tr key={row.class_level}>
                        <td className="px-4 py-3 font-semibold">{row.class_level}</td>
                        <td className="px-4 py-3">{row.homeworks_assigned}</td>
                        <td className="px-4 py-3">{row.pending}</td>
                        <td className="px-4 py-3">{row.submitted}</td>
                        <td className="px-4 py-3">{row.correction_required}</td>
                        <td className="px-4 py-3 font-semibold">{row.completed}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-2 rounded-full bg-[var(--color-bg-muted)] overflow-hidden">
                              <div
                                className="h-2 bg-[var(--color-accent-purple)]"
                                style={{ width: `${row.completion_rate}%` }}
                              />
                            </div>
                            <span className="text-[12px] font-medium">{row.completion_rate}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Teacher Workflow & Recent Activity */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-3">
                <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                  Teacher Workflow Tracking
                </h2>
                <div className="space-y-2.5">
                  {analytics.by_teacher.map((t) => (
                    <div
                      key={t.teacher_id}
                      className="p-3.5 rounded-[8px] border border-[var(--color-surface-border)] flex items-center justify-between"
                    >
                      <div>
                        <div className="font-medium text-[14px]">{t.teacher_name}</div>
                        <div className="text-[12px] text-[var(--color-text-muted)]">
                          {t.teacher_code}
                        </div>
                      </div>
                      <div className="text-right text-[12px] space-y-0.5">
                        <div>
                          Assigned: <span className="font-semibold">{t.homeworks_assigned}</span>
                        </div>
                        <div>
                          Reviewed: <span className="font-semibold">{t.submissions_reviewed}</span>{" "}
                          · Completed: <span className="font-semibold">{t.completed_count}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-[var(--color-bg-white)] rounded-[16px] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)] p-6 space-y-3">
                <h2 className="text-[16px] font-semibold text-[var(--color-text-primary)]">
                  Recent Student &amp; Review Activity
                </h2>
                <div className="space-y-2.5 max-h-72 overflow-y-auto">
                  {analytics.recent_activity.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-[8px] bg-[var(--color-bg-subtle)] border border-[var(--color-surface-border)] flex items-center justify-between gap-3 text-[12px]"
                    >
                      <div>
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {item.student_name} ({item.class_level})
                        </div>
                        <div className="text-[var(--color-text-muted)]">{item.homework_title}</div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-[50px] bg-[var(--color-surface-lavender)] font-medium shrink-0">
                        {item.status.replace(/_/g, " ")}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
