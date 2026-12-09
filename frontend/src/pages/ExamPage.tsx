import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  RotateCcw,
  Send,
} from "lucide-react";
import { ApiError, studentApi } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type {
  ExaminationStudent,
  MatchOptions,
  QuestionStudent,
  QuestionType,
  Submission,
} from "../types";

const TYPE_HINTS: Record<QuestionType, string> = {
  mcq: "Select the single best option below.",
  true_false: "Choose either True or False.",
  fill_in_the_blanks: "Type the missing word or value in the field below.",
  match_the_following: "Pair each item on the left with its matching option on the right.",
  short_answer: "Write a concise response in a few sentences.",
  long_answer: "Provide a detailed response in the space below.",
};

function isAnswerFilled(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === "string") return val.trim().length > 0;
  if (typeof val === "object") {
    return Object.values(val as Record<string, unknown>).some(
      (v) => typeof v === "string" && v.trim().length > 0
    );
  }
  return true;
}

export default function ExamPage() {
  const { examId } = useParams<{ examId: string }>();
  const numericExamId = Number(examId);
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [exam, setExam] = useState<ExaminationStudent | null>(null);
  const [questions, setQuestions] = useState<QuestionStudent[]>([]);
  const [answers, setAnswers] = useState<Record<number, unknown>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<number, boolean>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [submitting, setSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<Submission | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "student") {
      navigate("/");
      return;
    }
    if (!numericExamId || Number.isNaN(numericExamId)) {
      setError("Invalid examination ID.");
      setLoading(false);
      return;
    }

    let active = true;
    async function initExam() {
      setLoading(true);
      setError(null);
      try {
        const data = await studentApi.startExamination(numericExamId);
        if (!active) return;
        setExam(data.examination);
        setQuestions(data.questions);
        const initialMap: Record<number, unknown> = {};
        for (const ans of data.submission.answers) {
          initialMap[ans.question_id] = ans.selected_answer;
        }
        setAnswers(initialMap);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 409) {
          try {
            const sub = await studentApi.getMySubmission(numericExamId);
            if (active && sub.status === "submitted") {
              setSubmittedRecord(sub);
              setLoading(false);
              return;
            }
          } catch {
            // fall through
          }
        }
        setError(err instanceof Error ? err.message : "Could not load examination");
      } finally {
        if (active) setLoading(false);
      }
    }
    initExam();
    return () => {
      active = false;
    };
  }, [authLoading, user, numericExamId, navigate]);

  const currentQuestion = questions[currentIndex];

  const answeredCount = useMemo(
    () => questions.filter((q) => isAnswerFilled(answers[q.id])).length,
    [questions, answers]
  );

  const flaggedCount = useMemo(
    () => questions.filter((q) => flaggedIds[q.id]).length,
    [questions, flaggedIds]
  );

  const persistAnswer = async (questionId: number, value: unknown) => {
    if (!numericExamId) return;
    setSaveState("saving");
    try {
      await studentApi.saveAnswer(numericExamId, questionId, value);
      setSaveState("saved");
    } catch {
      setSaveState("idle");
    }
  };

  const handleAnswerChange = (questionId: number, value: unknown, immediateSave = true) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    if (immediateSave) {
      void persistAnswer(questionId, value);
    }
  };

  const goToIndex = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    if (currentQuestion) {
      void persistAnswer(currentQuestion.id, answers[currentQuestion.id] ?? null);
    }
    setCurrentIndex(nextIdx);
  };

  // Keyboard arrow navigation when not typing in an input/textarea/select
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showConfirmModal || submittedRecord || questions.length === 0) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowLeft" && currentIndex > 0) {
        e.preventDefault();
        goToIndex(currentIndex - 1);
      } else if (e.key === "ArrowRight" && currentIndex < questions.length - 1) {
        e.preventDefault();
        goToIndex(currentIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const toggleFlag = (questionId: number) => {
    setFlaggedIds((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  const handleFinalSubmit = async () => {
    if (!numericExamId) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = questions.map((q) => ({
        question_id: q.id,
        selected_answer: answers[q.id] ?? null,
      }));
      const result = await studentApi.submitExamination(numericExamId, payload);
      setSubmittedRecord(result);
      setShowConfirmModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit examination");
      setShowConfirmModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-[14px] text-slate-500">
        Loading examination...
      </div>
    );
  }

  if (submittedRecord) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-md)] p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-[18px] leading-[27px] font-bold text-slate-900">
            Examination Submitted Successfully
          </h1>
          <p className="text-[14px] leading-[21.6px] text-slate-600 mt-2">
            Your responses have been recorded and locked. You cannot modify your answers after
            submission.
          </p>

          <div className="mt-5 p-4 rounded-[8px] bg-slate-50 border border-slate-200 text-left text-[14px] space-y-1.5">
            {exam && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Examination</span>
                <span className="font-medium text-slate-900 text-right">{exam.title}</span>
              </div>
            )}
            {user && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Student</span>
                <span className="font-medium text-slate-900">
                  {user.name} ({user.user_code})
                </span>
              </div>
            )}
            {submittedRecord.submitted_at && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Submitted At</span>
                <span className="font-medium text-slate-900">
                  {new Date(submittedRecord.submitted_at).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          <Link
            to="/"
            className="mt-6 inline-flex items-center justify-center w-full py-2.5 px-4 rounded-[8px] bg-indigo-600 hover:bg-indigo-700 text-[var(--color-text-light)] text-[14px] font-medium"
          >
            Return to Examinations Home
          </Link>
        </div>
      </div>
    );
  }

  if (error || !exam || questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6 text-center">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h2 className="text-[18px] font-bold text-slate-900">Unable to Open Examination</h2>
          <p className="text-[14px] text-slate-600 mt-1 mb-5">
            {error || "This examination has no questions available."}
          </p>
          <Link
            to="/"
            className="inline-block px-4 py-2 rounded-[8px] bg-indigo-600 text-[var(--color-text-light)] text-[14px] font-medium hover:bg-indigo-700"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.id];
  const isFlagged = Boolean(flaggedIds[currentQuestion.id]);
  const unansweredCount = questions.length - answeredCount;

  const renderAnswerInput = () => {
    const qType = currentQuestion.question_type;

    if (qType === "mcq") {
      const opts = Array.isArray(currentQuestion.options) ? currentQuestion.options : [];
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      return (
        <div className="space-y-3">
          {opts.map((opt, idx) => {
            const selected = currentAnswer === opt;
            const letter = letters[idx] || String(idx + 1);
            return (
              <label
                key={`${currentQuestion.id}-opt-${idx}`}
                className={`flex items-center gap-3.5 p-4 rounded-[8px] border cursor-pointer ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/70 text-slate-900 shadow-xs"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 bg-[var(--color-text-light)] text-slate-700"
                }`}
              >
                <input
                  type="radio"
                  name={`q-${currentQuestion.id}`}
                  checked={selected}
                  onChange={() => handleAnswerChange(currentQuestion.id, opt)}
                  className="sr-only"
                />
                <span
                  className={`w-7 h-7 rounded-[4px] flex items-center justify-center text-xs font-bold shrink-0 border ${
                    selected
                      ? "bg-indigo-600 text-[var(--color-text-light)] border-indigo-600"
                      : "bg-slate-50 text-slate-600 border-slate-300"
                  }`}
                >
                  {letter}
                </span>
                <span className="text-[16px] leading-[25.6px] flex-1">{opt}</span>
              </label>
            );
          })}
          {isAnswerFilled(currentAnswer) && (
            <button
              type="button"
              onClick={() => handleAnswerChange(currentQuestion.id, null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 pt-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear selection
            </button>
          )}
        </div>
      );
    }

    if (qType === "true_false") {
      const opts =
        Array.isArray(currentQuestion.options) && currentQuestion.options.length > 0
          ? currentQuestion.options
          : ["True", "False"];
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {opts.map((opt) => {
            const selected = currentAnswer === opt;
            return (
              <label
                key={opt}
                className={`flex items-center justify-center gap-2.5 p-4 rounded-[8px] border cursor-pointer font-medium ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/70 text-indigo-900"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 bg-[var(--color-text-light)] text-slate-700"
                }`}
              >
                <input
                  type="radio"
                  name={`q-${currentQuestion.id}`}
                  checked={selected}
                  onChange={() => handleAnswerChange(currentQuestion.id, opt)}
                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-[16px]">{opt}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (qType === "fill_in_the_blanks") {
      return (
        <div>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">
            Your Answer
          </label>
          <input
            type="text"
            value={typeof currentAnswer === "string" ? currentAnswer : ""}
            onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, false)}
            onBlur={(e) => persistAnswer(currentQuestion.id, e.target.value)}
            placeholder="Type your answer here..."
            className="w-full px-4 py-3 rounded-[8px] border border-slate-300 text-[16px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      );
    }

    if (qType === "match_the_following") {
      const matchOpts = (currentQuestion.options || { left: [], right: [] }) as MatchOptions;
      const leftItems = Array.isArray(matchOpts.left) ? matchOpts.left : [];
      const rightItems = Array.isArray(matchOpts.right) ? matchOpts.right : [];
      const currentPairs =
        currentAnswer && typeof currentAnswer === "object"
          ? (currentAnswer as Record<string, string>)
          : {};

      return (
        <div className="space-y-3">
          {leftItems.map((leftItem, idx) => (
            <div
              key={`${currentQuestion.id}-match-${idx}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[8px] border border-slate-200 bg-slate-50/50"
            >
              <span className="text-[16px] font-medium text-slate-800">{leftItem}</span>
              <select
                value={currentPairs[leftItem] || ""}
                onChange={(e) => {
                  const updated = { ...currentPairs, [leftItem]: e.target.value };
                  handleAnswerChange(currentQuestion.id, updated);
                }}
                className="sm:w-64 px-3 py-2 rounded-[8px] border border-slate-300 bg-[var(--color-text-light)] text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Select match --</option>
                {rightItems.map((rightItem, rIdx) => (
                  <option key={rIdx} value={rightItem}>
                    {rightItem}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      );
    }

    const isLong = qType === "long_answer";
    return (
      <div>
        <label className="block text-xs font-medium uppercase tracking-wide text-slate-500 mb-2">
          {isLong ? "Detailed Answer" : "Short Answer"}
        </label>
        <textarea
          rows={isLong ? 8 : 4}
          value={typeof currentAnswer === "string" ? currentAnswer : ""}
          onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, false)}
          onBlur={(e) => persistAnswer(currentQuestion.id, e.target.value)}
          placeholder="Write your answer here..."
          className="w-full px-4 py-3 rounded-[8px] border border-slate-300 text-[16px] focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-[var(--color-text-light)] border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[16px] sm:text-[18px] font-bold text-slate-900 truncate">
              {exam.title}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                Question {currentIndex + 1} of {questions.length}
              </span>
              <span>&middot;</span>
              <span>{answeredCount} answered</span>
              {saveState === "saving" && (
                <>
                  <span>&middot;</span>
                  <span className="text-indigo-600">Saving...</span>
                </>
              )}
              {saveState === "saved" && (
                <>
                  <span>&middot;</span>
                  <span className="inline-flex items-center gap-1 text-emerald-600">
                    <Check className="w-3 h-3" /> Saved
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            onClick={() => setShowConfirmModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-emerald-600 hover:bg-emerald-700 text-[var(--color-text-light)] text-[14px] font-medium shrink-0"
          >
            <Send className="w-4 h-4" />
            Submit Exam
          </button>
        </div>
        {/* Progress bar */}
        <div className="h-1 bg-slate-100">
          <div
            className="h-1 bg-indigo-600 transition-all duration-200"
            style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
          />
        </div>
      </header>

      {/* Main Question Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center px-3 py-1 rounded-[4px] bg-slate-100 text-slate-700 text-[14px] font-medium">
                Question {currentQuestion.question_number}
              </span>
              {currentQuestion.marks !== null && (
                <span className="text-[14px] font-medium text-slate-500">
                  {currentQuestion.marks} {currentQuestion.marks === 1 ? "Mark" : "Marks"}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => toggleFlag(currentQuestion.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] border text-xs font-medium ${
                isFlagged
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              {isFlagged ? "Flagged for Review" : "Flag for Review"}
            </button>
          </div>

          <p className="text-[18px] leading-[28.8px] font-medium text-slate-900 mb-2 whitespace-pre-wrap">
            {currentQuestion.question_text}
          </p>
          <p className="text-[14px] text-slate-500 mb-6">{TYPE_HINTS[currentQuestion.question_type]}</p>

          {renderAnswerInput()}

          {/* Navigation Controls */}
          <div className="mt-8 pt-6 border-t border-slate-100 flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => goToIndex(currentIndex - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[8px] border border-slate-300 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>

            <span className="hidden sm:inline text-xs text-slate-400">
              Tip: Use &larr; / &rarr; arrow keys to navigate
            </span>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => goToIndex(currentIndex + 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[8px] bg-indigo-600 hover:bg-indigo-700 text-[var(--color-text-light)] text-[14px] font-medium"
              >
                Next
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[8px] bg-emerald-600 hover:bg-emerald-700 text-[var(--color-text-light)] text-[14px] font-medium"
              >
                <Send className="w-4 h-4" />
                Submit Examination
              </button>
            )}
          </div>
        </div>

        {/* Question Progress Indicator */}
        <div className="mt-6 bg-[var(--color-text-light)] rounded-[16px] border border-slate-200 shadow-[var(--shadow-sm)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-[14px] font-medium text-slate-700">Question Navigator</span>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[4px] bg-indigo-600 inline-block" /> Current
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[4px] bg-emerald-100 border border-emerald-300 inline-block" />{" "}
                Answered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[4px] bg-amber-100 border border-amber-300 inline-block" />{" "}
                Flagged
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = isAnswerFilled(answers[q.id]);
              const isQFlagged = Boolean(flaggedIds[q.id]);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => goToIndex(idx)}
                  className={`relative w-10 h-10 rounded-[8px] text-[14px] font-medium border ${
                    isCurrent
                      ? "border-indigo-600 bg-indigo-600 text-[var(--color-text-light)]"
                      : isQFlagged
                      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                      : isAnswered
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "border-slate-200 bg-[var(--color-text-light)] text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {q.question_number}
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {/* Confirm Submit Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="bg-[var(--color-text-light)] rounded-[16px] max-w-md w-full p-6 shadow-[var(--shadow-md)] border border-slate-200">
            <h2 className="text-[18px] font-bold text-slate-900">Submit Examination?</h2>
            <p className="text-[14px] text-slate-600 mt-2">
              Please review your progress before submitting. Once submitted, your answers are locked.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-[8px] bg-emerald-50 border border-emerald-200">
                <div className="text-[18px] font-bold text-emerald-700">{answeredCount}</div>
                <div className="text-xs text-emerald-700">Answered</div>
              </div>
              <div className="p-3 rounded-[8px] bg-slate-50 border border-slate-200">
                <div className="text-[18px] font-bold text-slate-800">{unansweredCount}</div>
                <div className="text-xs text-slate-600">Unanswered</div>
              </div>
              <div className="p-3 rounded-[8px] bg-amber-50 border border-amber-200">
                <div className="text-[18px] font-bold text-amber-700">{flaggedCount}</div>
                <div className="text-xs text-amber-700">Flagged</div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-[8px] border border-slate-300 text-[14px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Continue Exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="px-4 py-2 rounded-[8px] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-text-light)] text-[14px] font-medium"
              >
                {submitting ? "Submitting..." : "Confirm & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
