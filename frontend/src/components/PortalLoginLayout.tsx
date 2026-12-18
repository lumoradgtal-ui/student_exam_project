import React from "react";
import { Link } from "react-router-dom";
import { BookOpen, CheckCircle2, GraduationCap, ShieldCheck, Sparkles } from "lucide-react";

interface FeatureHighlight {
  title: string;
  description: string;
}

interface PortalLoginLayoutProps {
  portalName: string;
  badgeText: string;
  headline: string;
  subtitle: string;
  accentBgClass: string;
  accentTextClass: string;
  icon: React.ReactNode;
  highlights: FeatureHighlight[];
  activePortal: "student" | "teacher" | "ceo" | "admin";
  children: React.ReactNode;
}

export default function PortalLoginLayout({
  portalName,
  badgeText,
  headline,
  subtitle,
  accentBgClass,
  accentTextClass,
  icon,
  highlights,
  activePortal,
  children,
}: PortalLoginLayoutProps) {
  const portals: Array<{ id: "student" | "teacher" | "ceo" | "admin"; label: string; to: string }> = [
    { id: "student", label: "Student", to: "/" },
    { id: "teacher", label: "Teacher", to: "/teacher" },
    { id: "ceo", label: "CEO", to: "/ceo" },
    { id: "admin", label: "Admin", to: "/admin" },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-bg-subtle)] flex flex-col justify-between">
      {/* Top minimal brand bar */}
      <header className="w-full bg-[var(--color-bg-white)] border-b border-[var(--color-surface-border)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[8px] bg-[var(--color-accent-purple)] text-[var(--color-bg-white)] flex items-center justify-center shadow-[var(--shadow-sm)]">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[16px] font-semibold text-[var(--color-text-primary)] leading-tight">
                Smart School 360°
              </div>
              <div className="text-[12px] text-[var(--color-text-muted)] leading-tight">
                AI-Powered Learning &amp; Examinations
              </div>
            </div>
          </div>

          <nav className="hidden sm:flex items-center gap-1.5 bg-[var(--color-bg-subtle)] p-1 rounded-[50px] border border-[var(--color-surface-border)]">
            {portals.map((p) => (
              <Link
                key={p.id}
                to={p.to}
                className={`px-3.5 py-1.5 rounded-[50px] text-[12px] font-semibold ${
                  activePortal === p.id
                    ? "bg-[var(--color-text-primary)] text-[var(--color-bg-white)]"
                    : "text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-muted)]"
                }`}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {/* Main split showcase */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Product Storytelling Panel */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[50px] bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)]">
              <span className={`w-6 h-6 rounded-[50%] flex items-center justify-center ${accentBgClass} ${accentTextClass}`}>
                {icon}
              </span>
              <span className="text-[12px] font-semibold text-[var(--color-text-primary)]">
                {badgeText}
              </span>
            </div>

            <div className="space-y-3">
              <h1 className="text-[28px] sm:text-[32px] font-semibold text-[var(--color-text-primary)] leading-[38.4px] tracking-tight">
                {headline}
              </h1>
              <p className="text-[16px] text-[var(--color-text-secondary)] leading-[24px]">
                {subtitle}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {highlights.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 p-4 rounded-[16px] bg-[var(--color-bg-white)] border border-[var(--color-surface-border)] shadow-[var(--shadow-sm)]"
                >
                  <div className={`mt-0.5 p-1.5 rounded-[8px] shrink-0 ${accentBgClass} ${accentTextClass}`}>
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--color-text-primary)]">
                      {item.title}
                    </div>
                    <div className="text-[12px] text-[var(--color-text-muted)] mt-0.5 leading-[18px]">
                      {item.description}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[12px] text-[var(--color-text-muted)] pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent-purple)]" />
                NCERT Textbook Grounded AI
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-accent-teal)]" />
                Role-Based Access Control
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[var(--color-accent-orange)]" />
                Class 1 to Class 10
              </span>
            </div>
          </div>

          {/* Right: Login Card */}
          <div className="lg:col-span-6">
            <div className="bg-[var(--color-bg-white)] rounded-[24px] border border-[var(--color-surface-border)] shadow-[var(--shadow-lg)] p-6 sm:p-8">
              <div className="mb-6">
                <span className={`inline-block px-3 py-1 rounded-[50px] text-[12px] font-semibold mb-2 ${accentBgClass} ${accentTextClass}`}>
                  {portalName}
                </span>
                <h2 className="text-[20px] font-semibold text-[var(--color-text-primary)]">
                  Sign in to continue
                </h2>
              </div>
              {children}
            </div>

            {/* Mobile portal switcher */}
            <div className="mt-5 flex sm:hidden flex-wrap justify-center gap-2">
              {portals.map((p) => (
                <Link
                  key={p.id}
                  to={p.to}
                  className={`px-3 py-1.5 rounded-[50px] text-[12px] font-semibold border ${
                    activePortal === p.id
                      ? "bg-[var(--color-text-primary)] text-[var(--color-bg-white)] border-[var(--color-text-primary)]"
                      : "bg-[var(--color-bg-white)] text-[var(--color-text-secondary)] border-[var(--color-surface-border)]"
                  }`}
                >
                  {p.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
