import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  TriangleAlert,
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
  Textarea,
} from "@/components/ui";
import { AiNotice, EmptyCard, ErrorState } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { addDaysISO, cn, formatDate, humanize, todayISO } from "@/lib/utils";
import type { Health, StudyPlan, StudyTask, Subject } from "@/types";

const PRIORITIES = ["high", "medium", "low"];
const TIMES = ["morning", "afternoon", "evening", "night"];

export default function Planner() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subjectChoice, setSubjectChoice] = useState<Record<number, { selected: boolean; priority: string }>>({});
  const [form, setForm] = useState({
    title: "",
    exam_date: addDaysISO(30),
    daily_hours: "3",
    preferred_time: "evening",
    current_level: "intermediate",
    weak_topics: "",
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const plans = useQuery({
    queryKey: ["study-plans"],
    queryFn: () => api.get<StudyPlan[]>("/study-plans"),
  });

  useEffect(() => {
    if (!plans.data?.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !plans.data.some((plan) => plan.id === selectedId)) {
      setSelectedId(plans.data[0].id);
    }
  }, [plans.data, selectedId]);

  const plan = useMemo(
    () => (plans.data || []).find((item) => item.id === selectedId) || null,
    [plans.data, selectedId],
  );

  const grouped = useMemo(() => {
    const buckets = new Map<string, StudyTask[]>();
    (plan?.tasks || []).forEach((task) => {
      const list = buckets.get(task.scheduled_date) || [];
      list.push(task);
      buckets.set(task.scheduled_date, list);
    });
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, tasks]) => ({
        date,
        tasks: tasks.sort((a, b) => (a.start_time || "00:00").localeCompare(b.start_time || "00:00")),
      }));
  }, [plan]);

  const completed = plan?.tasks.filter((task) => task.completed).length || 0;
  const totalTasks = plan?.tasks.length || 0;
  const progress = totalTasks ? (completed / totalTasks) * 100 : 0;
  const selectedSubjectCount = Object.values(subjectChoice).filter((item) => item.selected).length;

  const toggleTask = useMutation({
    mutationFn: ({ task, value }: { task: StudyTask; value: boolean }) =>
      api.patch<StudyPlan>(`/study-plans/${task.plan_id}/tasks/${task.id}`, { completed: value }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["study-plans"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
    onError: (error) => toastError("Could not update task", error instanceof ApiError ? error.message : undefined),
  });

  const reschedule = useMutation({
    mutationFn: (planId: number) => api.post<StudyPlan>(`/study-plans/${planId}/reschedule`),
    onSuccess: () => {
      success("Plan rescheduled", "Overdue tasks were moved into your available study days.");
      queryClient.invalidateQueries({ queryKey: ["study-plans"] });
    },
    onError: (error) => toastError("Could not reschedule", error instanceof ApiError ? error.message : undefined),
  });

  const removePlan = useMutation({
    mutationFn: (planId: number) => api.delete(`/study-plans/${planId}`),
    onSuccess: () => {
      success("Study plan deleted");
      setDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ["study-plans"] });
    },
    onError: (error) => toastError("Could not delete plan", error instanceof ApiError ? error.message : undefined),
  });

  const toggleSubject = (subjectId: number) => {
    setSubjectChoice((previous) => ({
      ...previous,
      [subjectId]: {
        selected: !previous[subjectId]?.selected,
        priority: previous[subjectId]?.priority || "medium",
      },
    }));
  };

  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    const chosen = Object.entries(subjectChoice)
      .filter(([, value]) => value.selected)
      .map(([id, value]) => ({ subject_id: Number(id), priority: value.priority, completed_units: [] }));
    if (!chosen.length) {
      toastError("Choose subject", "Select at least one subject to build a plan.");
      return;
    }
    if (new Date(`${form.exam_date}T00:00:00`) <= new Date(`${todayISO()}T00:00:00`)) {
      toastError("Exam date must be future", "Pick an examination date later than today.");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<StudyPlan>("/ai/generate-study-plan", {
        title: form.title.trim() || null,
        exam_date: form.exam_date,
        subjects: chosen,
        daily_hours: Number(form.daily_hours),
        preferred_time: form.preferred_time,
        current_level: form.current_level,
        weak_topics: form.weak_topics
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      });
      success("Study plan ready", `${created.tasks.length} focused sessions scheduled until ${formatDate(form.exam_date)}.`);
      queryClient.invalidateQueries({ queryKey: ["study-plans"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      setCreateOpen(false);
      setSelectedId(created.id);
      setSubjectChoice({});
      setForm({ ...form, title: "", weak_topics: "" });
    } catch (error) {
      toastError("Could not build plan", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Study planner"
        title="Your study plan"
        description="A realistic day-by-day schedule generated from your syllabus, exam date, weak topics and available time."
        actions={
          <>
            {plan && (
              <Button variant="outline" onClick={() => reschedule.mutate(plan.id)} loading={reschedule.isPending}>
                <RefreshCw className="h-4 w-4" /> Reschedule overdue
              </Button>
            )}
            <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> New plan</Button>
          </>
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-4"><AiNotice configured={health.data.ai_configured} title="AI planning needs Gemini" /></div>
      )}

      {plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => plans.refetch()} />
      ) : plans.isLoading ? (
        <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
          <Skeleton className="h-72 w-full rounded-3xl" />
          <Skeleton className="h-96 w-full rounded-3xl" />
        </div>
      ) : plans.data?.length ? (
        <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
          <div className="space-y-3">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Plans</CardTitle>
                  <CardDescription>Switch between examination plans.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {(plans.data || []).map((item) => {
                  const done = item.tasks.filter((task) => task.completed).length;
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
                      <p className="line-clamp-1 text-xs font-bold text-ink-800 dark:text-white">{item.title}</p>
                      <p className="mt-1 text-[10px] text-ink-400">
                        {item.exam_date ? `Exam ${formatDate(item.exam_date)} • ` : ""}{done}/{item.tasks.length} done
                      </p>
                      <Progress value={item.tasks.length ? (done / item.tasks.length) * 100 : 0} className="mt-2 h-1" />
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {plan && (
              <Card>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Plan progress</p>
                    <span className="text-xs font-bold text-brand-600 dark:text-brand-300">{Math.round(progress)}%</span>
                  </div>
                  <Progress value={progress} />
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-xl bg-emerald-50 p-2.5 dark:bg-emerald-500/10">
                      <p className="font-display text-lg font-extrabold text-emerald-600 dark:text-emerald-300">{completed}</p>
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Done</p>
                    </div>
                    <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[0.04]">
                      <p className="font-display text-lg font-extrabold text-ink-900 dark:text-white">{totalTasks - completed}</p>
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Remaining</p>
                    </div>
                  </div>
                  {plan.exam_date && (
                    <p className="flex items-center gap-1.5 text-[10px] text-ink-400">
                      <CalendarDays className="h-3 w-3" /> Exam on {formatDate(plan.exam_date)}
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete this plan
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          <Card>
            {plan ? (
              <>
                <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="brand">{humanize(plan.status)}</Badge>
                        <Badge tone="neutral">{plan.daily_hours}h / day</Badge>
                      </div>
                      <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">{plan.title}</h2>
                      <p className="mt-1 text-[11px] text-ink-400">
                        {totalTasks} sessions • {completed} completed • {plan.exam_date ? `${Math.max(0, Math.ceil((new Date(`${plan.exam_date}T00:00:00`).getTime() - Date.now()) / 86400000))} days to exam` : "no exam date"}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-brand-50 px-4 py-2.5 text-center dark:bg-brand-500/10">
                      <p className="font-display text-xl font-extrabold text-brand-700 dark:text-brand-200">{Math.round(progress)}%</p>
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-brand-500">complete</p>
                    </div>
                  </div>
                  {(plan.preferences?.summary as string) && (
                    <p className="mt-3 rounded-xl bg-ink-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-500 dark:bg-white/[0.04] dark:text-ink-300">
                      {String(plan.preferences.summary)}
                    </p>
                  )}
                </div>

                <CardContent className="max-h-[calc(100vh-320px)] space-y-5 overflow-y-auto">
                  {grouped.length ? grouped.map((group) => (
                    <div key={group.date}>
                      <div className="mb-2 flex items-center gap-2">
                        <span className={cn(
                          "flex h-6 w-6 items-center justify-center rounded-lg text-[10px] font-bold",
                          group.date === todayISO()
                            ? "bg-brand-600 text-white"
                            : "bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-300",
                        )}>
                          {new Date(`${group.date}T00:00:00`).getDate()}
                        </span>
                        <p className="text-xs font-bold text-ink-700 dark:text-ink-200">
                          {formatDate(group.date, { weekday: "long", day: "numeric", month: "short" })}
                          {group.date === todayISO() && <span className="ml-2 text-[10px] font-semibold text-brand-500">Today</span>}
                        </p>
                      </div>
                      <div className="space-y-2">
                        {group.tasks.map((task) => (
                          <div
                            key={task.id}
                            className={cn(
                              "flex items-start gap-3 rounded-2xl border p-3.5 transition",
                              task.completed
                                ? "border-emerald-100 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]"
                                : "border-ink-100 hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30",
                            )}
                          >
                            <button
                              onClick={() => toggleTask.mutate({ task, value: !task.completed })}
                              className={cn(
                                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition",
                                task.completed
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : "border-ink-300 hover:border-brand-400 dark:border-white/20",
                              )}
                              aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
                            >
                              {task.completed && <Check className="h-3 w-3" />}
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className={cn("text-xs font-semibold", task.completed ? "text-ink-400 line-through dark:text-ink-500" : "text-ink-800 dark:text-white")}>
                                {task.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-ink-400">
                                <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {task.start_time || "Flexible"} • {task.duration_minutes} min</span>
                                <span>•</span>
                                <span>{humanize(task.task_type)}</span>
                              </div>
                            </div>
                            <Badge tone={task.priority === "high" ? "rose" : task.priority === "medium" ? "amber" : "neutral"}>
                              {task.priority}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )) : (
                    <div className="py-12 text-center">
                      <CalendarClock className="mx-auto h-8 w-8 text-brand-300" />
                      <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No tasks in this plan</p>
                    </div>
                  )}
                </CardContent>
              </>
            ) : (
              <div className="flex h-[560px] items-center justify-center p-6">
                <EmptyCard
                  icon={CalendarClock}
                  title="No study plan yet"
                  description="Tell EduMind when your exam is and how much time you have. It will build a realistic day-by-day plan."
                  action={<Button onClick={() => setCreateOpen(true)}><Sparkles className="h-4 w-4" /> Generate study plan</Button>}
                />
              </div>
            )}
          </Card>
        </div>
      ) : (
        <EmptyCard
          icon={CalendarClock}
          title="Build your first study plan"
          description="Pick your subjects, exam date and available hours. The planner schedules revision, practice and breaks around them."
          action={<Button onClick={() => setCreateOpen(true)}><Sparkles className="h-4 w-4" /> Generate study plan</Button>}
        />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate a study plan"
        description="Gemini plans around your syllabus coverage, priorities and time before the exam."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={generate} loading={saving}><Sparkles className="h-4 w-4" /> Generate plan</Button>
          </>
        }
      >
        <form onSubmit={generate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Plan title (optional)" hint="Leave blank to let the model name it.">
              <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="End-semester revision plan" />
            </Field>
            <Field label="Exam date">
              <Input type="date" min={addDaysISO(1)} value={form.exam_date} onChange={(event) => setForm({ ...form, exam_date: event.target.value })} />
            </Field>
          </div>

          <Field label="Subjects" hint="Select at least one. Priority guides how often it appears in the plan.">
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-ink-200 p-2.5 dark:border-white/10">
              {(subjects.data || []).length ? (subjects.data || []).map((subject) => {
                const choice = subjectChoice[subject.id];
                return (
                  <div key={subject.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-ink-50 dark:hover:bg-white/5">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={Boolean(choice?.selected)}
                        onChange={() => toggleSubject(subject.id)}
                        className="h-3.5 w-3.5 rounded accent-brand-600"
                      />
                      <span className="truncate text-xs text-ink-600 dark:text-ink-300">{subject.code} — {subject.name}</span>
                    </label>
                    {choice?.selected && (
                      <Select
                        value={choice.priority}
                        onChange={(event) =>
                          setSubjectChoice((previous) => ({
                            ...previous,
                            [subject.id]: { selected: true, priority: event.target.value },
                          }))
                        }
                        className="h-8 w-28 text-[11px]"
                      >
                        {PRIORITIES.map((priority) => <option key={priority} value={priority}>{humanize(priority)}</option>)}
                      </Select>
                    )}
                  </div>
                );
              }) : (
                <p className="py-4 text-center text-xs text-ink-400">Join a subject first to generate a plan.</p>
              )}
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Daily study hours">
              <Input type="number" min={0.5} max={16} step={0.5} value={form.daily_hours} onChange={(event) => setForm({ ...form, daily_hours: event.target.value })} />
            </Field>
            <Field label="Preferred time">
              <Select value={form.preferred_time} onChange={(event) => setForm({ ...form, preferred_time: event.target.value })}>
                {TIMES.map((time) => <option key={time} value={time}>{humanize(time)}</option>)}
              </Select>
            </Field>
            <Field label="Current level">
              <Select value={form.current_level} onChange={(event) => setForm({ ...form, current_level: event.target.value })}>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </Select>
            </Field>
          </div>

          <Field label="Weak topics (optional)" hint="Comma-separated. These get extra revision slots.">
            <Textarea
              value={form.weak_topics}
              onChange={(event) => setForm({ ...form, weak_topics: event.target.value })}
              placeholder="Graph traversal, Normalisation, Deadlocks"
              className="min-h-[70px]"
            />
          </Field>

          <p className="flex items-center gap-1.5 text-[11px] text-ink-400">
            <Target className="h-3.5 w-3.5" /> {selectedSubjectCount} subject{selectedSubjectCount === 1 ? "" : "s"} selected
            {selectedSubjectCount === 0 && <span className="text-amber-600 dark:text-amber-300">— choose at least one</span>}
          </p>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => plan && removePlan.mutate(plan.id)}
        title="Delete this study plan?"
        description="The plan and all of its scheduled tasks will be permanently removed. Your completed study history is not affected."
        loading={removePlan.isPending}
        confirmLabel="Delete plan"
      />
    </div>
  );
}
