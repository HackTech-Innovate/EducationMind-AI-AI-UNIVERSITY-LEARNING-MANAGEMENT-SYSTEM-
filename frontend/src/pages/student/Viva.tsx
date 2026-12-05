import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Lightbulb,
  Mic,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Target,
  TriangleAlert,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  Field,
  PageHeader,
  Progress,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { AiNotice, ErrorState } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDateTime, humanize } from "@/lib/utils";
import type {
  Health,
  Subject,
  VivaAnswerResponse,
  VivaReport,
  VivaSession,
} from "@/types";

const MODES = ["beginner", "intermediate", "advanced", "university", "random"];
const DIFFICULTIES = ["mixed", "easy", "medium", "hard"];

interface VivaEvaluation {
  marks_awarded?: number;
  max_marks?: number;
  feedback?: string;
  correct_points?: string[];
  missing_points?: string[];
  model_answer?: string;
  criteria?: Record<string, number>;
}

export default function Viva() {
  const [params] = useSearchParams();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [startOpen, setStartOpen] = useState(false);
  const [session, setSession] = useState<VivaSession | null>(null);
  const [evaluation, setEvaluation] = useState<VivaEvaluation | null>(null);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    subject_id: params.get("subject") || "",
    unit_id: params.get("unit") || "",
    mode: "intermediate",
    difficulty: "medium",
    num_questions: "5",
    duration_minutes: "20",
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const sessions = useQuery({
    queryKey: ["viva-sessions"],
    queryFn: () => api.get<VivaSession[]>("/ai/viva/sessions"),
  });

  const chosenSubject = (subjects.data || []).find((subject) => subject.id === Number(sessionForm.subject_id));

  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sessionForm.subject_id) {
      toastError("Choose a subject", "A viva needs a subject to examine.");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<VivaSession>("/ai/viva/start", {
        subject_id: Number(sessionForm.subject_id),
        unit_id: sessionForm.unit_id ? Number(sessionForm.unit_id) : null,
        mode: sessionForm.mode,
        difficulty: sessionForm.difficulty,
        num_questions: Number(sessionForm.num_questions),
        duration_minutes: Number(sessionForm.duration_minutes),
      });
      setSession(created);
      setEvaluation(null);
      setAnswer("");
      setStartOpen(false);
      queryClient.invalidateQueries({ queryKey: ["viva-sessions"] });
      success("Viva started", "The examiner has prepared your first question.");
    } catch (error) {
      toastError("Could not start viva", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const submitAnswer = async () => {
    if (!session?.question) return;
    if (answer.trim().length < 2) {
      toastError("Answer required", "Write at least a short answer before continuing.");
      return;
    }
    setSaving(true);
    try {
      const response = await api.post<VivaAnswerResponse>("/ai/viva/answer", {
        session_id: session.id,
        answer: answer.trim(),
      });
      setEvaluation(response.evaluation as VivaEvaluation);
      setSession(response.session);
      setAnswer("");
      queryClient.invalidateQueries({ queryKey: ["viva-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      if (response.session.status === "completed") {
        success("Viva complete", "Your examiner report is ready.");
      }
    } catch (error) {
      toastError("Could not submit answer", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    if (!session) return;
    setSaving(true);
    try {
      const finished = await api.post<VivaSession>(`/ai/viva/${session.id}/finish`);
      setSession(finished);
      queryClient.invalidateQueries({ queryKey: ["viva-sessions"] });
      success("Viva finished", "A report was generated from your answered questions.");
    } catch (error) {
      toastError("Could not finish viva", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openSession = async (id: number) => {
    try {
      const data = await api.get<VivaSession>(`/ai/viva/${id}`);
      setSession(data);
      setEvaluation(null);
      setAnswer("");
    } catch (error) {
      toastError("Could not open session", error instanceof ApiError ? error.message : undefined);
    }
  };

  const reset = () => {
    setSession(null);
    setEvaluation(null);
    setAnswer("");
  };

  const report = session?.report as VivaReport | null | undefined;
  const progress = session ? (session.current_index / session.total_questions) * 100 : 0;

  return (
    <div>
      <PageHeader
        eyebrow="Oral examination practice"
        title="AI viva examiner"
        description="A multi-question viva that adapts to your answers, awards marks, and produces an examiner report with revision priorities."
        actions={
          session ? (
            <Button variant="outline" onClick={reset}><RefreshCw className="h-4 w-4" /> New viva</Button>
          ) : (
            <Button onClick={() => setStartOpen(true)}><PlayCircle className="h-4 w-4" /> Start a viva</Button>
          )
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-4"><AiNotice configured={health.data.ai_configured} title="Viva practice needs Gemini" /></div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div>
          {session ? (
            session.status === "completed" ? (
              <Card className="overflow-hidden">
                <div className="bg-brand-gradient p-6 text-white sm:p-8">
                  <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">Examiner report</p>
                      <h2 className="mt-1 font-display text-2xl font-extrabold">
                        {session.total_marks > 0 ? `${Math.round((session.marks_obtained / session.total_marks) * 100)}%` : "—"}
                      </h2>
                      <p className="mt-1 text-xs text-white/70">
                        {session.marks_obtained} / {session.total_marks} marks • {report?.answered_questions ?? 0} of {session.total_questions} answered
                      </p>
                    </div>
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white/20 bg-white/10">
                      <Award className="h-9 w-9" />
                    </div>
                  </div>
                  <div className="mt-5">
                    <div className="h-2 overflow-hidden rounded-full bg-white/20">
                      <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(0, Math.min(100, (session.marks_obtained / Math.max(1, session.total_marks)) * 100))}%` }} />
                    </div>
                  </div>
                </div>
                <CardContent className="space-y-5">
                  {report?.overall_summary ? (
                    <div className="rounded-2xl bg-brand-50/70 p-4 text-sm leading-relaxed text-brand-900 dark:bg-brand-500/10 dark:text-brand-100">
                      {report.overall_summary}
                    </div>
                  ) : (
                    <p className="rounded-2xl bg-amber-50 p-4 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                      The final AI report could not be generated, but your marks were preserved. Retake the viva to get a full report.
                    </p>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <ReportList title="Strengths" icon={CheckCircle2} tone="emerald" items={report?.strengths} />
                    <ReportList title="Weak topics" icon={TriangleAlert} tone="rose" items={report?.weak_topics} />
                    <ReportList title="Common mistakes" icon={Target} tone="amber" items={report?.common_mistakes} />
                    <ReportList title="Suggested practice" icon={Lightbulb} tone="brand" items={report?.recommended_practice} />
                  </div>

                  {report?.recommended_revision && report.recommended_revision.length > 0 && (
                    <div className="rounded-2xl border border-ink-100 p-4 dark:border-white/[0.06]">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-ink-800 dark:text-white">
                        <BookOpen className="h-4 w-4 text-brand-500" /> Recommended revision
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {report.recommended_revision.map((item, index) => (
                          <li key={index} className="flex items-start gap-2 text-xs text-ink-500 dark:text-ink-300">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-400" /> {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {report?.examiner_remarks && (
                    <blockquote className="border-l-4 border-brand-300 pl-4 text-xs italic leading-relaxed text-ink-500 dark:border-brand-500/40 dark:text-ink-300">
                      {report.examiner_remarks}
                    </blockquote>
                  )}

                  {session.questions && session.questions.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-bold text-ink-800 dark:text-white">Transcript</p>
                      <div className="space-y-2">
                        {session.questions.map((question) => (
                          <div key={question.id} className="rounded-xl border border-ink-100 p-3 dark:border-white/[0.06]">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-ink-700 dark:text-ink-200">Q{question.index}. {question.question}</p>
                              <Badge tone={(question.marks_awarded ?? 0) >= 6 ? "green" : "rose"}>
                                {question.marks_awarded ?? 0}/{question.marks}
                              </Badge>
                            </div>
                            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-400">Your answer: {question.answer || "Not answered"}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => { reset(); setStartOpen(true); }}>
                      <PlayCircle className="h-4 w-4" /> Take another viva
                    </Button>
                    <Button variant="outline" onClick={reset}>Back to history</Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand"><Mic className="h-3 w-3" /> {humanize(session.mode)}</Badge>
                      <Badge tone="neutral">{humanize(session.difficulty)}</Badge>
                      <Badge tone="neutral">{session.total_marks} marks</Badge>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-ink-400">
                      <Clock className="h-3.5 w-3.5" /> Question {session.current_index} of {session.total_questions}
                    </div>
                  </div>
                  <div className="mt-3">
                    <Progress value={progress} />
                  </div>
                  <div className="mt-2 flex justify-between text-[10px] text-ink-400">
                    <span>Marks so far: <span className="font-bold text-ink-600 dark:text-ink-200">{session.marks_obtained}</span></span>
                    <span>{Math.round(progress)}% complete</span>
                  </div>
                </div>

                <CardContent className="space-y-4">
                  {evaluation && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/[0.07]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                          Previous answer · {evaluation.marks_awarded}/{evaluation.max_marks ?? 10} marks
                        </p>
                        <Badge tone={(evaluation.marks_awarded ?? 0) >= 6 ? "green" : "rose"}>
                          {(evaluation.marks_awarded ?? 0) >= 6 ? "Good" : "Needs work"}
                        </Badge>
                      </div>
                      {evaluation.feedback && (
                        <p className="mt-1.5 text-xs leading-relaxed text-emerald-800/80 dark:text-emerald-200/80">{evaluation.feedback}</p>
                      )}
                      {evaluation.missing_points && evaluation.missing_points.length > 0 && (
                        <div className="mt-2">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700/70 dark:text-emerald-300/70">Missing points</p>
                          <ul className="mt-1 space-y-1">
                            {evaluation.missing_points.map((point, index) => (
                              <li key={index} className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80">• {point}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {session.question ? (
                    <>
                      <div className="rounded-2xl border border-ink-100 bg-ink-50/50 p-5 dark:border-white/[0.06] dark:bg-white/[0.03]">
                        <div className="flex items-center gap-2">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
                            <GraduationCap className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">Examiner</p>
                            {session.question.topic && <p className="text-[10px] text-brand-500">{session.question.topic}</p>}
                          </div>
                          <span className="ml-auto text-[10px] font-semibold text-ink-400">{session.question.marks} marks</span>
                        </div>
                        <p className="mt-3 text-base font-medium leading-relaxed text-ink-900 dark:text-white">
                          {session.question.question}
                        </p>
                      </div>

                      <Field label="Your answer" hint="Answer in your own words. The examiner evaluates understanding, accuracy, completeness and clarity.">
                        <Textarea
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          placeholder="Type your answer here…"
                          className="min-h-[150px]"
                        />
                      </Field>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button variant="ghost" onClick={finish} disabled={saving} className="text-ink-400">
                          Finish early
                        </Button>
                        <Button onClick={submitAnswer} loading={saving}>
                          Submit answer <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="py-10 text-center">
                      <p className="text-xs text-ink-400">Loading the next question…</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          ) : (
            <Card className="overflow-hidden">
              <div className="bg-brand-gradient p-6 text-white sm:p-8">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">
                  <Mic className="h-3.5 w-3.5" /> Oral examination simulator
                </div>
                <h2 className="mt-2 max-w-lg font-display text-2xl font-extrabold leading-tight">
                  Face a viva that listens, probes and marks like an examiner.
                </h2>
                <p className="mt-2 max-w-xl text-xs leading-relaxed text-white/70">
                  Each answer is evaluated on conceptual understanding, technical accuracy, completeness,
                  clarity and problem solving. Questions adapt to what you got right or missed.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button onClick={() => setStartOpen(true)} className="bg-white text-brand-700 hover:bg-brand-50">
                    <PlayCircle className="h-4 w-4" /> Start a viva
                  </Button>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-semibold text-white/80">
                    <Sparkles className="h-3 w-3" /> Adaptive questioning
                  </span>
                </div>
              </div>
              <CardContent className="grid gap-3 sm:grid-cols-3">
                {[
                  { icon: Target, title: "Focused", detail: "Choose a subject and optional unit." },
                  { icon: ClipboardCheck, title: "Marked", detail: "0–10 per question with missing points." },
                  { icon: Award, title: "Reported", detail: "Strengths, gaps and revision plan." },
                ].map((item) => (
                  <div key={item.title} className="rounded-2xl border border-ink-100 p-4 dark:border-white/[0.06]">
                    <item.icon className="h-5 w-5 text-brand-500" />
                    <p className="mt-2 text-xs font-bold text-ink-800 dark:text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-ink-400">{item.detail}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="h-max">
          <CardHeader>
            <div>
              <CardTitle>Viva history</CardTitle>
              <p className="mt-1 text-[11px] text-ink-400">Open a completed session to revisit its report.</p>
            </div>
          </CardHeader>
          <CardContent className="max-h-[calc(100vh-280px)] space-y-2 overflow-y-auto">
            {sessions.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-16 w-full rounded-xl" />)
            ) : sessions.isError ? (
              <ErrorState error={sessions.error} onRetry={() => sessions.refetch()} />
            ) : sessions.data?.length ? (
              sessions.data.map((item) => {
                const percent = item.total_marks ? (item.marks_obtained / item.total_marks) * 100 : 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => openSession(item.id)}
                    className={cn(
                      "w-full rounded-2xl border p-3 text-left transition hover:border-brand-200 dark:hover:border-brand-500/30",
                      session?.id === item.id
                        ? "border-brand-300 bg-brand-50/60 dark:border-brand-500/30 dark:bg-brand-500/10"
                        : "border-ink-100 dark:border-white/[0.06]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-xs font-semibold text-ink-800 dark:text-white">
                        {item.subject_name || "Viva"}
                      </p>
                      <Badge tone={item.status === "completed" ? "green" : "amber"}>{humanize(item.status)}</Badge>
                    </div>
                    <p className="mt-1 text-[10px] text-ink-400">
                      {humanize(item.mode)} • {item.total_questions} questions
                      {item.status === "completed" ? ` • ${Math.round(percent)}%` : ""}
                    </p>
                    <p className="mt-0.5 text-[9px] text-ink-300">{formatDateTime(item.finished_at || item.started_at || "")}</p>
                  </button>
                );
              })
            ) : (
              <div className="py-8 text-center">
                <Mic className="mx-auto h-7 w-7 text-brand-300" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No vivas yet</p>
                <p className="mt-1 text-[10px] text-ink-400">Your sessions will appear here.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title="Start a viva"
        description="The examiner will use your subject's syllabus and material to generate questions."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setStartOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={start} loading={saving}><PlayCircle className="h-4 w-4" /> Begin viva</Button>
          </>
        }
      >
        <form onSubmit={start} className="space-y-4">
          <Field label="Subject">
            <Select
              value={sessionForm.subject_id}
              onChange={(event) => setSessionForm({ ...sessionForm, subject_id: event.target.value, unit_id: "" })}
            >
              <option value="">Choose a subject</option>
              {(subjects.data || []).map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Select
              value={sessionForm.unit_id}
              onChange={(event) => setSessionForm({ ...sessionForm, unit_id: event.target.value })}
              disabled={!chosenSubject}
            >
              <option value="">Whole subject</option>
              {(chosenSubject?.units || []).map((unit) => (
                <option key={unit.id} value={unit.id}>Unit {unit.number}: {unit.title}</option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Examiner mode">
              <Select value={sessionForm.mode} onChange={(event) => setSessionForm({ ...sessionForm, mode: event.target.value })}>
                {MODES.map((mode) => <option key={mode} value={mode}>{humanize(mode)}</option>)}
              </Select>
            </Field>
            <Field label="Difficulty">
              <Select value={sessionForm.difficulty} onChange={(event) => setSessionForm({ ...sessionForm, difficulty: event.target.value })}>
                {DIFFICULTIES.map((difficulty) => <option key={difficulty} value={difficulty}>{humanize(difficulty)}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Number of questions">
              <Select value={sessionForm.num_questions} onChange={(event) => setSessionForm({ ...sessionForm, num_questions: event.target.value })}>
                {Array.from({ length: 15 }, (_, index) => index + 1).map((count) => (
                  <option key={count} value={count}>{count} question{count === 1 ? "" : "s"}</option>
                ))}
              </Select>
            </Field>
            <Field label="Duration">
              <Select value={sessionForm.duration_minutes} onChange={(event) => setSessionForm({ ...sessionForm, duration_minutes: event.target.value })}>
                {[10, 15, 20, 30, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
              </Select>
            </Field>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function ReportList({
  title,
  icon: Icon,
  tone,
  items,
}: {
  title: string;
  icon: typeof CheckCircle2;
  tone: "emerald" | "rose" | "amber" | "brand";
  items?: string[];
}) {
  if (!items || items.length === 0) return null;
  const tones = {
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
    brand: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
  };
  return (
    <div className="rounded-2xl border border-ink-100 p-4 dark:border-white/[0.06]">
      <p className="flex items-center gap-1.5 text-xs font-bold text-ink-800 dark:text-white">
        <span className={cn("flex h-6 w-6 items-center justify-center rounded-lg", tones[tone])}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        {title}
      </p>
      <ul className="mt-2 space-y-1.5">
        {items.map((item, index) => (
          <li key={index} className="text-[11px] leading-relaxed text-ink-500 dark:text-ink-300">• {item}</li>
        ))}
      </ul>
    </div>
  );
}
