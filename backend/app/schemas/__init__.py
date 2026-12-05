"""Pydantic request/response schemas."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Role = Literal["student", "teacher", "admin"]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ── Auth & profiles ──────────────────────────────────────────────────────────


class RegisterRequest(BaseModel):
    role: Literal["student", "teacher"]
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    department: str | None = Field(default=None, max_length=160)
    # Student
    university_name: str | None = Field(default=None, max_length=200)
    course: str | None = Field(default=None, max_length=160)
    semester: int | None = Field(default=1, ge=1, le=12)
    enrollment_number: str | None = Field(default=None, max_length=60)
    # Teacher
    designation: str | None = Field(default=None, max_length=120)
    employee_id: str | None = Field(default=None, max_length=60)

    @field_validator("password")
    @classmethod
    def _strongish(cls, value: str) -> str:
        if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
            raise ValueError("Password must contain letters and numbers")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: "UserOut"


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    bio: str | None = Field(default=None, max_length=2000)
    university_name: str | None = None
    semester: int | None = Field(default=None, ge=1, le=12)
    designation: str | None = None
    office_hours: str | None = None


class DepartmentOut(ORMModel):
    id: int
    name: str
    code: str
    description: str | None = None


class CourseOut(ORMModel):
    id: int
    name: str
    code: str
    degree_level: str


class StudentProfileOut(ORMModel):
    university_name: str | None = None
    semester: int = 1
    enrollment_number: str | None = None
    bio: str | None = None
    department: DepartmentOut | None = None
    course: CourseOut | None = None


class TeacherProfileOut(ORMModel):
    designation: str | None = None
    employee_id: str | None = None
    office_hours: str | None = None
    bio: str | None = None
    department: DepartmentOut | None = None


class UserOut(ORMModel):
    id: int
    email: EmailStr
    full_name: str
    role: str
    is_active: bool
    is_verified: bool
    avatar_url: str | None = None
    created_at: datetime
    student_profile: StudentProfileOut | None = None
    teacher_profile: TeacherProfileOut | None = None


# ── Subjects & syllabus ──────────────────────────────────────────────────────


class UnitIn(BaseModel):
    number: int = Field(ge=1)
    title: str = Field(min_length=2, max_length=220)
    description: str | None = None
    topics: list[str] = Field(default_factory=list)
    estimated_hours: int = Field(default=6, ge=1, le=100)


class UnitUpdate(BaseModel):
    number: int | None = Field(default=None, ge=1)
    title: str | None = Field(default=None, min_length=2, max_length=220)
    description: str | None = None
    topics: list[str] | None = None
    estimated_hours: int | None = Field(default=None, ge=1, le=100)


class UnitOut(ORMModel):
    id: int
    subject_id: int
    number: int
    title: str
    description: str | None = None
    topics: list[str] = []
    estimated_hours: int = 6


class TeacherBrief(ORMModel):
    id: int
    full_name: str
    email: EmailStr
    avatar_url: str | None = None


class SubjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    code: str = Field(min_length=2, max_length=30)
    description: str | None = None
    semester: int = Field(default=1, ge=1, le=12)
    credits: int = Field(default=4, ge=1, le=30)
    color: str = "indigo"
    department_id: int | None = None
    course_id: int | None = None
    teacher_id: int | None = None


class SubjectUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    description: str | None = None
    semester: int | None = None
    credits: int | None = None
    color: str | None = None
    teacher_id: int | None = None


class SubjectOut(ORMModel):
    id: int
    name: str
    code: str
    description: str | None = None
    semester: int
    credits: int
    color: str = "indigo"
    teacher_id: int | None = None
    department_id: int | None = None
    created_by: int | None = None
    is_active: bool = True
    teacher: TeacherBrief | None = None
    units: list[UnitOut] = []
    material_count: int = 0
    student_count: int = 0


class EnrollRequest(BaseModel):
    student_id: int | None = None


# ── Documents ────────────────────────────────────────────────────────────────


class DocumentOut(ORMModel):
    id: int
    owner_id: int
    subject_id: int | None = None
    unit_id: int | None = None
    folder: str
    original_filename: str
    mime_type: str
    file_type: str
    size_bytes: int
    status: str
    error_message: str | None = None
    page_count: int = 0
    extracted_chars: int = 0
    created_at: datetime
    subject_name: str | None = None


class DocumentTextOut(BaseModel):
    id: int
    text: str
    page_count: int


# ── AI ───────────────────────────────────────────────────────────────────────

NoteFormat = Literal[
    "short_revision",
    "detailed",
    "exam_oriented",
    "definitions",
    "question_answer",
    "point_wise",
    "last_minute",
    "concept_explanation",
    "formula_sheet",
    "practical_examples",
]


class NotesRequest(BaseModel):
    subject_id: int
    unit_id: int | None = None
    document_ids: list[int] = Field(default_factory=list)
    note_format: NoteFormat = "detailed"
    detail_level: Literal["brief", "balanced", "comprehensive"] = "balanced"
    language: str = "English"
    instructions: str | None = Field(default=None, max_length=1000)


class NoteSection(BaseModel):
    heading: str
    content: str
    importance: Literal["normal", "important", "exam"] = "normal"


class NoteOut(ORMModel):
    id: int
    subject_id: int
    unit_id: int | None = None
    title: str
    note_format: str
    detail_level: str
    language: str
    content: str
    sections: list[dict[str, Any]] = []
    sources: list[dict[str, Any]] = []
    model: str | None = None
    created_at: datetime
    updated_at: datetime


class RegenerateSectionRequest(BaseModel):
    heading: str
    instructions: str | None = None


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: int | None = None
    subject_id: int | None = None
    strict_mode: bool = True


class Citation(BaseModel):
    document_id: int
    filename: str
    page: int | None = None
    snippet: str


class ChatMessageOut(ORMModel):
    id: int
    role: str
    content: str
    citations: list[dict[str, Any]] = []
    created_at: datetime


class ConversationOut(ORMModel):
    id: int
    title: str
    subject_id: int | None = None
    strict_mode: bool
    updated_at: datetime
    message_count: int = 0


class ConversationDetail(ConversationOut):
    messages: list[ChatMessageOut] = []


class ChatResponse(BaseModel):
    conversation_id: int
    message: ChatMessageOut
    sources_used: int


class QuestionType(str):
    pass


class PaperRequest(BaseModel):
    subject_id: int
    unit_ids: list[int] = Field(default_factory=list)
    title: str | None = None
    total_marks: int = Field(default=70, ge=10, le=200)
    duration_minutes: int = Field(default=180, ge=15, le=360)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    question_types: list[str] = Field(
        default_factory=lambda: ["mcq", "short_answer", "long_answer"]
    )
    num_questions: int = Field(default=10, ge=3, le=40)
    include_answers: bool = True
    exam_pattern: str | None = Field(default=None, max_length=1000)
    instructions: str | None = None


class QuestionOut(ORMModel):
    id: int
    text: str
    question_type: str
    difficulty: str
    marks: int
    options: list[str] | None = None
    correct_answer: str | None = None
    explanation: str | None = None
    expected_answer: str | None = None
    unit_id: int | None = None


class QuestionUpdate(BaseModel):
    text: str | None = None
    marks: int | None = Field(default=None, ge=1, le=50)
    correct_answer: str | None = None
    explanation: str | None = None
    expected_answer: str | None = None
    difficulty: str | None = None


class PaperOut(ORMModel):
    id: int
    subject_id: int
    title: str
    total_marks: int
    duration_minutes: int
    difficulty: str
    instructions: str | None = None
    status: str = "draft"
    is_published: bool = False
    created_at: datetime
    questions: list[QuestionOut] = []


class QuizRequest(BaseModel):
    subject_id: int
    unit_id: int | None = None
    num_questions: int = Field(default=5, ge=3, le=20)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "medium"


class QuizQuestionOut(BaseModel):
    id: int
    text: str
    question_type: str
    difficulty: str
    marks: int
    options: list[str] | None = None


class QuizOut(ORMModel):
    id: int
    title: str
    subject_id: int | None = None
    unit_id: int | None = None
    difficulty: str
    created_at: datetime
    questions: list[QuizQuestionOut] = []


class QuizSubmitRequest(BaseModel):
    answers: dict[int, str] = Field(default_factory=dict)


class QuizResult(BaseModel):
    attempt_id: int
    score: float
    total: float
    percentage: float
    correct: int
    incorrect: int
    responses: list[dict[str, Any]]


class VivaStartRequest(BaseModel):
    subject_id: int
    unit_id: int | None = None
    mode: Literal["beginner", "intermediate", "advanced", "university", "random"] = "beginner"
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "medium"
    num_questions: int = Field(default=5, ge=1, le=15)
    duration_minutes: int = Field(default=20, ge=5, le=120)


class VivaQuestionOut(BaseModel):
    id: int
    question: str
    topic: str | None = None
    index: int
    marks: float


class VivaSessionOut(BaseModel):
    id: int
    status: str
    mode: str
    difficulty: str
    total_questions: int
    current_index: int
    total_marks: float
    marks_obtained: float
    question: VivaQuestionOut | None = None
    report: dict[str, Any] | None = None


class VivaAnswerRequest(BaseModel):
    session_id: int
    answer: str = Field(min_length=1, max_length=6000)


class VivaAnswerResponse(BaseModel):
    session: VivaSessionOut
    evaluation: dict[str, Any]


class EvaluateAnswerRequest(BaseModel):
    subject_id: int
    question_text: str = Field(min_length=3, max_length=4000)
    answer_text: str = Field(min_length=2, max_length=20000)
    expected_answer: str | None = Field(default=None, max_length=20000)
    topic: str | None = Field(default=None, max_length=160)
    max_marks: int = Field(default=10, ge=1, le=100)
    rubric: list[dict[str, Any]] = Field(default_factory=list)


class EvaluationOut(ORMModel):
    id: int
    question_text: str
    answer_text: str
    ai_score: float | None = None
    max_marks: float
    final_score: float | None = None
    status: str
    topic: str | None = None
    created_at: datetime
    evaluation: dict[str, Any] | None = None


class TeacherReviewRequest(BaseModel):
    final_score: float = Field(ge=0)
    feedback: str | None = None
    publish: bool = True


class StudyPlanSubject(BaseModel):
    subject_id: int
    priority: Literal["low", "medium", "high"] = "medium"
    completed_units: list[int] = Field(default_factory=list)


class StudyPlanRequest(BaseModel):
    title: str | None = None
    exam_date: date
    subjects: list[StudyPlanSubject] = Field(min_length=1)
    daily_hours: float = Field(default=3, ge=0.5, le=16)
    preferred_time: str = "evening"
    current_level: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    weak_topics: list[str] = Field(default_factory=list)


class StudyTaskOut(ORMModel):
    id: int
    plan_id: int
    subject_id: int | None = None
    title: str
    scheduled_date: date
    start_time: str | None = None
    duration_minutes: int
    task_type: str
    priority: str
    completed: bool
    completed_at: datetime | None = None


class StudyPlanOut(ORMModel):
    id: int
    title: str
    exam_date: date | None = None
    daily_hours: float
    preferences: dict[str, Any] = {}
    status: str
    created_at: datetime
    tasks: list[StudyTaskOut] = []


class TaskUpdate(BaseModel):
    completed: bool | None = None
    scheduled_date: date | None = None
    start_time: str | None = None
    duration_minutes: int | None = Field(default=None, ge=10, le=480)
    title: str | None = None


# ── Teaching & admin ─────────────────────────────────────────────────────────


class AssignmentCreate(BaseModel):
    subject_id: int
    title: str = Field(min_length=3, max_length=240)
    description: str = ""
    due_date: datetime
    max_marks: int = Field(default=10, ge=1, le=200)


class AssignmentOut(ORMModel):
    id: int
    subject_id: int
    teacher_id: int | None = None
    title: str
    description: str
    due_date: datetime
    max_marks: int
    status: str
    created_at: datetime
    subject_name: str | None = None
    submission_count: int = 0
    student_submission: dict[str, Any] | None = None


class AssignmentSubmit(BaseModel):
    content: str = Field(default="", max_length=20000)


class GradeSubmissionRequest(BaseModel):
    marks: float = Field(ge=0)
    feedback: str | None = None


class NotificationOut(ORMModel):
    id: int
    title: str
    message: str
    kind: str
    read: bool
    link: str | None = None
    created_at: datetime


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    code: str = Field(min_length=2, max_length=20)
    description: str | None = None


class AdminUserOut(ORMModel):
    id: int
    email: EmailStr
    full_name: str
    role: str
    is_active: bool
    is_verified: bool
    created_at: datetime
    last_login_at: datetime | None = None


class SuspendRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class SystemConfigOut(BaseModel):
    app_name: str
    environment: str
    ai_configured: bool
    gemini_model: str
    database: str
    storage_path: str
    max_upload_mb: int
    registration_open: bool = True


TokenResponse.model_rebuild()
