import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lightbulb,
  ListChecks,
  Plus,
  Sparkles,
  Target,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  Field,
  Input,
  PageHeader,
  Progress,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { AiNotice, EmptyCard, ErrorState } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDateTime, humanize, scoreTone } from "@/lib/utils";
import type { Evaluation as EvaluationRecord, Health, Subject } from "@/types";

const MAX_MARKS = [5, 10, 15, 20, 25, 30];

const statusTone = {
  ai_reviewed: "brand",
  reviewed: "amber",
  approved: "green",
} as const;

export default function Evaluation() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [subjectFilter, setSubjectFilter] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    subject_id: "",
    question_text: "",
    answer_text: "",
    expected_answer: "",
    topic: "",
    max_marks: "10",
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const evaluations = useQuery({
    queryKey: ["evaluations", subjectFilter],
    queryFn: () =>
      api.get<EvaluationRecord[]>("/ai/evaluations", { subject_id: subjectFilter || undefined }),
  });

  const filtered = useMemo(() => evaluations.data || [], [evaluations.data]);

  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filtered.some((item) => item.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  const selected = filtered.find((item) => item.id === selectedId) || null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.subject_id) {
      toastError("Choose a subject", "Evaluations are linked to a subject.");
      return;
    }
    if (!form.question_text.trim() || !form.answer_text.trim()) {
      toastError("Question and answer required", "Add the question and your written answer.");
      return;
    }
    setSaving(true);
    try {
      const result = await api.post<EvaluationRecord>("/ai/evaluate-answer", {
        subject_id: Number(form.subject_id),
        question_text: form.question_text.trim(),
        answer_text: form.answer_text.trim(),
        expected_answer: form.expected_answer.trim() || null,
        topic: form.topic.trim() || null,
        max_marks: Number(form.max_marks),
        rubric: [],
      });
      success("Answer evaluated", "The AI marks are advisory until a teacher approves them.");
      queryClient.invalidateQueries({ queryKey: ["evaluations"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setCreateOpen(false);
      setSelectedId(result.id);
      setForm({ subject_id: form.subject_id, question_text: "", answer_text: "", expected_answer: "", topic: "", max_marks: form.max_marks });
    } catch (error) {
      toastError("Evaluation failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const score = selected?.final_score ?? selected?.ai_score ?? null;

  return (
    <div>
      <PageHeader
        eyebrow="Descriptive practice"
        title="Answer evaluation"
        description="Write a long-form answer, get structured AI marking with a model answer, then send it to your teacher for final approval."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Evaluate an answer
          </Button>
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-4">
          <AiNotice configured={health.data.ai_configured} title="AI evaluation needs Gemini" />
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-ink-400">
          <ClipboardCheck className="h-4 w-4 text-brand-500" />
          {user?.role === "student"
            ? "Your AI evaluations stay advisory until a teacher publishes a final score."
            : "Review student submissions from the evaluation desk."}
        </div>
        <Select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="sm:w-64">
          <option value="">All subjects</option>
          {(subjects.data || []).map((subject) => (
            <option key={subject.id} value={subject.id}>
              {subject.code} — {subject.name}
            </option>
          ))}
        </Select>
      </div>

      {evaluations.isError ? (
        <ErrorState error={evaluations.error} onRetry={() => evaluations.refetch()} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="h-max">
            <CardHeader>
              <div>
                <CardTitle>Evaluation history</CardTitle>
                <CardDescription>AI and teacher-reviewed answer submissions.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto">
              {evaluations.isLoading ? (
                [1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)
              ) : filtered.length ? (
                filtered.map((item) => {
                  const itemScore = item.final_score ?? item.ai_score;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={cn(
                        "w-full rounded-2xl border p-3.5 text-left transition",
                        selectedId === item.id
                          ? "border-brand-300 bg-brand-50/60 dark:border-brand-500/30 dark:bg-brand-500/10"
                          : "border-ink-100 hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-2 text-xs font-bold text-ink-800 dark:text-white">
                          {item.question_text}
                        </p>
                        <Badge tone={statusTone[item.status as keyof typeof statusTone] || "neutral"}>
                          {item.status === "approved" ? "Teacher approved" : humanize(item.status)}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="truncate text-[10px] text-ink-400">
                          {item.topic || "General"} • {formatDateTime(item.created_at)}
                        </p>
                        <span className={cn("shrink-0 text-xs font-bold", scoreTone(itemScore ? (itemScore / item.max_marks) * 100 : null))}>
                          {itemScore != null ? `${itemScore}/${item.max_marks}` : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="py-10 text-center">
                  <FileText className="mx-auto h-7 w-7 text-brand-300" />
                  <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No evaluations yet</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => setCreateOpen(true)}>
                    <Sparkles className="h-3.5 w-3.5" /> Evaluate your first answer
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="min-h-[520px]">
            {selected ? (
              <>
                <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={statusTone[selected.status as keyof typeof statusTone] || "neutral"}>
                          {selected.status === "approved" ? (
                            <><UserCheck className="h-3 w-3" /> Teacher approved</>
                          ) : (
                            <><Sparkles className="h-3 w-3" /> Advisory AI marking</>
                          )}
                        </Badge>
                        {selected.topic && <Badge tone="neutral">{selected.topic}</Badge>}
                      </div>
                      <h2 className="mt-2 font-display text-lg font-bold leading-snug text-ink-950 dark:text-white">
                        {selected.question_text}
                      </h2>
                      <p className="mt-1 text-[11px] text-ink-400">
                        {formatDateTime(selected.created_at)} • {selected.max_marks} marks
                      </p>
                    </div>
                    <div className="shrink-0 rounded-2xl bg-ink-50 px-4 py-3 text-center dark:bg-white/[0.04]">
                      <p className={cn("font-display text-2xl font-extrabold", scoreTone(score != null ? (score / selected.max_marks) * 100 : null))}>
                        {score != null ? score : "—"}
                      </p>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">
                        of {selected.max_marks}
                      </p>
                      {selected.final_score != null && selected.ai_score != null && (
                        <p className="mt-1 text-[9px] text-ink-400">AI gave {selected.ai_score}</p>
                      )}
                    </div>
                  </div>
                  {selected.advisory && (
                    <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      This mark is advisory. A teacher can adjust the score and publish the final result.
                    </p>
                  )}
                </div>

                <CardContent className="space-y-5">
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Your answer</p>
                    <div className="max-h-44 overflow-y-auto rounded-2xl bg-ink-50/70 p-4 text-xs leading-6 text-ink-600 dark:bg-white/[0.03] dark:text-ink-300">
                      <Markdown content={selected.answer_text} />
                    </div>
                  </div>

                  {selected.evaluation ? (
                    <>
                      {selected.evaluation.criteria?.length > 0 && (
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">
                            <ListChecks className="h-3.5 w-3.5" /> Marking criteria
                          </p>
                          <div className="space-y-2.5">
                            {selected.evaluation.criteria.map((criterion, index) => (
                              <div key={index} className="rounded-2xl border border-ink-100 p-3 dark:border-white/[0.06]">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-ink-700 dark:text-ink-200">{criterion.name}</p>
                                  <span className="text-[11px] font-bold text-brand-600 dark:text-brand-300">
                                    {criterion.score}/{criterion.max}
                                  </span>
                                </div>
                                <Progress
                                  value={criterion.max ? (criterion.score / criterion.max) * 100 : 0}
                                  className="mt-2 h-1.5"
                                />
                                {criterion.comment && (
                                  <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">{criterion.comment}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {selected.evaluation.overall_feedback && (
                        <div>
                          <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">
                            <Target className="h-3.5 w-3.5" /> Examiner feedback
                          </p>
                          <div className="rounded-2xl bg-brand-50/60 p-4 text-xs leading-relaxed text-ink-600 dark:bg-brand-500/10 dark:text-ink-200">
                            <Markdown content={selected.evaluation.overall_feedback} />
                          </div>
                        </div>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        {selected.evaluation.strengths?.length > 0 && (
                          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
                            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Strengths
                            </p>
                            <ul className="mt-2 space-y-1">
                              {selected.evaluation.strengths.map((item, index) => (
                                <li key={index} className="text-[11px] leading-relaxed text-emerald-800/80 dark:text-emerald-200/80">
                                  • {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {selected.evaluation.improvements?.length > 0 && (
                          <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-4 dark:border-amber-500/20 dark:bg-amber-500/[0.06]">
                            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                              <Lightbulb className="h-3.5 w-3.5" /> Improvements
                            </p>
                            <ul className="mt-2 space-y-1">
                              {selected.evaluation.improvements.map((item, index) => (
                                <li key={index} className="text-[11px] leading-relaxed text-amber-800/80 dark:text-amber-200/80">
                                  • {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      {selected.evaluation.missing_points?.length > 0 && (
                        <div>
                          <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">
                            <TriangleAlert className="h-3.5 w-3.5" /> Missing points
                          </p>
                          <div className="space-y-1.5">
                            {selected.evaluation.missing_points.map((point, index) => (
                              <p key={index} className="rounded-xl bg-rose-50/60 px-3 py-2 text-[11px] leading-relaxed text-rose-700 dark:bg-rose-500/[0.07] dark:text-rose-200">
                                {point}
                              </p>
                            ))}
                          </div>
                        </div>
                      )}

                      {selected.evaluation.reference_answer && (
                        <div>
                          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Reference answer</p>
                          <div className="rounded-2xl border border-ink-100 p-4 text-xs leading-6 text-ink-600 dark:border-white/[0.06] dark:text-ink-300">
                            <Markdown content={selected.evaluation.reference_answer} />
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-ink-400">No detailed evaluation is available for this submission.</p>
                  )}

                  {selected.teacher_feedback && (
                    <div>
                      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">
                        <UserCheck className="h-3.5 w-3.5" /> Teacher feedback
                      </p>
                      <p className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4 text-xs leading-relaxed text-ink-600 dark:border-brand-500/20 dark:bg-brand-500/10 dark:text-ink-200">
                        {selected.teacher_feedback}
                      </p>
                    </div>
                  )}
                </CardContent>
              </>
            ) : (
              <div className="flex h-[520px] items-center justify-center p-6">
                <EmptyCard
                  icon={FileText}
                  title="No evaluation selected"
                  description="Submit a written answer to see criterion-level marking, missing points and a model answer."
                  action={<Button onClick={() => setCreateOpen(true)}><Sparkles className="h-4 w-4" /> Evaluate an answer</Button>}
                />
              </div>
            )}
          </Card>
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Evaluate a descriptive answer"
        description="Gemini marks against a rubric and returns structured, explainable feedback."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={submit} loading={saving}><Sparkles className="h-4 w-4" /> Evaluate answer</Button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_140px_130px]">
            <Field label="Subject">
              <Select value={form.subject_id} onChange={(event) => setForm({ ...form, subject_id: event.target.value })}>
                <option value="">Choose a subject</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Topic (optional)">
              <Input value={form.topic} onChange={(event) => setForm({ ...form, topic: event.target.value })} placeholder="e.g. Normalisation" />
            </Field>
            <Field label="Max marks">
              <Select value={form.max_marks} onChange={(event) => setForm({ ...form, max_marks: event.target.value })}>
                {MAX_MARKS.map((marks) => <option key={marks} value={marks}>{marks} marks</option>)}
              </Select>
            </Field>
          </div>

          <Field label="Question">
            <Textarea
              value={form.question_text}
              onChange={(event) => setForm({ ...form, question_text: event.target.value })}
              placeholder="Explain the third normal form with a suitable example…"
              className="min-h-[80px]"
            />
          </Field>

          <Field label="Your answer" hint="Write as you would in an exam. Longer, structured answers are marked more reliably.">
            <Textarea
              value={form.answer_text}
              onChange={(event) => setForm({ ...form, answer_text: event.target.value })}
              placeholder="Start writing your answer…"
              className="min-h-[170px]"
            />
          </Field>

          <Field label="Expected answer / rubric (optional)" hint="Paste a model answer or marking scheme to make evaluation stricter.">
            <Textarea
              value={form.expected_answer}
              onChange={(event) => setForm({ ...form, expected_answer: event.target.value })}
              placeholder="Key points the examiner expects…"
              className="min-h-[90px]"
            />
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
