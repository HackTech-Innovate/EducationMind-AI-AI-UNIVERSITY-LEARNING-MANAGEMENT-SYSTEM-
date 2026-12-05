import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Megaphone,
  Sparkles,
  TrendingUp,
  TriangleAlert,
  Users,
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
import { ErrorState, ScorePill, StatCard } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDate, greeting, scoreTone } from "@/lib/utils";
import type { Subject, TeacherAnalytics } from "@/types";

export default function TeacherDashboard() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({ subject_id: "", title: "", message: "" });

  const dashboard = useQuery({
    queryKey: ["teacher-dashboard"],
    queryFn: () => api.get<TeacherAnalytics>("/teacher/dashboard"),
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const subjectName = useMemo(() => {
    const map = new Map<number, string>();
    (subjects.data || []).forEach((subject) => map.set(subject.id, subject.code));
    return map;
  }, [subjects.data]);

  const announce = useMutation({
    mutationFn: () => api.post("/teacher/announcements", {
      subject_id: Number(form.subject_id),
      title: form.title.trim(),
      message: form.message.trim(),
    }),
    onSuccess: () => {
      success("Announcement sent", "Every enrolled student has been notified.");
      setAnnounceOpen(false);
      setForm({ subject_id: "", title: "", message: "" });
    },
    onError: (error) => toastError("Could not send announcement", error instanceof ApiError ? error.message : undefined),
  });

  const onAnnounce = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.subject_id || !form.title.trim() || !form.message.trim()) {
      toastError("Complete the form", "Choose a subject and add a title and message.");
      return;
    }
    announce.mutate();
  };

  const data = dashboard.data;
  const summary = data?.summary;

  if (dashboard.isError) {
    return (
      <>
        <PageHeader title="Teaching overview" description="Your classes at a glance." />
        <ErrorState error={dashboard.error} onRetry={() => dashboard.refetch()} />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={formatDate(new Date().toISOString(), { weekday: "long", day: "numeric", month: "long" })}
        title={`${greeting()}, ${(user?.full_name || "Professor").split(" ")[0]}`}
        description="Monitor class performance, close learning gaps and keep students on track."
        actions={
          <>
            <Button variant="outline" onClick={() => setAnnounceOpen(true)}><Megaphone className="h-4 w-4" /> Announce</Button>
            <Link to="/teacher/assignments"><Button><ClipboardList className="h-4 w-4" /> New assignment</Button></Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Students" value={summary?.students ?? "—"} icon={Users} tone="brand" hint={`Across ${summary?.subjects ?? 0} classes`} loading={dashboard.isLoading} />
        <StatCard label="Class average" value={summary?.average_performance != null ? `${Math.round(summary.average_performance)}%` : "—"} icon={TrendingUp} tone="green" hint={`${summary?.assessments ?? 0} assessments`} loading={dashboard.isLoading} />
        <StatCard label="Pending reviews" value={data?.pending_reviews ?? 0} icon={ClipboardCheck} tone="amber" hint="Descriptive answers awaiting approval" loading={dashboard.isLoading} />
        <StatCard label="Topic gaps" value={summary?.weak_topics ?? 0} icon={TriangleAlert} tone="rose" hint="Average mastery below 55%" loading={dashboard.isLoading} />
      </div>

      {data?.pending_reviews ? (
        <Card className="mt-4 border-amber-200 bg-amber-50/60 dark:border-amber-500/20 dark:bg-amber-500/[0.06]">
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600 shadow-sm dark:bg-white/10 dark:text-amber-300">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink-900 dark:text-white">
                  {data.pending_reviews} evaluation{data.pending_reviews === 1 ? "" : "s"} need your review
                </p>
                <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-300">
                  AI marks stay advisory until a teacher approves the final score.
                </p>
              </div>
            </div>
            <Link to="/teacher/reviews">
              <Button size="sm">Open review desk <ArrowRight className="h-3.5 w-3.5" /></Button>
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Classes</CardTitle>
              <CardDescription>Enrollment and average performance per subject.</CardDescription>
            </div>
            <Link to="/subjects" className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">All classes</Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {dashboard.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)
            ) : data?.subjects.length ? (
              data.subjects.map((subject) => (
                <Link
                  key={subject.subject_id}
                  to={`/subjects/${subject.subject_id}`}
                  className="block rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 hover:shadow-sm dark:border-white/[0.06] dark:hover:border-brand-500/30"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-semibold text-ink-800 dark:text-white">{subject.name}</p>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-[10px] font-semibold text-ink-400">{subject.code}</span>
                          <ScorePill score={subject.average} />
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <Progress value={subject.average || 0} className="h-1.5 flex-1" />
                        <span className="w-20 text-right text-[10px] text-ink-400">{subject.students} students</span>
                      </div>
                    </div>
                  </div>
                </Link>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed border-ink-200 p-8 text-center dark:border-white/10">
                <BookOpen className="mx-auto h-7 w-7 text-brand-300" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No classes assigned yet</p>
                <p className="mt-1 text-[11px] text-ink-400">An administrator can assign subjects to your account.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Students needing support</CardTitle>
              <CardDescription>Lowest averages first.</CardDescription>
            </div>
            <Link to="/teacher/students" className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">All</Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashboard.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)
            ) : data?.support_students.length ? (
              data.support_students.slice(0, 6).map((student) => (
                <div key={student.student_id} className="flex items-center justify-between gap-2 rounded-xl border border-ink-100 p-2.5 dark:border-white/[0.06]">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink-700 dark:text-ink-200">{student.name}</p>
                    <p className="text-[10px] text-ink-400">{student.assessments} assessments</p>
                  </div>
                  <span className={cn("text-xs font-bold", scoreTone(student.average))}>{Math.round(student.average)}%</span>
                </div>
              ))
            ) : (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                <p className="mt-2 text-[11px] text-ink-400">No students below the support threshold.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Topics to reteach</CardTitle>
              <CardDescription>Lowest average mastery across your classes.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashboard.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)
            ) : data?.weak_topics.length ? (
              data.weak_topics.slice(0, 6).map((topic, index) => (
                <div key={`${topic.subject_id}-${index}`} className="rounded-xl border border-ink-100 p-3 dark:border-white/[0.06]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-ink-700 dark:text-ink-200">{topic.topic}</p>
                    <Badge tone="brand">{subjectName.get(topic.subject_id) || "Subject"}</Badge>
                    <span className={cn("text-xs font-bold", scoreTone(topic.average_mastery))}>{Math.round(topic.average_mastery)}%</span>
                  </div>
                  <Progress value={topic.average_mastery} className="mt-2 h-1.5" />
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-[11px] text-ink-400">Topic mastery will appear after student assessments.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest graded assessments in your classes.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {dashboard.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)
            ) : data?.recent_activity.length ? (
              data.recent_activity.map((activity, index) => (
                <div key={index} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink-50 dark:hover:bg-white/[0.04]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                    <Activity className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-700 dark:text-ink-200">{activity.title}</p>
                    <p className="text-[10px] text-ink-400">{activity.source} • {formatDate(activity.date)}</p>
                  </div>
                  <span className={cn("text-xs font-bold", scoreTone(activity.score))}>{Math.round(activity.score)}%</span>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-[11px] text-ink-400">No assessment activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={announceOpen}
        onClose={() => setAnnounceOpen(false)}
        title="Send an announcement"
        description="Every active student enrolled in the selected subject receives a notification."
        footer={
          <>
            <Button variant="outline" onClick={() => setAnnounceOpen(false)} disabled={announce.isPending}>Cancel</Button>
            <Button onClick={onAnnounce} loading={announce.isPending}><Megaphone className="h-4 w-4" /> Send announcement</Button>
          </>
        }
      >
        <form onSubmit={onAnnounce} className="space-y-4">
          <Field label="Subject">
            <Select value={form.subject_id} onChange={(event) => setForm({ ...form, subject_id: event.target.value })}>
              <option value="">Choose a subject</option>
              {(subjects.data || []).map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Title">
            <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Assignment reminder" />
          </Field>
          <Field label="Message">
            <Textarea value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} placeholder="Submit your Unit 3 worksheet by Friday…" />
          </Field>
          <p className="flex items-center gap-1.5 text-[11px] text-ink-400"><Sparkles className="h-3.5 w-3.5" /> Students see this in their notification inbox.</p>
        </form>
      </Dialog>
    </div>
  );
}
