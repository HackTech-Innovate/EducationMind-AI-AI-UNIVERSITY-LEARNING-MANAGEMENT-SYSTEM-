import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  RefreshCw,
  Sparkles,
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
  Field,
  Input,
  PageHeader,
  Progress,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { EmptyCard, ErrorState } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDateTime, humanize, scoreTone } from "@/lib/utils";
import type { Evaluation } from "@/types";

const statusTone = {
  ai_reviewed: "brand",
  reviewed: "amber",
  approved: "green",
} as const;

export default function TeacherReviews() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [pendingOnly, setPendingOnly] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ final_score: "", feedback: "", publish: true });

  const reviews = useQuery({
    queryKey: ["teacher-reviews", pendingOnly],
    queryFn: () => api.get<Evaluation[]>("/teacher/evaluations", { pending_only: pendingOnly }),
  });

  const list = useMemo(() => reviews.data || [], [reviews.data]);
  const selected = list.find((item) => item.id === selectedId) || null;

  useEffect(() => {
    if (!list.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !list.some((item) => item.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }, [list, selectedId]);

  useEffect(() => {
    if (selected) {
      const suggested = selected.final_score ?? selected.ai_score;
      setForm({
        final_score: suggested != null ? String(suggested) : "",
        feedback: selected.teacher_feedback || "",
        publish: selected.status === "approved",
      });
    }
  }, [selectedId, selected?.id]);

  const review = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const score = Number(form.final_score);
    if (!Number.isFinite(score) || score < 0 || score > selected.max_marks) {
      toastError("Invalid score", `Enter a final score between 0 and ${selected.max_marks}.`);
      return;
    }
    setSaving(true);
    try {
      await api.post(`/teacher/evaluations/${selected.id}/review`, {
        final_score: score,
        feedback: form.feedback.trim() || null,
        publish: form.publish,
      });
      success(form.publish ? "Evaluation approved" : "Review saved", form.publish ? "The student has been notified and mastery updated." : "The final score remains unpublished.");
      queryClient.invalidateQueries({ queryKey: ["teacher-reviews"] });
      queryClient.invalidateQueries({ queryKey: ["teacher-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["teacher-dashboard"] });
      if (form.publish && pendingOnly) setSelectedId(null);
    } catch (error) {
      toastError("Could not save review", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Evaluation desk"
        title="Review AI evaluations"
        description="Approve or adjust advisory AI marks on descriptive answers. Published scores update student mastery."
        actions={
          <div className="flex items-center gap-2 rounded-xl border border-ink-200 px-3.5 py-2.5 dark:border-white/10">
            <Switch checked={pendingOnly} onChange={setPendingOnly} label="Pending only" />
          </div>
        }
      />

      {reviews.isError ? (
        <ErrorState error={reviews.error} onRetry={() => reviews.refetch()} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="h-max">
            <CardHeader>
              <div>
                <CardTitle>Submissions</CardTitle>
                <CardDescription>{pendingOnly ? "Awaiting a final decision." : "All evaluations from your classes."}</CardDescription>
              </div>
              <Button variant="ghost" size="icon-sm" onClick={() => reviews.refetch()} aria-label="Refresh">
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="max-h-[calc(100vh-300px)] space-y-2 overflow-y-auto">
              {reviews.isLoading ? (
                [1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)
              ) : list.length ? (
                list.map((item) => (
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
                      <p className="line-clamp-2 text-xs font-bold text-ink-800 dark:text-white">{item.question_text}</p>
                      <Badge tone={statusTone[item.status as keyof typeof statusTone] || "neutral"}>{humanize(item.status)}</Badge>
                    </div>
                    <p className="mt-1.5 text-[10px] text-ink-400">
                      {item.topic || "General"} • AI {item.ai_score ?? "—"}/{item.max_marks} • {formatDateTime(item.created_at)}
                    </p>
                  </button>
                ))
              ) : (
                <div className="py-10 text-center">
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                  <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">Nothing pending</p>
                  <p className="mt-1 text-[11px] text-ink-400">All AI evaluations have been reviewed.</p>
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
                          {selected.status === "approved" ? <><UserCheck className="h-3 w-3" /> Approved</> : <><Sparkles className="h-3 w-3" /> AI advisory</>}
                        </Badge>
                        {selected.topic && <Badge tone="neutral">{selected.topic}</Badge>}
                      </div>
                      <h2 className="mt-2 font-display text-lg font-bold leading-snug text-ink-950 dark:text-white">
                        {selected.question_text}
                      </h2>
                      <p className="mt-1 text-[11px] text-ink-400">{formatDateTime(selected.created_at)} • {selected.max_marks} marks</p>
                    </div>
                    <div className="shrink-0 rounded-2xl bg-brand-50 px-4 py-3 text-center dark:bg-brand-500/10">
                      <p className={cn("font-display text-2xl font-extrabold", scoreTone(selected.ai_score != null ? (selected.ai_score / selected.max_marks) * 100 : null))}>
                        {selected.ai_score ?? "—"}
                      </p>
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-brand-500">AI mark</p>
                    </div>
                  </div>
                </div>

                <CardContent className="space-y-5">
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Student answer</p>
                    <div className="max-h-52 overflow-y-auto rounded-2xl bg-ink-50/70 p-4 text-xs leading-6 text-ink-600 dark:bg-white/[0.03] dark:text-ink-300">
                      <Markdown content={selected.answer_text} />
                    </div>
                  </div>

                  {selected.evaluation && (
                    <>
                      {selected.evaluation.criteria?.length > 0 && (
                        <div>
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">AI criteria breakdown</p>
                          <div className="space-y-2">
                            {selected.evaluation.criteria.map((criterion, index) => (
                              <div key={index} className="rounded-xl border border-ink-100 p-3 dark:border-white/[0.06]">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-[11px] font-semibold text-ink-700 dark:text-ink-200">{criterion.name}</p>
                                  <span className="text-[10px] font-bold text-brand-600 dark:text-brand-300">{criterion.score}/{criterion.max}</span>
                                </div>
                                <Progress value={criterion.max ? (criterion.score / criterion.max) * 100 : 0} className="mt-1.5 h-1" />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {selected.evaluation.overall_feedback && (
                        <div className="rounded-2xl bg-brand-50/60 p-4 text-xs leading-relaxed text-ink-600 dark:bg-brand-500/10 dark:text-ink-200">
                          <Markdown content={selected.evaluation.overall_feedback} />
                        </div>
                      )}
                    </>
                  )}

                  <form onSubmit={review} className="space-y-4 rounded-2xl border border-brand-100 bg-brand-50/30 p-4 dark:border-brand-500/20 dark:bg-brand-500/[0.04]">
                    <p className="text-xs font-bold text-ink-800 dark:text-white">Your final decision</p>
                    <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
                      <Field label={`Final score (0–${selected.max_marks})`}>
                        <Input type="number" min={0} max={selected.max_marks} step={0.5} value={form.final_score} onChange={(event) => setForm({ ...form, final_score: event.target.value })} />
                      </Field>
                      <Field label="Feedback to student (optional)">
                        <Textarea value={form.feedback} onChange={(event) => setForm({ ...form, feedback: event.target.value })} placeholder="Add a short note explaining your adjustment…" className="min-h-[80px]" />
                      </Field>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Switch checked={form.publish} onChange={(value) => setForm({ ...form, publish: value })} label="Publish final score to student" />
                      <Button type="submit" loading={saving}>
                        <ClipboardCheck className="h-4 w-4" /> {form.publish ? "Approve & publish" : "Save review"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </>
            ) : (
              <div className="flex h-[520px] items-center justify-center p-6">
                <EmptyCard
                  icon={FileText}
                  title="Select a submission"
                  description="Choose an evaluation from the list to inspect the AI marking and publish a final score."
                />
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
