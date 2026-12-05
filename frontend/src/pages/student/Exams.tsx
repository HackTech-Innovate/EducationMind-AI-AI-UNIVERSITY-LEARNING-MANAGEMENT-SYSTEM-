import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileQuestion,
  FileText,
  ListChecks,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  PageHeader,
  Progress,
  Select,
  Skeleton,
  Tabs,
  Textarea,
} from "@/components/ui";
import { AiNotice, EmptyCard, ErrorState } from "@/components/common";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { cn, humanize, scoreTone } from "@/lib/utils";
import type {
  Health,
  QuestionPaper,
  Quiz,
  QuizResult,
  Subject,
} from "@/types";

const DIFFICULTIES = ["mixed", "easy", "medium", "hard"];
const QUESTION_TYPES = [
  { value: "mcq", label: "Multiple choice" },
  { value: "short_answer", label: "Short answer" },
  { value: "long_answer", label: "Long answer" },
  { value: "true_false", label: "True / false" },
  { value: "numerical", label: "Numerical" },
];

export default function Exams() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("papers");
  const initialSubject = params.get("subject") || "";
  const initialUnit = params.get("unit") || "";
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [paperOpen, setPaperOpen] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const [selectedPaperId, setSelectedPaperId] = useState<number | null>(null);
  const [selectedQuizId, setSelectedQuizId] = useState<number | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletePaper, setDeletePaper] = useState<QuestionPaper | null>(null);

  const [paperForm, setPaperForm] = useState({
    subject_id: initialSubject,
    title: "",
    total_marks: "70",
    duration_minutes: "180",
    difficulty: "mixed",
    num_questions: "10",
    unit_ids: initialUnit ? [Number(initialUnit)] : ([] as number[]),
    question_types: ["mcq", "short_answer", "long_answer"] as string[],
    instructions: "",
  });

  const [quizForm, setQuizForm] = useState({
    subject_id: initialSubject,
    unit_id: initialUnit,
    num_questions: "5",
    difficulty: "medium",
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const papers = useQuery({
    queryKey: ["papers", subjectId],
    queryFn: () => api.get<QuestionPaper[]>("/ai/papers", { subject_id: subjectId || undefined }),
  });

  const quizzes = useQuery({
    queryKey: ["quizzes", subjectId],
    queryFn: () => api.get<Quiz[]>("/ai/quizzes", { subject_id: subjectId || undefined }),
  });

  const paperDetail = useQuery({
    queryKey: ["paper", selectedPaperId],
    queryFn: () => api.get<QuestionPaper>(`/ai/papers/${selectedPaperId}`),
    enabled: Boolean(selectedPaperId),
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const paperSubject = useMemo(
    () => (subjects.data || []).find((subject) => subject.id === Number(paperForm.subject_id)),
    [subjects.data, paperForm.subject_id],
  );
  const quizSubject = useMemo(
    () => (subjects.data || []).find((subject) => subject.id === Number(quizForm.subject_id)),
    [subjects.data, quizForm.subject_id],
  );

  const selectedQuiz = useMemo(
    () => (quizzes.data || []).find((quiz) => quiz.id === selectedQuizId) || null,
    [quizzes.data, selectedQuizId],
  );

  useEffect(() => {
    setQuizAnswers({});
    setQuizResult(null);
  }, [selectedQuizId]);

  const generatePaper = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paperForm.subject_id) {
      toastError("Choose a subject", "Papers are generated for a specific subject.");
      return;
    }
    setSaving(true);
    try {
      const paper = await api.post<QuestionPaper>("/ai/generate-paper", {
        subject_id: Number(paperForm.subject_id),
        unit_ids: paperForm.unit_ids,
        title: paperForm.title.trim() || null,
        total_marks: Number(paperForm.total_marks),
        duration_minutes: Number(paperForm.duration_minutes),
        difficulty: paperForm.difficulty,
        question_types: paperForm.question_types,
        num_questions: Number(paperForm.num_questions),
        include_answers: true,
        instructions: paperForm.instructions.trim() || null,
      });
      success("Question paper ready", `"${paper.title}" was generated with ${paper.questions.length} questions.`);
      queryClient.invalidateQueries({ queryKey: ["papers"] });
      setPaperOpen(false);
      setSelectedPaperId(paper.id);
      setShowAnswers(false);
    } catch (error) {
      toastError("Paper generation failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const generateQuiz = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!quizForm.subject_id) {
      toastError("Choose a subject", "Quizzes are generated for a specific subject.");
      return;
    }
    setSaving(true);
    try {
      const quiz = await api.post<Quiz>("/ai/generate-quiz", {
        subject_id: Number(quizForm.subject_id),
        unit_id: quizForm.unit_id ? Number(quizForm.unit_id) : null,
        num_questions: Number(quizForm.num_questions),
        difficulty: quizForm.difficulty,
      });
      success("Quiz ready", `${quiz.questions.length} questions generated. Good luck!`);
      queryClient.invalidateQueries({ queryKey: ["quizzes"] });
      setQuizOpen(false);
      setSelectedQuizId(quiz.id);
      setTab("quizzes");
    } catch (error) {
      toastError("Quiz generation failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const submitQuiz = async () => {
    if (!selectedQuiz) return;
    const unanswered = selectedQuiz.questions.filter((question) => !quizAnswers[question.id]);
    if (unanswered.length) {
      toastError("Answer all questions", `${unanswered.length} question${unanswered.length === 1 ? "" : "s"} still need an answer.`);
      return;
    }
    setSaving(true);
    try {
      const result = await api.post<QuizResult>(`/ai/quizzes/${selectedQuiz.id}/submit`, { answers: quizAnswers });
      setQuizResult(result);
      success("Quiz submitted", `You scored ${Math.round(result.percentage)}%. Topic mastery has been updated.`);
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    } catch (error) {
      toastError("Submission failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (paper: QuestionPaper) => {
    try {
      await api.patch(`/ai/papers/${paper.id}`, { is_published: !paper.is_published });
      success(paper.is_published ? "Paper unpublished" : "Paper published", paper.is_published ? undefined : "Students in this subject can now see it.");
      queryClient.invalidateQueries({ queryKey: ["papers"] });
      queryClient.invalidateQueries({ queryKey: ["paper", paper.id] });
    } catch (error) {
      toastError("Could not update paper", error instanceof ApiError ? error.message : undefined);
    }
  };

  const exportPaper = async (paper: QuestionPaper, format: "pdf" | "docx") => {
    try {
      await downloadFile(
        `/ai/papers/${paper.id}/export?format=${format}&answers=${showAnswers}`,
        `${paper.title.replace(/[^A-Za-z0-9]+/g, "-")}.${format}`,
      );
      success("Export ready");
    } catch (error) {
      toastError("Export failed", error instanceof ApiError ? error.message : undefined);
    }
  };

  const removePaper = async () => {
    if (!deletePaper) return;
    setSaving(true);
    try {
      await api.delete(`/ai/papers/${deletePaper.id}`);
      success("Paper deleted");
      if (selectedPaperId === deletePaper.id) setSelectedPaperId(null);
      queryClient.invalidateQueries({ queryKey: ["papers"] });
      setDeletePaper(null);
    } catch (error) {
      toastError("Delete failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const paper = paperDetail.data;

  return (
    <div>
      <PageHeader
        eyebrow="Assessment studio"
        title="Exams & quizzes"
        description="Generate full question papers with answer keys, or take short adaptive quizzes that update topic mastery."
        actions={
          tab === "papers" ? (
            <Button onClick={() => setPaperOpen(true)}><FileText className="h-4 w-4" /> Generate paper</Button>
          ) : (
            <Button onClick={() => setQuizOpen(true)}><Sparkles className="h-4 w-4" /> Generate quiz</Button>
          )
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-4"><AiNotice configured={health.data.ai_configured} /></div>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={(value) => {
            setTab(value);
            setSelectedPaperId(null);
            setSelectedQuizId(null);
          }}
          items={[
            { value: "papers", label: "Question papers", icon: FileText, count: papers.data?.length },
            { value: "quizzes", label: "Practice quizzes", icon: ListChecks, count: quizzes.data?.length },
          ]}
        />
        <Select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="sm:w-64">
          <option value="">All subjects</option>
          {(subjects.data || []).map((subject) => (
            <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
          ))}
        </Select>
      </div>

      {tab === "papers" ? (
        <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <Card className="h-max">
            <CardHeader>
              <div>
                <CardTitle>Your papers</CardTitle>
                <CardDescription>Click a paper to view questions and answer keys.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto">
              {papers.isLoading ? (
                [1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-xl" />)
              ) : papers.data?.length ? (
                papers.data.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setSelectedPaperId(item.id);
                      setShowAnswers(false);
                    }}
                    className={cn(
                      "w-full rounded-2xl border p-3.5 text-left transition",
                      selectedPaperId === item.id
                        ? "border-brand-300 bg-brand-50/60 dark:border-brand-500/30 dark:bg-brand-500/10"
                        : "border-ink-100 hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-xs font-bold text-ink-800 dark:text-white">{item.title}</p>
                      <Badge tone={item.is_published ? "green" : "neutral"}>{item.is_published ? "Published" : "Draft"}</Badge>
                    </div>
                    <p className="mt-1.5 text-[10px] text-ink-400">
                      {item.total_marks} marks • {item.duration_minutes} min • {item.questions.length} questions • {humanize(item.difficulty)}
                    </p>
                  </button>
                ))
              ) : (
                <div className="py-8 text-center">
                  <FileText className="mx-auto h-7 w-7 text-brand-300" />
                  <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No papers yet</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => setPaperOpen(true)}>
                    <Plus className="h-3.5 w-3.5" /> Generate paper
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="min-h-[500px]">
            {paper ? (
              <>
                <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="brand">{humanize(paper.difficulty)}</Badge>
                        <Badge tone={paper.is_published ? "green" : "neutral"}>{paper.is_published ? "Published" : "Draft"}</Badge>
                      </div>
                      <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">{paper.title}</h2>
                      <p className="mt-1 text-[11px] text-ink-400">
                        {paper.total_marks} marks • {paper.duration_minutes} minutes • {paper.questions.length} questions
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="outline" size="sm" onClick={() => setShowAnswers((value) => !value)}>
                        <Eye className="h-3.5 w-3.5" /> {showAnswers ? "Hide answers" : "Show answers"}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => exportPaper(paper, "pdf")}>
                        <Download className="h-3.5 w-3.5" /> PDF
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => exportPaper(paper, "docx")}>
                        <Download className="h-3.5 w-3.5" /> DOCX
                      </Button>
                      {user?.role !== "student" && (
                        <Button
                          variant={paper.is_published ? "secondary" : "default"}
                          size="sm"
                          onClick={() => togglePublish(paper)}
                        >
                          {paper.is_published ? "Unpublish" : "Publish"}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setDeletePaper(paper)}
                        className="text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                        aria-label="Delete paper"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {paper.instructions && (
                    <p className="mt-3 rounded-xl bg-ink-50 px-3.5 py-2.5 text-xs leading-relaxed text-ink-500 dark:bg-white/[0.04] dark:text-ink-300">
                      {paper.instructions}
                    </p>
                  )}
                </div>
                <CardContent className="space-y-4">
                  {paper.questions.map((question, index) => (
                    <div key={question.id} className="rounded-2xl border border-ink-100 p-4 dark:border-white/[0.06]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 font-display text-[11px] font-bold text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                            {index + 1}
                          </div>
                          <div>
                            <p className="text-sm font-medium leading-relaxed text-ink-800 dark:text-white">{question.text}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <Badge tone="neutral">{humanize(question.question_type)}</Badge>
                              <Badge tone={question.difficulty === "hard" ? "rose" : question.difficulty === "easy" ? "green" : "amber"}>
                                {humanize(question.difficulty)}
                              </Badge>
                              <span className="text-[10px] font-semibold text-ink-400">{question.marks} marks</span>
                            </div>
                          </div>
                        </div>
                      </div>
                      {question.options && question.options.length > 0 && (
                        <div className="mt-3 grid gap-1.5 pl-10 sm:grid-cols-2">
                          {question.options.map((option, optionIndex) => (
                            <div key={optionIndex} className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] text-ink-600 dark:bg-white/[0.04] dark:text-ink-300">
                              <span className="mr-1 font-bold text-ink-400">{String.fromCharCode(65 + optionIndex)}.</span> {option}
                            </div>
                          ))}
                        </div>
                      )}
                      {showAnswers && (
                        <div className="mt-3 space-y-1.5 rounded-xl bg-emerald-50/60 p-3 text-[11px] dark:bg-emerald-500/[0.07]">
                          <p className="font-semibold text-emerald-800 dark:text-emerald-200">
                            Answer: {question.correct_answer || question.expected_answer || "See marking scheme"}
                          </p>
                          {question.explanation && <p className="leading-relaxed text-emerald-700/80 dark:text-emerald-300/80">{question.explanation}</p>}
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </>
            ) : (
              <div className="flex h-[520px] items-center justify-center p-6">
                <EmptyCard
                  icon={FileQuestion}
                  title="Select or generate a paper"
                  description="Create a paper from your syllabus and material, or open an existing one to review, publish and export."
                  action={<Button onClick={() => setPaperOpen(true)}><Sparkles className="h-4 w-4" /> Generate paper</Button>}
                />
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="h-max">
            <CardHeader>
              <div>
                <CardTitle>Practice quizzes</CardTitle>
                <CardDescription>Short, auto-marked, mastery-aware.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto">
              {quizzes.isLoading ? (
                [1, 2, 3].map((index) => <Skeleton key={index} className="h-16 w-full rounded-xl" />)
              ) : quizzes.data?.length ? (
                quizzes.data.map((quiz) => (
                  <button
                    key={quiz.id}
                    onClick={() => {
                      setSelectedQuizId(quiz.id);
                      setQuizResult(null);
                    }}
                    className={cn(
                      "w-full rounded-2xl border p-3.5 text-left transition",
                      selectedQuizId === quiz.id
                        ? "border-brand-300 bg-brand-50/60 dark:border-brand-500/30 dark:bg-brand-500/10"
                        : "border-ink-100 hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30",
                    )}
                  >
                    <p className="line-clamp-2 text-xs font-bold text-ink-800 dark:text-white">{quiz.title}</p>
                    <p className="mt-1 text-[10px] text-ink-400">{quiz.questions.length} questions • {humanize(quiz.difficulty)}</p>
                  </button>
                ))
              ) : (
                <div className="py-8 text-center">
                  <ListChecks className="mx-auto h-7 w-7 text-brand-300" />
                  <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No quizzes yet</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => setQuizOpen(true)}>
                    <Sparkles className="h-3.5 w-3.5" /> Generate quiz
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="min-h-[500px]">
            {selectedQuiz ? (
              quizResult ? (
                <div className="p-5 sm:p-6">
                  <div className="flex flex-col items-center rounded-2xl bg-gradient-to-br from-brand-50 to-white p-6 text-center dark:from-brand-500/10 dark:to-transparent">
                    <div className="relative flex h-24 w-24 items-center justify-center">
                      <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 100 100">
                        <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" className="text-brand-100 dark:text-white/10" strokeWidth="9" />
                        <circle
                          cx="50"
                          cy="50"
                          r="42"
                          fill="none"
                          stroke="currentColor"
                          className="text-brand-500"
                          strokeWidth="9"
                          strokeLinecap="round"
                          strokeDasharray={`${(quizResult.percentage / 100) * 264} 264`}
                        />
                      </svg>
                      <span className="font-display text-2xl font-extrabold text-ink-950 dark:text-white">{Math.round(quizResult.percentage)}%</span>
                    </div>
                    <h2 className="mt-3 font-display text-lg font-bold text-ink-900 dark:text-white">
                      {quizResult.percentage >= 75 ? "Excellent work" : quizResult.percentage >= 50 ? "Good progress" : "Keep practising"}
                    </h2>
                    <p className="mt-1 text-xs text-ink-400">
                      {quizResult.correct} correct • {quizResult.incorrect} incorrect • {quizResult.score}/{quizResult.total} marks
                    </p>
                    <div className="mt-4 flex gap-2">
                      <Button variant="outline" onClick={() => setQuizResult(null)}>
                        <RotateCcw className="h-4 w-4" /> Retake
                      </Button>
                      <Button onClick={() => { setSelectedQuizId(null); setQuizOpen(true); }}>
                        <Sparkles className="h-4 w-4" /> New quiz
                      </Button>
                    </div>
                  </div>
                  <div className="mt-5 space-y-3">
                    {quizResult.responses.map((response, index) => (
                      <div key={response.question_id} className={cn("rounded-2xl border p-4", response.is_correct ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]" : "border-rose-200 bg-rose-50/40 dark:border-rose-500/20 dark:bg-rose-500/[0.06]")}>
                        <div className="flex items-start gap-2.5">
                          {response.is_correct ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-ink-800 dark:text-white">Q{index + 1}. {response.question}</p>
                            <p className="mt-1.5 text-[11px] text-ink-500 dark:text-ink-300">Your answer: <span className="font-semibold">{response.your_answer || "—"}</span></p>
                            {!response.is_correct && (
                              <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Correct answer: <span className="font-semibold">{response.correct_answer}</span></p>
                            )}
                            {response.explanation && <p className="mt-1 text-[10px] leading-relaxed text-ink-400">{response.explanation}</p>}
                          </div>
                          <Badge tone={response.is_correct ? "green" : "rose"}>{response.is_correct ? `+${response.marks}` : "0"}/{response.marks}</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand">{humanize(selectedQuiz.difficulty)}</Badge>
                      <Badge tone="neutral">{selectedQuiz.questions.length} questions</Badge>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">{selectedQuiz.title}</h2>
                    <p className="mt-1 text-[11px] text-ink-400">
                      Answer every question, then submit for instant marking and topic-mastery updates.
                    </p>
                    <div className="mt-3">
                      <div className="mb-1 flex justify-between text-[10px] text-ink-400">
                        <span>{Object.keys(quizAnswers).length} of {selectedQuiz.questions.length} answered</span>
                        <span>{Math.round((Object.keys(quizAnswers).length / selectedQuiz.questions.length) * 100)}%</span>
                      </div>
                      <Progress value={(Object.keys(quizAnswers).length / selectedQuiz.questions.length) * 100} />
                    </div>
                  </div>
                  <div className="space-y-5 p-5 sm:p-6">
                    {selectedQuiz.questions.map((question, index) => (
                      <div key={question.id}>
                        <p className="text-sm font-medium leading-relaxed text-ink-800 dark:text-white">
                          <span className="mr-1.5 font-display font-bold text-brand-500">{index + 1}.</span>
                          {question.text}
                          <span className="ml-1.5 text-[10px] font-semibold text-ink-400">({question.marks} marks)</span>
                        </p>
                        <div className="mt-2.5 grid gap-1.5">
                          {(question.options || []).map((option, optionIndex) => {
                            const selected = quizAnswers[question.id] === option;
                            return (
                              <label
                                key={optionIndex}
                                className={cn(
                                  "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition",
                                  selected
                                    ? "border-brand-400 bg-brand-50/70 text-brand-800 ring-2 ring-brand-500/10 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200"
                                    : "border-ink-100 text-ink-600 hover:border-brand-200 hover:bg-brand-50/30 dark:border-white/10 dark:text-ink-300 dark:hover:border-brand-500/30",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={`q-${question.id}`}
                                  checked={selected}
                                  onChange={() => setQuizAnswers({ ...quizAnswers, [question.id]: option })}
                                  className="h-3.5 w-3.5 accent-brand-600"
                                />
                                <span className="font-semibold text-ink-400">{String.fromCharCode(65 + optionIndex)}.</span>
                                {option}
                              </label>
                            );
                          })}
                          {(!question.options || question.options.length === 0) && (
                            <Textarea
                              value={quizAnswers[question.id] || ""}
                              onChange={(event) => setQuizAnswers({ ...quizAnswers, [question.id]: event.target.value })}
                              placeholder="Type your answer…"
                              className="min-h-[70px]"
                            />
                          )}
                        </div>
                      </div>
                    ))}
                    <Button className="w-full" size="lg" onClick={submitQuiz} loading={saving}>
                      Submit quiz <ArrowLeft className="h-4 w-4 rotate-180" />
                    </Button>
                  </div>
                </>
              )
            ) : (
              <div className="flex h-[520px] items-center justify-center p-6">
                <EmptyCard
                  icon={BookOpenCheck}
                  title="Pick a quiz to begin"
                  description="Quizzes are auto-marked and feed your mastery analytics. Generate a new one from any subject."
                  action={<Button onClick={() => setQuizOpen(true)}><Sparkles className="h-4 w-4" /> Generate quiz</Button>}
                />
              </div>
            )}
          </Card>
        </div>
      )}

      <Dialog
        open={paperOpen}
        onClose={() => setPaperOpen(false)}
        title="Generate a question paper"
        description="Choose a blueprint; Gemini builds questions from your syllabus and material, then marks are reconciled to your total."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setPaperOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={generatePaper} loading={saving}><Sparkles className="h-4 w-4" /> Generate paper</Button>
          </>
        }
      >
        <form onSubmit={generatePaper} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject">
              <Select
                value={paperForm.subject_id}
                onChange={(event) => setPaperForm({ ...paperForm, subject_id: event.target.value, unit_ids: [] })}
              >
                <option value="">Choose a subject</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Paper title" hint="Leave blank to let the model name it.">
              <Input
                value={paperForm.title}
                onChange={(event) => setPaperForm({ ...paperForm, title: event.target.value })}
                placeholder="Mid-semester examination"
              />
            </Field>
          </div>

          {paperSubject && paperSubject.units.length > 0 && (
            <Field label="Units to cover" hint="Leave empty for the whole syllabus.">
              <div className="grid gap-1.5 rounded-xl border border-ink-200 p-2.5 dark:border-white/10 sm:grid-cols-2">
                {paperSubject.units.map((unit) => {
                  const checked = paperForm.unit_ids.includes(unit.id);
                  return (
                    <label key={unit.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-ink-50 dark:hover:bg-white/5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setPaperForm({
                            ...paperForm,
                            unit_ids: checked
                              ? paperForm.unit_ids.filter((id) => id !== unit.id)
                              : [...paperForm.unit_ids, unit.id],
                          })
                        }
                        className="h-3.5 w-3.5 rounded accent-brand-600"
                      />
                      <span className="text-ink-600 dark:text-ink-300">Unit {unit.number}: {unit.title}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Total marks">
              <Input type="number" min={10} max={200} value={paperForm.total_marks} onChange={(event) => setPaperForm({ ...paperForm, total_marks: event.target.value })} />
            </Field>
            <Field label="Duration (min)">
              <Input type="number" min={15} max={360} value={paperForm.duration_minutes} onChange={(event) => setPaperForm({ ...paperForm, duration_minutes: event.target.value })} />
            </Field>
            <Field label="Questions">
              <Input type="number" min={3} max={40} value={paperForm.num_questions} onChange={(event) => setPaperForm({ ...paperForm, num_questions: event.target.value })} />
            </Field>
            <Field label="Difficulty">
              <Select value={paperForm.difficulty} onChange={(event) => setPaperForm({ ...paperForm, difficulty: event.target.value })}>
                {DIFFICULTIES.map((difficulty) => <option key={difficulty} value={difficulty}>{humanize(difficulty)}</option>)}
              </Select>
            </Field>
          </div>

          <Field label="Question types">
            <div className="flex flex-wrap gap-2">
              {QUESTION_TYPES.map((type) => {
                const checked = paperForm.question_types.includes(type.value);
                return (
                  <button
                    key={type.value}
                    type="button"
                    onClick={() =>
                      setPaperForm({
                        ...paperForm,
                        question_types: checked
                          ? paperForm.question_types.filter((value) => value !== type.value)
                          : [...paperForm.question_types, type.value],
                      })
                    }
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-[11px] font-semibold transition",
                      checked
                        ? "border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300"
                        : "border-ink-200 text-ink-500 hover:border-brand-200 dark:border-white/10 dark:text-ink-300",
                    )}
                  >
                    {type.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Exam pattern / special instructions" hint="Optional: section split, compulsory questions, numerical emphasis.">
            <Textarea value={paperForm.instructions} onChange={(event) => setPaperForm({ ...paperForm, instructions: event.target.value })} placeholder="Section A: 5 short answers…" className="min-h-[80px]" />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title="Generate a practice quiz"
        description="Short auto-marked questions from the selected subject and unit."
        footer={
          <>
            <Button variant="outline" onClick={() => setQuizOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={generateQuiz} loading={saving}><Sparkles className="h-4 w-4" /> Generate quiz</Button>
          </>
        }
      >
        <form onSubmit={generateQuiz} className="space-y-4">
          <Field label="Subject">
            <Select value={quizForm.subject_id} onChange={(event) => setQuizForm({ ...quizForm, subject_id: event.target.value, unit_id: "" })}>
              <option value="">Choose a subject</option>
              {(subjects.data || []).map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Select value={quizForm.unit_id} onChange={(event) => setQuizForm({ ...quizForm, unit_id: event.target.value })} disabled={!quizSubject}>
              <option value="">Whole subject</option>
              {(quizSubject?.units || []).map((unit) => (
                <option key={unit.id} value={unit.id}>Unit {unit.number}: {unit.title}</option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Questions">
              <Select value={quizForm.num_questions} onChange={(event) => setQuizForm({ ...quizForm, num_questions: event.target.value })}>
                {[3, 5, 8, 10, 15, 20].map((count) => <option key={count} value={count}>{count} questions</option>)}
              </Select>
            </Field>
            <Field label="Difficulty">
              <Select value={quizForm.difficulty} onChange={(event) => setQuizForm({ ...quizForm, difficulty: event.target.value })}>
                {DIFFICULTIES.map((difficulty) => <option key={difficulty} value={difficulty}>{humanize(difficulty)}</option>)}
              </Select>
            </Field>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletePaper)}
        onClose={() => setDeletePaper(null)}
        onConfirm={removePaper}
        title="Delete this question paper?"
        description="The paper and all its questions will be permanently removed."
        loading={saving}
        confirmLabel="Delete paper"
      />
    </div>
  );
}
