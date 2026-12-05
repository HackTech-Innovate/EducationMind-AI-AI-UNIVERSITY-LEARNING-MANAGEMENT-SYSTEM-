import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Lightbulb,
  Sparkles,
  Target,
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
  PageHeader,
  Progress,
  Skeleton,
} from "@/components/ui";
import { AiNotice, ErrorState, ScorePill, StatCard } from "@/components/common";
import { ChartEmpty, MasteryDonut, PerformanceAreaChart } from "@/components/charts";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDate, humanize, scoreTone } from "@/lib/utils";
import type {
  Health,
  PerformanceAnalytics,
  StudyAdvice,
  TeacherAnalytics,
  WeakTopic,
} from "@/types";

const statusTone = {
  weak: "rose",
  developing: "amber",
  strong: "green",
  needs_more_evidence: "neutral",
} as const;

function TopicRow({ topic }: { topic: WeakTopic }) {
  return (
    <div className="rounded-2xl border border-ink-100 p-3.5 dark:border-white/[0.06]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{topic.topic}</p>
          <p className="mt-0.5 text-[10px] text-ink-400">
            {topic.subject_code || topic.subject_name} • {topic.evidence_count} evidence point{topic.evidence_count === 1 ? "" : "s"}
          </p>
        </div>
        <Badge tone={statusTone[topic.status] || "neutral"}>{humanize(topic.status)}</Badge>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <Progress value={topic.mastery} className="h-1.5 flex-1" />
        <span className={cn("w-11 text-right text-xs font-bold", scoreTone(topic.mastery))}>
          {Math.round(topic.mastery)}%
        </span>
      </div>
      {topic.status === "weak" && (
        <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
          Recommended: {topic.recommended_practice?.[0] || "revisit the notes and attempt more practice questions."}
        </p>
      )}
    </div>
  );
}

function StudentAnalytics({ data, health }: { data: PerformanceAnalytics; health?: Health }) {
  const { error: toastError } = useToast();
  const [advice, setAdvice] = useState<StudyAdvice | null>(null);
  const [open, setOpen] = useState(false);

  const adviceMutation = useMutation({
    mutationFn: () => api.post<StudyAdvice>("/analytics/advice"),
    onSuccess: (result) => {
      setAdvice(result);
      setOpen(true);
    },
    onError: (error) => toastError("Advice unavailable", error instanceof ApiError ? error.message : undefined),
  });

  const weak = data.topics.filter((topic) => topic.status === "weak" || topic.status === "developing");
  const mastered = data.topics.filter((topic) => topic.status === "strong");
  const masteryValues = data.topics.filter((topic) => topic.evidence_count >= 2).map((topic) => topic.mastery);
  const mastery = masteryValues.length ? masteryValues.reduce((sum, value) => sum + value, 0) / masteryValues.length : 0;

  return (
    <>
      {health && !health.ai_configured && (
        <div className="mb-4"><AiNotice configured={health.ai_configured} title="AI study advice needs Gemini" /></div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Average score" value={data.summary.average != null ? `${Math.round(data.summary.average)}%` : "—"} icon={TrendingUp} tone="brand" hint={`${data.summary.assessments} assessments`} />
        <StatCard label="Best result" value={data.summary.best != null ? `${Math.round(data.summary.best)}%` : "—"} icon={Target} tone="green" hint="Highest single assessment" />
        <StatCard label="Mastery" value={`${Math.round(mastery)}%`} icon={Brain} tone="sky" hint={`${mastered.length} strong topics`} />
        <StatCard label="Needs evidence" value={data.summary.needs_evidence} icon={TriangleAlert} tone="amber" hint="Topics with < 2 data points" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Performance over time</CardTitle>
              <CardDescription>Every quiz, viva, graded assignment and approved answer.</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => adviceMutation.mutate()} loading={adviceMutation.isPending}>
              <Sparkles className="h-3.5 w-3.5" /> AI advice
            </Button>
          </CardHeader>
          <CardContent>
            {data.series.length ? (
              <PerformanceAreaChart data={data.series.map((item) => ({ label: item.label.slice(0, 16), score: Math.round(item.score) }))} height={280} />
            ) : (
              <ChartEmpty>
                <Target className="h-8 w-8 text-brand-300" />
                <p className="font-semibold text-ink-500 dark:text-ink-300">No assessment evidence yet</p>
                <p className="max-w-xs">Take a practice quiz, start a viva, or submit an assignment to build your performance profile.</p>
                <Link to="/exams" className="mt-1 text-brand-600 hover:underline dark:text-brand-300">Go to exams →</Link>
              </ChartEmpty>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Mastery snapshot</CardTitle>
              <CardDescription>Across topics with enough evidence.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <MasteryDonut value={mastery} height={170} />
            <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-rose-50 p-2 dark:bg-rose-500/10">
                <p className="font-display text-base font-extrabold text-rose-600 dark:text-rose-300">{data.topics.filter((t) => t.status === "weak").length}</p>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Weak</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-2 dark:bg-amber-500/10">
                <p className="font-display text-base font-extrabold text-amber-600 dark:text-amber-300">{data.topics.filter((t) => t.status === "developing").length}</p>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Growing</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-500/10">
                <p className="font-display text-base font-extrabold text-emerald-600 dark:text-emerald-300">{mastered.length}</p>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Strong</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Subject performance</CardTitle>
              <CardDescription>Assessment average and syllabus mastery per subject.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.subjects.length ? data.subjects.map((subject) => (
              <Link
                key={subject.subject_id}
                to={`/subjects/${subject.subject_id}`}
                className="block rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-800 dark:text-white">{subject.name}</p>
                    <p className="text-[10px] text-ink-400">{subject.code} • {subject.assessments} assessments • {subject.evidence === "none" ? "no evidence" : "evidence based"}</p>
                  </div>
                  <ScorePill score={subject.performance} />
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <Progress value={subject.progress} className="h-1.5 flex-1" />
                  <span className="w-16 text-right text-[10px] text-ink-400">{Math.round(subject.progress)}% progress</span>
                </div>
              </Link>
            )) : (
              <p className="py-8 text-center text-xs text-ink-400">Join a subject to see progress analytics.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Weak topics</CardTitle>
              <CardDescription>Lowest mastery first, computed from your answers.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="max-h-[480px] space-y-2 overflow-y-auto">
            {data.topics.length ? data.topics.slice(0, 12).map((topic) => <TopicRow key={topic.id} topic={topic} />) : (
              <div className="py-10 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No topic data yet</p>
                <p className="mt-1 text-[11px] text-ink-400">Mastery is tracked from quizzes, vivas and evaluated answers.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {weak.length > 0 && (
        <Card className="mt-4 border-brand-100 bg-brand-50/40 dark:border-brand-500/20 dark:bg-brand-500/[0.05]">
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm dark:bg-white/10 dark:text-brand-300">
                <Lightbulb className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-ink-900 dark:text-white">Target your weakest topic next</p>
                <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-300">
                  {weak[0].topic} is at {Math.round(weak[0].mastery)}% mastery. Generate a quiz or revise the related notes.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link to={`/notes?subject=${weak[0].subject_id}`}><Button size="sm" variant="outline"><BookOpen className="h-3.5 w-3.5" /> Notes</Button></Link>
              <Link to={`/exams?subject=${weak[0].subject_id}`}><Button size="sm"><Sparkles className="h-3.5 w-3.5" /> Practice</Button></Link>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Your AI study advice"
        description="Grounded in your recorded performance and study activity."
        size="lg"
        footer={<Button variant="outline" onClick={() => setOpen(false)}>Close</Button>}
      >
        {advice ? (
          <div className="space-y-4">
            {advice.headline && (
              <div className="rounded-2xl bg-brand-50 p-4 text-sm font-medium leading-relaxed text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
                {advice.headline}
              </div>
            )}
            <div className="space-y-2">
              {(advice.recommendations || []).map((rec, index) => (
                <div key={index} className="rounded-2xl border border-ink-100 p-4 dark:border-white/10">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-ink-900 dark:text-white">{rec.title}</p>
                    <Badge tone={rec.priority === "high" ? "rose" : rec.priority === "medium" ? "amber" : "brand"}>{rec.priority}</Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-500 dark:text-ink-300">{rec.detail}</p>
                  <p className="mt-2 text-[11px] font-semibold text-brand-600 dark:text-brand-300">{rec.action}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-xs text-ink-400">No advice returned.</p>
        )}
      </Dialog>
    </>
  );
}

function StaffAnalytics({ data }: { data: TeacherAnalytics }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Students" value={data.summary.students} icon={Users} tone="brand" hint={`${data.summary.subjects} subject${data.summary.subjects === 1 ? "" : "s"}`} />
        <StatCard label="Class average" value={data.summary.average_performance != null ? `${Math.round(data.summary.average_performance)}%` : "—"} icon={TrendingUp} tone="green" hint={`${data.summary.assessments} assessments`} />
        <StatCard label="Assignment completion" value={data.summary.assignment_completion != null ? `${Math.round(data.summary.assignment_completion)}%` : "—"} icon={ClipboardCheck} tone="sky" hint="Submissions across all work" />
        <StatCard label="Weak topics" value={data.summary.weak_topics} icon={TriangleAlert} tone="rose" hint="Average mastery below 55%" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Subject averages</CardTitle>
              <CardDescription>Performance aggregated from student assessment evidence.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.subjects.length ? data.subjects.map((subject) => (
              <div key={subject.subject_id} className="rounded-2xl border border-ink-100 p-3.5 dark:border-white/[0.06]">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-800 dark:text-white">{subject.name}</p>
                    <p className="text-[10px] text-ink-400">{subject.code} • {subject.students} enrolled</p>
                  </div>
                  <ScorePill score={subject.average} />
                </div>
                <Progress value={subject.average || 0} className="mt-2 h-1.5" />
              </div>
            )) : (
              <p className="py-8 text-center text-xs text-ink-400">You are not teaching any subjects yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Topics to reteach</CardTitle>
              <CardDescription>Lowest average mastery across your classes.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="max-h-[430px] space-y-2 overflow-y-auto">
            {data.weak_topics.length ? data.weak_topics.map((topic, index) => (
              <div key={`${topic.subject_id}-${index}`} className="rounded-2xl border border-ink-100 p-3 dark:border-white/[0.06]">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{topic.topic}</p>
                  <span className={cn("text-xs font-bold", scoreTone(topic.average_mastery))}>{Math.round(topic.average_mastery)}%</span>
                </div>
                <Progress value={topic.average_mastery} className="mt-2 h-1.5" />
              </div>
            )) : (
              <p className="py-8 text-center text-xs text-ink-400">No topic mastery data yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Students needing support</CardTitle>
              <CardDescription>Average below 55% with at least two assessments.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.support_students.length ? data.support_students.map((student) => (
              <div key={student.student_id} className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 p-3 dark:border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-500 dark:bg-rose-500/10">
                    <GraduationCap className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-ink-800 dark:text-white">{student.name}</p>
                    <p className="text-[10px] text-ink-400">{student.assessments} assessments</p>
                  </div>
                </div>
                <span className={cn("text-sm font-bold", scoreTone(student.average))}>{Math.round(student.average)}%</span>
              </div>
            )) : (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
                <p className="mt-2 text-xs text-ink-400">No students currently need intensive support.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent class activity</CardTitle>
              <CardDescription>Latest graded work across your classes.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {data.recent_activity.length ? data.recent_activity.map((activity, index) => (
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
            )) : (
              <p className="py-8 text-center text-xs text-ink-400">Student assessment activity will appear here.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default function Analytics() {
  const { user } = useAuth();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const query = useQuery({
    queryKey: ["analytics", user?.role],
    queryFn: () => api.get<PerformanceAnalytics | TeacherAnalytics>("/analytics/performance"),
    enabled: Boolean(user),
  });

  const isStudent = user?.role === "student";
  const data = query.data as PerformanceAnalytics | TeacherAnalytics | undefined;
  const loading = query.isLoading;

  return (
    <div>
      <PageHeader
        eyebrow={isStudent ? "Learning analytics" : "Class analytics"}
        title={isStudent ? "Performance" : "Teaching analytics"}
        description={
          isStudent
            ? "Evidence-based performance, mastery and weak topics from your real assessment history."
            : "Class-level performance, topic gaps and students who need support."
        }
        actions={
          isStudent ? (
            <Link to="/planner"><Button variant="outline"><BarChart3 className="h-4 w-4" /> Study planner</Button></Link>
          ) : (
            <Link to="/teacher/reviews"><Button variant="outline"><ClipboardCheck className="h-4 w-4" /> Review desk</Button></Link>
          )
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : loading || !data ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-28 w-full rounded-3xl" />)}
          </div>
          <Skeleton className="h-80 w-full rounded-3xl" />
        </div>
      ) : isStudent ? (
        <StudentAnalytics data={data as PerformanceAnalytics} health={health.data} />
      ) : (
        <StaffAnalytics data={data as TeacherAnalytics} />
      )}
    </div>
  );
}
