export type UserRole = "admin" | "teacher" | "student" | "ceo";

export interface User {
  id: number;
  user_code: string;
  name: string;
  email: string;
  role: UserRole;
  class_level?: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export type QuestionType =
  | "mcq"
  | "fill_in_the_blanks"
  | "match_the_following"
  | "true_false"
  | "short_answer"
  | "long_answer";

export type ConfidenceLevel = "high" | "medium" | "low" | "manual" | "missing";

export interface MatchOptions {
  left: string[];
  right: string[];
}

export interface QuestionAdmin {
  id: number;
  examination_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  options: string[] | MatchOptions | null;
  correct_answer: string | Record<string, string> | null;
  answer_confidence: ConfidenceLevel;
  extraction_notes: string | null;
  marks: number | null;
  created_at: string;
}

export interface QuestionStudent {
  id: number;
  examination_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  options: string[] | MatchOptions | null;
  marks: number | null;
}

export interface ExaminationAdmin {
  id: number;
  title: string;
  instructions: string | null;
  original_filename: string | null;
  file_type: string | null;
  total_questions: number;
  total_marks: number | null;
  status: "draft" | "processing" | "ready_for_review" | "approved" | "published" | "failed";
  processing_error: string | null;
  created_by: number;
  created_at: string;
  published_at: string | null;
}

export interface ExaminationAdminDetail extends ExaminationAdmin {
  questions: QuestionAdmin[];
}

export interface ExaminationStudent {
  id: number;
  title: string;
  instructions: string | null;
  total_questions: number;
  total_marks: number | null;
  published_at: string | null;
  submission_status: "in_progress" | "submitted" | null;
}

export interface SubmissionAnswer {
  id: number;
  question_id: number;
  selected_answer: unknown;
  updated_at: string;
}

export interface Submission {
  id: number;
  examination_id: number;
  student_id: number;
  status: "in_progress" | "submitted";
  submitted_at: string | null;
  created_at: string;
  answers: SubmissionAnswer[];
}

export interface StudentExamStart {
  examination: ExaminationStudent;
  questions: QuestionStudent[];
  submission: Submission;
}

export interface SubmissionAdminSummary {
  id: number;
  examination_id: number;
  examination_title: string;
  student_id: number;
  student_name: string;
  student_code: string;
  status: string;
  submitted_at: string | null;
  created_at: string;
}

export interface SubmissionQuestionReview {
  question_id: number;
  question_number: number;
  question_type: QuestionType;
  question_text: string;
  options: string[] | MatchOptions | null;
  correct_answer: unknown;
  marks: number | null;
  selected_answer: unknown;
}

export interface SubmissionAdminDetail {
  id: number;
  examination_id: number;
  examination_title: string;
  student_id: number;
  student_name: string;
  student_code: string;
  status: string;
  submitted_at: string | null;
  questions: SubmissionQuestionReview[];
}

// --- Smart School 360: Syllabus, Aurax Library, Homework & CEO Analytics ---

export interface SyllabusQuestion {
  id: number;
  chapter_id: number;
  question_number: number;
  question_type: string;
  question_text: string;
  options: string[] | null;
  marks: number | null;
  page_reference: string | null;
}

export interface SyllabusChapter {
  id: number;
  book_id: number;
  chapter_number: number;
  chapter_title: string;
  content_summary: string | null;
  questions: SyllabusQuestion[];
}

export interface SyllabusBook {
  id: number;
  title: string;
  class_level: string;
  subject: string;
  source_type: string;
  original_filename: string | null;
  created_at: string;
  chapters: SyllabusChapter[];
}

export interface SyllabusSearchHit {
  book_id: number;
  book_title: string;
  class_level: string;
  subject: string;
  source_type: string;
  chapter_id: number;
  chapter_number: number;
  chapter_title: string;
  content_summary: string | null;
  questions: SyllabusQuestion[];
}

export interface MediaAsset {
  id: number;
  folder_id: number | null;
  title: string;
  file_path: string;
  original_filename: string;
  mime_type: string | null;
  created_at: string;
}

export interface MediaFolder {
  id: number;
  name: string;
  created_at: string;
  assets: MediaAsset[];
}

export interface Homework {
  id: number;
  title: string;
  class_level: string;
  subject: string;
  chapter_id: number | null;
  chapter_title: string | null;
  chapter_number: number | null;
  chapter_summary: string | null;
  teacher_id: number;
  teacher_name: string | null;
  instructions: string | null;
  selected_questions: Array<{
    question_number?: number;
    question_type?: string;
    question_text: string;
    options?: string[] | null;
    marks?: number | null;
    page_reference?: string | null;
  }>;
  attachments: Array<{
    title: string;
    file_path: string;
    mime_type?: string | null;
  }>;
  deadline: string | null;
  status: "draft" | "assigned";
  answer_key_text?: string | null;
  created_at: string;
}

export interface HomeworkSubmission {
  id: number;
  homework_id: number;
  homework_title: string | null;
  class_level: string | null;
  subject: string | null;
  student_id: number;
  student_name: string;
  student_code: string;
  answer_text: string | null;
  uploaded_files: Array<{
    title: string;
    file_path: string;
    mime_type?: string | null;
  }>;
  status: "pending" | "submitted" | "correction_required" | "completed";
  teacher_feedback: string | null;
  pending_highlights: string | null;
  resubmission_deadline: string | null;
  submission_history: Array<{
    submitted_at: string;
    answer_text?: string | null;
    uploaded_files?: Array<{ title: string; file_path: string }>;
    teacher_feedback?: string | null;
    pending_highlights?: string | null;
  }>;
  ai_score?: number | null;
  ai_max_score?: number | null;
  ai_verdict?: string | null;
  ai_evaluation?: string | null;
  ai_approved?: number;
  submitted_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

export interface AppNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  link_type: string;
  reference_id: number | null;
  is_read: number;
  created_at: string;
}

export interface ClassAnalyticsItem {
  class_level: string;
  homeworks_assigned: number;
  total_submissions: number;
  pending: number;
  submitted: number;
  correction_required: number;
  completed: number;
  completion_rate: number;
}

export interface TeacherAnalyticsItem {
  teacher_id: number;
  teacher_name: string;
  teacher_code: string;
  homeworks_assigned: number;
  submissions_reviewed: number;
  completed_count: number;
}

export interface CeoAnalytics {
  total_books: number;
  total_chapters: number;
  total_homeworks_assigned: number;
  total_students: number;
  total_teachers: number;
  status_counts: Record<string, number>;
  completion_rate: number;
  by_class: ClassAnalyticsItem[];
  by_teacher: TeacherAnalyticsItem[];
  recent_activity: Array<{
    type: string;
    status: string;
    student_name: string;
    student_code: string;
    class_level: string;
    homework_title: string;
    updated_at: string;
  }>;
}

export interface AiTutorHistoryItem {
  id: number;
  student_id: number;
  student_name?: string | null;
  student_code?: string | null;
  class_level?: string | null;
  homework_id: number | null;
  role: "user" | "assistant";
  content: string;
  image_path: string | null;
  mode: string;
  language: string;
  model_used: string | null;
  referenced_chapters: string[] | null;
  is_reported_wrong: number;
  report_reason: string | null;
  escalated_to_teacher: number;
  teacher_resolution: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface StudyPlanItem {
  id: number;
  student_id: number;
  title: string;
  subject: string;
  task_type: "study" | "revision" | "break";
  duration_minutes: number;
  scheduled_date: string;
  reason: string | null;
  status: "suggested" | "accepted" | "completed" | "skipped";
  created_at: string;
}
