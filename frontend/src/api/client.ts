import type {
  ExaminationAdmin,
  ExaminationAdminDetail,
  ExaminationStudent,
  QuestionAdmin,
  QuestionType,
  ConfidenceLevel,
  StudentExamStart,
  Submission,
  SubmissionAdminDetail,
  SubmissionAdminSummary,
  SubmissionAnswer,
  TokenResponse,
  User,
} from "../types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function getToken(): string | null {
  return localStorage.getItem("exam_auth_token");
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed with status ${res.status}`;
    throw new ApiError(detail, res.status);
  }

  return data as T;
}

export const authApi = {
  adminLogin: (identifier: string, password: string) =>
    request<TokenResponse>("/api/auth/admin/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }),

  studentLogin: (identifier: string, password: string) =>
    request<TokenResponse>("/api/auth/student/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: "admin" | "student";
    user_code?: string;
  }) =>
    request<TokenResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: () => request<User>("/api/auth/me"),
};

export const adminApi = {
  uploadDocument: (file: File, title?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (title && title.trim()) {
      form.append("title", title.trim());
    }
    return request<ExaminationAdmin>("/api/admin/examinations/upload", {
      method: "POST",
      body: form,
    });
  },

  processDocument: (examId: number) =>
    request<ExaminationAdminDetail>(`/api/admin/examinations/${examId}/process`, {
      method: "POST",
    }),

  listExaminations: () => request<ExaminationAdmin[]>("/api/admin/examinations"),

  getExamination: (examId: number) =>
    request<ExaminationAdminDetail>(`/api/admin/examinations/${examId}`),

  updateExamination: (examId: number, payload: { title?: string; instructions?: string }) =>
    request<ExaminationAdmin>(`/api/admin/examinations/${examId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteExamination: (examId: number) =>
    request<void>(`/api/admin/examinations/${examId}`, {
      method: "DELETE",
    }),

  addQuestion: (
    examId: number,
    payload: {
      question_number: number;
      question_type: QuestionType;
      question_text: string;
      options?: unknown;
      correct_answer?: unknown;
      answer_confidence?: ConfidenceLevel;
      extraction_notes?: string;
      marks?: number;
    }
  ) =>
    request<QuestionAdmin>(`/api/admin/examinations/${examId}/questions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateQuestion: (
    questionId: number,
    payload: Partial<{
      question_number: number;
      question_type: QuestionType;
      question_text: string;
      options: unknown;
      correct_answer: unknown;
      answer_confidence: ConfidenceLevel;
      extraction_notes: string | null;
      marks: number | null;
    }>
  ) =>
    request<QuestionAdmin>(`/api/admin/questions/${questionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteQuestion: (questionId: number) =>
    request<void>(`/api/admin/questions/${questionId}`, {
      method: "DELETE",
    }),

  approveExamination: (examId: number) =>
    request<ExaminationAdmin>(`/api/admin/examinations/${examId}/approve`, {
      method: "POST",
    }),

  publishExamination: (examId: number) =>
    request<ExaminationAdmin>(`/api/admin/examinations/${examId}/publish`, {
      method: "POST",
    }),

  listSubmissions: (examId?: number) => {
    const query = examId ? `?examination_id=${examId}` : "";
    return request<SubmissionAdminSummary[]>(`/api/admin/submissions${query}`);
  },

  getSubmissionDetail: (submissionId: number) =>
    request<SubmissionAdminDetail>(`/api/admin/submissions/${submissionId}`),
};

export const studentApi = {
  listPublishedExaminations: () =>
    request<ExaminationStudent[]>("/api/student/examinations"),

  startExamination: (examId: number) =>
    request<StudentExamStart>(`/api/student/examinations/${examId}/start`, {
      method: "POST",
    }),

  saveAnswer: (examId: number, questionId: number, selectedAnswer: unknown) =>
    request<SubmissionAnswer>(`/api/student/examinations/${examId}/answers`, {
      method: "PUT",
      body: JSON.stringify({ question_id: questionId, selected_answer: selectedAnswer }),
    }),

  submitExamination: (
    examId: number,
    answers?: Array<{ question_id: number; selected_answer: unknown }>
  ) =>
    request<Submission>(`/api/student/examinations/${examId}/submit`, {
      method: "POST",
      body: JSON.stringify(answers ? { answers } : {}),
    }),

  getMySubmission: (examId: number) =>
    request<Submission>(`/api/student/examinations/${examId}/submission`),
};
