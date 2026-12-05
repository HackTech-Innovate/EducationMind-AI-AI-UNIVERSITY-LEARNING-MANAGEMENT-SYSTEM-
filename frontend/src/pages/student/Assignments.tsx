import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  Send,
  Sparkles,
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
  Dialog,
  Field,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { EmptyCard, ErrorState, StatCard } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDateTime, scoreTone } from "@/lib/utils";
import type { Assignment, Subject } from "@/types";

function isPast(value: string) {
  return new Date(value).getTime() < Date.now();
}

export default function Assignments() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [subjectFilter, setSubjectFilter] = useState("");
  const [tab, setTab] = useState<"open" | "submitted" | "all">("open");
  const [active, setActive] = useState<Assignment | null>(null);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const assignments = useQuery({
    queryKey: ["assignments"],
    queryFn: () => api.get<Assignment[]>("/assignments"),
  });

  const submit = useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      api.post<Assignment>(`/assignments/${id}/submit`, { content }),
    onSuccess: () => {
      success("Assignment submitted", "Your teacher can now review and grade it.");
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      setActive(null);
      setAnswer("");
    },
    onError: (error) => {
      toastError("Submission failed", error instanceof ApiError ? error.message : "Please try again.");
    },
  });

  const list = useMemo(() => {
    const term = subjectFilter ? Number(subjectFilter) : null;
    let items = (assignments.data || []).filter((item) => !term || item.subject_id === term);
    if (tab === "open") items = items.filter((item) => !item.student_submission && !isPast(item.due_date));
    if (tab === "submitted") items = items.filter((item) => Boolean(item.student_submission));
    return items;
  }, [assignments.data, subjectFilter, tab]);

  const all = assignments.data || [];
  const submitted = all.filter((item) => item.student_submission).length;
  const graded = all.filter((item) => item.student_submission?.marks != null).length;
  const pending = all.filter((item) => !item.student_submission && !isPast(item.due_date)).length;

  const openSubmission = (assignment: Assignment) => {
    setActive(assignment);
    setAnswer(assignment.student_submission?.content || "");
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!active) return;
    if (!answer.trim()) {
      toastError("Write your submission", "Your answer cannot be empty.");
      return;
    }
    submit.mutate({ id: active.id, content: answer.trim() });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Coursework"
        title="Assignments"
        description="Submit your work before the deadline and track marks and teacher feedback in one place."
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Open" value={pending} icon={ClipboardList} tone="amber" hint="Awaiting your submission" loading={assignments.isLoading} />
        <StatCard label="Submitted" value={submitted} icon={Send} tone="brand" hint="Total submissions" loading={assignments.isLoading} />
        <StatCard label="Graded" value={graded} icon={FileCheck2} tone="green" hint="Marks published" loading={assignments.isLoading} />
        <StatCard label="All assignments" value={all.length} icon={CalendarClock} tone="sky" hint="Across your subjects" loading={assignments.isLoading} />
      </div>

      <div className="mt-4 mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 overflow-x-auto rounded-2xl bg-ink-100/70 p-1 dark:bg-white/[0.04]">
          {([
            { value: "open", label: "To do" },
            { value: "submitted", label: "Submitted" },
            { value: "all", label: "All" },
          ] as const).map((item) => (
            <button
              key={item.value}
              onClick={() => setTab(item.value)}
              className={cn(
                "shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition",
                tab === item.value
                  ? "bg-white text-brand-700 shadow-sm dark:bg-white/10 dark:text-white"
                  : "text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-white",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="sm:w-64">
          <option value="">All subjects</option>
          {(subjects.data || []).map((subject) => (
            <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
          ))}
        </Select>
      </div>

      {assignments.isError ? (
        <ErrorState error={assignments.error} onRetry={() => assignments.refetch()} />
      ) : assignments.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-48 w-full rounded-3xl" />)}
        </div>
      ) : list.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((assignment) => {
            const submission = assignment.student_submission;
            const overdue = !submission && isPast(assignment.due_date);
            const score = submission?.marks != null ? (submission.marks / assignment.max_marks) * 100 : null;
            return (
              <Card key={assignment.id} className="flex flex-col">
                <CardHeader>
                  <div className="min-w-0">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand">{assignment.subject_name || "Subject"}</Badge>
                      {submission?.marks != null ? (
                        <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Graded</Badge>
                      ) : submission ? (
                        <Badge tone="sky"><Send className="h-3 w-3" /> Submitted</Badge>
                      ) : overdue ? (
                        <Badge tone="rose"><TriangleAlert className="h-3 w-3" /> Overdue</Badge>
                      ) : (
                        <Badge tone="amber"><Clock className="h-3 w-3" /> Due</Badge>
                      )}
                    </div>
                    <CardTitle className="line-clamp-1">{assignment.title}</CardTitle>
                    <CardDescription className="line-clamp-2">{assignment.description || "No additional instructions."}</CardDescription>
                  </div>
                  {score != null && (
                    <div className="shrink-0 text-right">
                      <p className={cn("font-display text-xl font-extrabold", scoreTone(score))}>{Math.round(score)}%</p>
                      <p className="text-[10px] text-ink-400">{submission?.marks}/{assignment.max_marks}</p>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-3">
                  <div className="flex items-center gap-2 text-[11px] text-ink-400">
                    <CalendarClock className="h-3.5 w-3.5" /> Due {formatDateTime(assignment.due_date)}
                    <span className="text-ink-300">•</span>
                    {assignment.max_marks} marks
                  </div>
                  {submission?.feedback && (
                    <p className="rounded-xl bg-brand-50/60 px-3 py-2 text-[11px] leading-relaxed text-ink-600 dark:bg-brand-500/10 dark:text-ink-200">
                      <span className="font-semibold">Feedback:</span> {submission.feedback}
                    </p>
                  )}
                  <Button
                    variant={submission ? "outline" : "default"}
                    onClick={() => openSubmission(assignment)}
                    disabled={overdue}
                    className="w-full"
                  >
                    {submission ? "View submission" : overdue ? "Deadline passed" : "Submit assignment"}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyCard
          icon={ClipboardList}
          title={tab === "submitted" ? "No submissions yet" : "You're all caught up"}
          description={
            tab === "submitted"
              ? "Submitted assignments and their marks will appear here."
              : "New assignments from your teachers will appear here with their deadlines."
          }
          action={<Button variant="outline" onClick={() => setTab("all")}>Browse all assignments</Button>}
        />
      )}

      <Dialog
        open={Boolean(active)}
        onClose={() => { setActive(null); setAnswer(""); }}
        title={active?.title || "Assignment"}
        description={active ? `${active.subject_name || "Subject"} • ${active.max_marks} marks • due ${formatDateTime(active.due_date)}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => { setActive(null); setAnswer(""); }} disabled={submit.isPending}>Close</Button>
            {active && !isPast(active.due_date) && (
              <Button onClick={onSubmit} loading={submit.isPending}>
                <Send className="h-4 w-4" /> {active.student_submission ? "Resubmit" : "Submit"}
              </Button>
            )}
          </>
        }
      >
        {active && (
          <div className="space-y-4">
            {active.description && (
              <div className="rounded-2xl bg-ink-50/70 p-4 text-xs leading-relaxed text-ink-600 dark:bg-white/[0.03] dark:text-ink-300">
                <Markdown content={active.description} />
              </div>
            )}

            {active.student_submission && (
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Submitted {formatDateTime(active.student_submission.submitted_at)}
                </p>
                {active.student_submission.marks != null && (
                  <p className="mt-1 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                    Score: {active.student_submission.marks}/{active.max_marks}
                  </p>
                )}
                {active.student_submission.feedback && (
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-600 dark:text-ink-300">{active.student_submission.feedback}</p>
                )}
              </div>
            )}

            {isPast(active.due_date) ? (
              <div className="rounded-2xl border border-ink-100 p-4 text-xs text-ink-500 dark:border-white/10 dark:text-ink-300">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-400">Your submission</p>
                <div className="max-h-64 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                  {active.student_submission?.content || "No submission was made before the deadline."}
                </div>
              </div>
            ) : (
              <form onSubmit={onSubmit}>
                <Field label="Your answer" hint="Plain text is fine. Your teacher will see exactly what you write here.">
                  <Textarea
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder="Write your submission…"
                    className="min-h-[220px]"
                  />
                </Field>
              </form>
            )}

            {active.student_submission ? (
              <p className="flex items-center gap-1.5 text-[10px] text-ink-400">
                <Sparkles className="h-3 w-3" /> You can resubmit before the deadline; the latest version replaces the previous one.
              </p>
            ) : null}
          </div>
        )}
      </Dialog>
    </div>
  );
}
