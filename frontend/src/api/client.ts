import type {
  AiTutorHistoryItem,
  AppNotification,
  CeoAnalytics,
  ConfidenceLevel,
  ExaminationAdmin,
  ExaminationAdminDetail,
  ExaminationStudent,
  Homework,
  HomeworkSubmission,
  MediaAsset,
  MediaFolder,
  QuestionAdmin,
  QuestionType,
  StudentExamStart,
  StudyPlanItem,
  Submission,
  SubmissionAdminDetail,
  SubmissionAdminSummary,
  SubmissionAnswer,
  SyllabusBook,
  SyllabusSearchHit,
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

  teacherLogin: (identifier: string, password: string) =>
    request<TokenResponse>("/api/auth/teacher/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }),

  ceoLogin: (identifier: string, password: string) =>
    request<TokenResponse>("/api/auth/ceo/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    }),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: "admin" | "teacher" | "student" | "ceo";
    user_code?: string;
    class_level?: string;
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

export function getMediaFileUrl(storedPath: string): string {
  return `${API_BASE}/api/media/files/${encodeURIComponent(storedPath)}`;
}

export const syllabusApi = {
  uploadBook: (payload: {
    file: File;
    title: string;
    class_level: string;
    subject: string;
    source_type?: string;
    chapter_number?: number;
    chapter_title?: string;
  }) => {
    const form = new FormData();
    form.append("file", payload.file);
    form.append("title", payload.title);
    form.append("class_level", payload.class_level);
    form.append("subject", payload.subject);
    form.append("source_type", payload.source_type || "ncert");
    if (payload.chapter_number !== undefined) {
      form.append("chapter_number", String(payload.chapter_number));
    }
    if (payload.chapter_title) form.append("chapter_title", payload.chapter_title);
    return request<SyllabusBook>("/api/syllabus/upload", { method: "POST", body: form });
  },

  listBooks: (classLevel?: string) => {
    const query = classLevel ? `?class_level=${encodeURIComponent(classLevel)}` : "";
    return request<SyllabusBook[]>(`/api/syllabus/books${query}`);
  },

  search: (params: {
    book_id?: number | "";
    class_level?: string;
    subject?: string;
    chapter_number?: number | "";
    q?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.book_id !== "" && params.book_id !== undefined) {
      sp.set("book_id", String(params.book_id));
    }
    if (params.class_level) sp.set("class_level", params.class_level);
    if (params.subject) sp.set("subject", params.subject);
    if (params.chapter_number !== "" && params.chapter_number !== undefined) {
      sp.set("chapter_number", String(params.chapter_number));
    }
    if (params.q) sp.set("q", params.q);
    const qs = sp.toString();
    return request<SyllabusSearchHit[]>(`/api/syllabus/search${qs ? `?${qs}` : ""}`);
  },

  deleteBook: (bookId: number) =>
    request<void>(`/api/syllabus/books/${bookId}`, { method: "DELETE" }),
};

export const mediaApi = {
  listFolders: () => request<MediaFolder[]>("/api/media/folders"),

  createFolder: (name: string) =>
    request<MediaFolder>("/api/media/folders", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  uploadAsset: (file: File, title?: string, folderId?: number | null) => {
    const form = new FormData();
    form.append("file", file);
    if (title) form.append("title", title);
    if (folderId) form.append("folder_id", String(folderId));
    return request<MediaAsset>("/api/media/upload", { method: "POST", body: form });
  },
};

export const homeworkApi = {
  listClassStudents: (classLevel?: string) => {
    const q = classLevel ? `?class_level=${encodeURIComponent(classLevel)}` : "";
    return request<User[]>(`/api/homework/teacher/students${q}`);
  },

  createHomework: (payload: {
    title: string;
    class_level: string;
    subject: string;
    chapter_id?: number | null;
    instructions?: string;
    selected_questions?: unknown[];
    attachments?: unknown[];
    target_student_ids?: number[];
    deadline?: string | null;
    status?: "draft" | "assigned";
  }) =>
    request<Homework>("/api/homework/teacher", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listTeacherHomeworks: () => request<Homework[]>("/api/homework/teacher"),

  createExamFromSyllabus: (payload: {
    title: string;
    instructions?: string;
    questions: Array<{
      question_number: number;
      question_type: QuestionType;
      question_text: string;
      options?: unknown;
      correct_answer?: unknown;
      answer_confidence?: ConfidenceLevel;
      marks?: number;
    }>;
    publish?: boolean;
  }) =>
    request<ExaminationAdmin>("/api/homework/teacher/create-exam", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  publishDraft: (hwId: number) =>
    request<Homework>(`/api/homework/teacher/${hwId}/publish`, { method: "POST" }),

  listSubmissions: (hwId: number) =>
    request<HomeworkSubmission[]>(`/api/homework/teacher/${hwId}/submissions`),

  autoGradeHomework: (hwId: number, payload: { answerKeyText?: string; file?: File | null }) => {
    const form = new FormData();
    if (payload.answerKeyText) form.append("answer_key_text", payload.answerKeyText);
    if (payload.file) form.append("file", payload.file);
    return request<HomeworkSubmission[]>(`/api/homework/teacher/${hwId}/auto-grade`, {
      method: "POST",
      body: form,
    });
  },

  approveAiGrades: (hwId: number, submissionId?: number) =>
    request<HomeworkSubmission[]>(`/api/homework/teacher/${hwId}/approve-ai-grades`, {
      method: "POST",
      body: JSON.stringify(submissionId ? { submission_id: submissionId } : {}),
    }),

  listEscalatedDoubts: () =>
    request<AiTutorHistoryItem[]>("/api/homework/teacher/ai-doubts"),

  resolveEscalatedDoubt: (msgId: number, teacherResolution: string) =>
    request<AiTutorHistoryItem>(`/api/homework/teacher/ai-doubts/${msgId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ teacher_resolution: teacherResolution }),
    }),

  reviewSubmission: (
    subId: number,
    payload: {
      action: "request_correction" | "mark_completed";
      teacher_feedback?: string;
      pending_highlights?: string;
      resubmission_deadline?: string | null;
    }
  ) =>
    request<HomeworkSubmission>(`/api/homework/teacher/submissions/${subId}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listStudentHomeworks: () => request<Homework[]>("/api/homework/student"),

  listMySubmissions: () => request<HomeworkSubmission[]>("/api/homework/student/submissions"),

  submitHomework: (
    hwId: number,
    payload: { answer_text?: string; uploaded_files?: unknown[] }
  ) =>
    request<HomeworkSubmission>(`/api/homework/student/${hwId}/submit`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listNotifications: () => request<AppNotification[]>("/api/homework/notifications"),

  markNotificationRead: (notifId: number) =>
    request<AppNotification>(`/api/homework/notifications/${notifId}/read`, {
      method: "POST",
    }),

  getAiTutorHistory: () =>
    request<AiTutorHistoryItem[]>("/api/homework/student/ai-tutor/history"),

  clearAiTutorHistory: () =>
    request<void>("/api/homework/student/ai-tutor/history", {
      method: "DELETE",
    }),

  askAiTutor: (payload: {
    message: string;
    homework_id?: number | null;
    mode?: string;
    language?: string;
    image?: File | null;
  }) => {
    const form = new FormData();
    form.append("message", payload.message);
    if (payload.homework_id) form.append("homework_id", String(payload.homework_id));
    form.append("mode", payload.mode || "step_by_step");
    form.append("language", payload.language || "English");
    if (payload.image) form.append("image", payload.image);
    return request<{
      message_id: number;
      reply: string;
      model_used?: string | null;
      image_path?: string | null;
      referenced_chapters: string[];
    }>("/api/homework/student/ai-tutor", {
      method: "POST",
      body: form,
    });
  },

  sendAiTutorFeedback: (
    msgId: number,
    action: "report_wrong" | "escalate_to_teacher",
    reason?: string
  ) =>
    request<AiTutorHistoryItem>(`/api/homework/student/ai-tutor/${msgId}/feedback`, {
      method: "POST",
      body: JSON.stringify({ action, reason }),
    }),

  getStudyPlan: () => request<StudyPlanItem[]>("/api/homework/student/study-plan"),

  generateStudyPlan: (availableMinutes: number, goal?: string) =>
    request<StudyPlanItem[]>("/api/homework/student/study-plan/generate", {
      method: "POST",
      body: JSON.stringify({ available_minutes: availableMinutes, goal }),
    }),

  updateStudyPlanStatus: (itemId: number, status: "accepted" | "completed" | "skipped") =>
    request<StudyPlanItem>(`/api/homework/student/study-plan/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
};

export const ceoApi = {
  getAnalytics: () => request<CeoAnalytics>("/api/ceo/analytics"),
};
