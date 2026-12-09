export type UserRole = "admin" | "student";

export interface User {
  id: number;
  user_code: string;
  name: string;
  email: string;
  role: UserRole;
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
