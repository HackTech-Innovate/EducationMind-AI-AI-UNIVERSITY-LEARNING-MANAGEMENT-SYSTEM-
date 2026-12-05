export type Role = "student" | "teacher" | "admin";

export interface Department {
  id: number;
  name: string;
  code: string;
  description?: string | null;
}

export interface Course {
  id: number;
  name: string;
  code: string;
  degree_level: string;
}

export interface StudentProfile {
  university_name?: string | null;
  semester: number;
  enrollment_number?: string | null;
  bio?: string | null;
  department?: Department | null;
  course?: Course | null;
}

export interface TeacherProfile {
  designation?: string | null;
  employee_id?: string | null;
  office_hours?: string | null;
  bio?: string | null;
  department?: Department | null;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  is_verified: boolean;
  avatar_url?: string | null;
  created_at: string;
  student_profile?: StudentProfile | null;
  teacher_profile?: TeacherProfile | null;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface Unit {
  id: number;
  subject_id: number;
  number: number;
  title: string;
  description?: string | null;
  topics: string[];
  estimated_hours: number;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  semester: number;
  credits: number;
  color: string;
  teacher_id?: number | null;
  department_id?: number | null;
  created_by?: number | null;
  is_active: boolean;
  teacher?: { id: number; full_name: string; email: string; avatar_url?: string | null } | null;
  units: Unit[];
  material_count: number;
  student_count: number;
}

export interface DocumentText {
  id: number;
  text: string;
  page_count: number;
}

export interface StudyDocument {
  id: number;
  owner_id: number;
  subject_id?: number | null;
  unit_id?: number | null;
  folder: string;
  original_filename: string;
  mime_type: string;
  file_type: string;
  size_bytes: number;
  status: "processing" | "ready" | "failed";
  error_message?: string | null;
  page_count: number;
  extracted_chars: number;
  created_at: string;
  subject_name?: string | null;
}

export interface NoteSection {
  heading: string;
  content: string;
  importance?: "normal" | "important" | "exam";
}

export interface Note {
  id: number;
  subject_id: number;
  unit_id?: number | null;
  title: string;
  note_format: string;
  detail_level: string;
  language: string;
  content: string;
  sections: NoteSection[];
  sources: { document_id: number; filename: string; page?: number | null }[];
  model?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Citation {
  document_id: number;
  filename: string;
  page?: number | null;
  snippet: string;
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  created_at: string;
}

export interface Conversation {
  id: number;
  title: string;
  subject_id?: number | null;
  strict_mode: boolean;
  updated_at: string;
  message_count: number;
  messages?: ChatMessage[];
}

export interface ChatResponse {
  conversation_id: number;
  message: ChatMessage;
  sources_used: number;
}

export interface DashboardStats {
  subjects: number;
  materials: number;
  notes: number;
  completed_sessions: number;
  study_minutes_week: number;
  study_hours_week: number;
  streak: number;
  average_performance: number | null;
  mastery_level: number;
  assessments: number;
  weak_topics: number;
}

export interface SubjectProgress {
  subject_id: number;
  name: string;
  code: string;
  color: string;
  performance: number | null;
  mastery: number | null;
  progress: number;
  materials: number;
  completed_tasks: number;
  assessments: number;
  evidence: string;
}

export interface Dashboard {
  user: {
    id: number;
    full_name: string;
    semester?: number | null;
    enrollment_number?: string | null;
    university?: string | null;
  };
  stats: DashboardStats;
  subjects: SubjectProgress[];
  performance_series: { label: string; date?: string | null; score: number; source: string }[];
  weekly_activity: { day: string; date: string; minutes: number; hours: number; sessions: number }[];
  upcoming: { type: string; id: number; title: string; date: string; subject?: string | null; submitted?: boolean }[];
  weak_topics: WeakTopic[];
  recent_activity: { title: string; type: string; score: number; date?: string | null }[];
  recommendations: { title: string; detail: string; action: string; href: string; priority: string }[];
  study_tasks: {
    id: number;
    title: string;
    date: string;
    duration_minutes: number;
    type: string;
    priority: string;
  }[];
}

export interface WeakTopic {
  id: number;
  topic: string;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  mastery: number;
  evidence_count: number;
  correct_count: number;
  status: "weak" | "developing" | "strong" | "needs_more_evidence";
  last_assessed_at?: string | null;
  common_mistakes?: string[];
  recommended_practice?: string[];
}

export interface PerformanceAnalytics {
  series: { date?: string | null; score: number; source: string; label: string }[];
  subjects: SubjectProgress[];
  topics: WeakTopic[];
  summary: { assessments: number; average: number | null; best: number | null; needs_evidence: number };
}

export interface PaperQuestion {
  id: number;
  text: string;
  question_type: string;
  difficulty: string;
  marks: number;
  options?: string[] | null;
  correct_answer?: string | null;
  explanation?: string | null;
  expected_answer?: string | null;
  unit_id?: number | null;
}

export interface QuestionPaper {
  id: number;
  subject_id: number;
  title: string;
  total_marks: number;
  duration_minutes: number;
  difficulty: string;
  instructions?: string | null;
  status: string;
  is_published: boolean;
  created_at: string;
  questions: PaperQuestion[];
}

export interface QuizQuestion {
  id: number;
  text: string;
  question_type: string;
  difficulty: string;
  marks: number;
  options?: string[] | null;
}

export interface Quiz {
  id: number;
  title: string;
  subject_id?: number | null;
  unit_id?: number | null;
  difficulty: string;
  created_at: string;
  questions: QuizQuestion[];
}

export interface QuizResult {
  attempt_id: number;
  score: number;
  total: number;
  percentage: number;
  correct: number;
  incorrect: number;
  responses: {
    question_id: number;
    question: string;
    your_answer: string;
    correct_answer: string;
    is_correct: boolean;
    explanation?: string | null;
    marks: number;
  }[];
}

export interface VivaQuestion {
  id: number;
  question: string;
  topic?: string | null;
  index: number;
  marks: number;
}

export interface VivaReport {
  overall_summary?: string;
  accuracy_percentage?: number;
  marks_obtained?: number;
  total_marks?: number;
  strengths?: string[];
  weak_topics?: string[];
  common_mistakes?: string[];
  suggestions?: string[];
  recommended_revision?: string[];
  recommended_practice?: string[];
  examiner_remarks?: string;
  answered_questions?: number;
  total_questions?: number;
}

export interface VivaSession {
  id: number;
  status: "active" | "completed";
  mode: string;
  difficulty: string;
  total_questions: number;
  current_index: number;
  total_marks: number;
  marks_obtained: number;
  question?: VivaQuestion | null;
  report?: VivaReport | null;
  examiner_intro?: string;
  subject_name?: string;
  started_at?: string;
  finished_at?: string | null;
  questions?: {
    id: number;
    index: number;
    question: string;
    topic?: string | null;
    marks: number;
    answer?: string | null;
    marks_awarded?: number | null;
    evaluation?: Record<string, unknown> | null;
  }[];
}

export interface VivaAnswerEvaluation {
  marks_awarded?: number;
  max_marks?: number;
  feedback?: string;
  correct_points?: string[];
  missing_points?: string[];
  model_answer?: string;
  criteria?: Record<string, number>;
}

export interface VivaAnswerResponse {
  session: VivaSession;
  evaluation: VivaAnswerEvaluation;
}

export interface EvaluationCriterion {
  name: string;
  score: number;
  max: number;
  comment: string;
}

export interface Evaluation {
  id: number;
  question_text: string;
  answer_text: string;
  ai_score?: number | null;
  max_marks: number;
  final_score?: number | null;
  status: string;
  topic?: string | null;
  created_at: string;
  advisory: boolean;
  teacher_feedback?: string | null;
  evaluation?: {
    criteria: EvaluationCriterion[];
    overall_feedback: string;
    strengths: string[];
    improvements: string[];
    missing_points: string[];
    reference_answer?: string | null;
    model?: string | null;
  } | null;
}

export interface Assignment {
  id: number;
  subject_id: number;
  teacher_id?: number | null;
  title: string;
  description: string;
  due_date: string;
  max_marks: number;
  status: string;
  created_at: string;
  subject_name?: string | null;
  submission_count: number;
  student_submission?: {
    id: number;
    content: string;
    status: string;
    marks?: number | null;
    feedback?: string | null;
    submitted_at: string;
  } | null;
}

export interface StudyTask {
  id: number;
  plan_id: number;
  subject_id?: number | null;
  title: string;
  scheduled_date: string;
  start_time?: string | null;
  duration_minutes: number;
  task_type: string;
  priority: string;
  completed: boolean;
  completed_at?: string | null;
}

export interface StudyPlan {
  id: number;
  title: string;
  exam_date?: string | null;
  daily_hours: number;
  preferences: Record<string, unknown>;
  status: string;
  created_at: string;
  tasks: StudyTask[];
}

export interface TeacherAnalytics {
  summary: {
    students: number;
    subjects: number;
    average_performance: number | null;
    assignment_completion: number | null;
    weak_topics: number;
    assessments: number;
  };
  subjects: { subject_id: number; name: string; code: string; average: number | null; students: number }[];
  weak_topics: { topic: string; subject_id: number; average_mastery: number }[];
  support_students: { student_id: number; name: string; average: number; assessments: number }[];
  recent_activity: { title: string; score: number; source: string; date?: string | null }[];
  pending_reviews?: number;
}

export interface AdminAnalytics {
  summary: {
    students: number;
    teachers: number;
    admins: number;
    subjects: number;
    documents: number;
    storage_bytes: number;
    ai_calls_30d: number;
    ai_tokens_30d: number;
    active_users_30d: number;
  };
  ai_usage: { date: string; calls: number }[];
  ai_features: { feature: string; calls: number }[];
  recent_audit: { action: string; entity?: string | null; at: string; actor_id?: number | null }[];
}

export interface AdminUser {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  last_login_at?: string | null;
}

export interface Notification {
  id: number;
  title: string;
  message: string;
  kind: string;
  read: boolean;
  link?: string | null;
  created_at: string;
}

export interface Health {
  status: string;
  app: string;
  environment: string;
  database: string;
  ai_configured: boolean;
  gemini_model: string;
}

export interface TeacherStudent {
  id: number;
  full_name: string;
  email: string;
  enrollment_number?: string | null;
  semester?: number | null;
  avatar_url?: string | null;
  subjects: string[];
}

export interface StudyAdvice {
  headline?: string;
  recommendations?: {
    title: string;
    detail: string;
    priority: string;
    action: string;
  }[];
}

export interface TeacherSubmission {
  id: number;
  student_id: number;
  student_name: string;
  content: string;
  submitted_at: string;
  status: string;
  marks?: number | null;
  feedback?: string | null;
}

export interface AssignmentSubmissions {
  assignment: {
    id: number;
    title: string;
    max_marks: number;
    due_date: string;
  };
  submissions: TeacherSubmission[];
}

export interface AdminAILog {
  id: number;
  user_id?: number | null;
  feature: string;
  model?: string | null;
  prompt_tokens: number;
  output_tokens: number;
  latency_ms?: number | null;
  status: string;
  created_at: string;
}

export interface AdminAuditLog {
  id: number;
  actor_id?: number | null;
  action: string;
  entity_type?: string | null;
  entity_id?: string | number | null;
  extra?: Record<string, unknown> | null;
  ip_address?: string | null;
  created_at: string;
}

export interface AdminConfig {
  app_name: string;
  environment: string;
  ai_configured: boolean;
  gemini_model: string;
  database: string;
  storage_path: string;
  max_upload_mb: number;
  registration_open: boolean;
}

export interface StorageBreakdown {
  total_bytes: number;
  by_type: { type: string; count: number; size_bytes: number }[];
}

export interface AdminCourse {
  id: number;
  name: string;
  code: string;
  degree_level: string;
  department_id?: number | null;
}

export interface AcademicSession {
  id: number;
  name: string;
  start_year: number;
  end_year: number;
  is_current: boolean;
}

export interface SemesterInfo {
  id: number;
  name: string;
  number: number;
  academic_session_id?: number | null;
  is_active: boolean;
}
