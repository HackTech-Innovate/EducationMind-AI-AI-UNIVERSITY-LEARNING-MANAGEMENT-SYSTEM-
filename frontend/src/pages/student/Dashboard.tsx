import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  Library,
  NotebookPen,
  PlayCircle,
  Sparkles,
  Target,
  TrendingUp,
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
  Progress,
  Skeleton,
} from "@/components/ui";
import { PageHeader } from "@/components/ui";
import {
  AiNotice,
  EmptyCard,
  ErrorState,
  InsightRow,
  ScorePill,
  StatCard,
} from "@/components/common";
import { ActivityBarChart, ChartEmpty, MasteryDonut, PerformanceAreaChart } from "@/components/charts";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accentFor, formatDate, greeting, humanize, scoreTone } from "@/lib/utils";
import type { Dashboard, Health } from "@/types";

interface AdviceResult {
  headline?: string;
  recommendations?: { title: string; detail: string; priority: string; action: string }[];
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const { error: toastError } = useToast();
  const [adviceOpen, setAdviceOpen] = useState(false);
  const [advice, setAdvice] = useState<AdviceResult | null>(null);

  const dashboard = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: () => api.get<Dashboard>("/analytics/dashboard"),
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const adviceMutation = useMutation({
    mutationFn: () => api.post<AdviceResult>("/analytics/advice"),
    onSuccess: (data) => {
      setAdvice(data);
      setAdviceOpen(true);
    },
    onError: (error) => {
      const message = error instanceof ApiError ? error.message : "Could not generate advice.";
      toastError("AI advice unavailable", message);
    },
  });

  if (dashboard.isError) {
    return (
      <>
        <PageHeader title="Dashboard" description="Your learning overview." />
        <ErrorState error={dashboard.error} onRetry={() => dashboard.refetch()} />
      </>
    );
  }

  const data = dashboard.data;
  const stats = data?.stats;
  const firstName = (user?.full_name || data?.user.full_name || "there").split(" ")[0];
  const scoreSeries = data?.performance_series || [];
  const hasScores = scoreSeries.length > 0;
  const recommendations = data?.recommendations || [];
  const tasks = data?.study_tasks || [];
  const subjects = data?.subjects || [];

  return (
    <div>
      <PageHeader
        eyebrow={formatDate(new Date().toISOString(), { weekday: "long", day: "numeric", month: "long" })}
        title={
          <span>
            {greeting()}, {firstName}
            <span className="ml-2 inline-block align-middle text-2xl">👋</span>
          </span>
        }
        description="Here's what is happening in your learning workspace today."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => adviceMutation.mutate()}
              loading={adviceMutation.isPending}
            >
              <Sparkles className="h-4 w-4" /> Study advice
            </Button>
            <Link to="/tutor">
              <Button>
                Ask AI tutor <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </>
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-5">
          <AiNotice configured={health.data.ai_configured} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Average performance"
          value={stats?.average_performance != null ? `${Math.round(stats.average_performance)}%` : "—"}
          icon={TrendingUp}
          tone="brand"
          hint={
            stats?.assessments
              ? `${stats.assessments} graded assessments`
              : "Complete a quiz or viva to start"
          }
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Study this week"
          value={stats ? `${stats.study_hours_week}h` : "—"}
          icon={Clock}
          tone="sky"
          hint={stats ? `${stats.completed_sessions} tasks completed` : undefined}
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Current streak"
          value={stats ? `${stats.streak} day${stats.streak === 1 ? "" : "s"}` : "—"}
          icon={Flame}
          tone="amber"
          hint="Complete a planner task daily"
          loading={dashboard.isLoading}
        />
        <StatCard
          label="Weak topics"
          value={stats?.weak_topics ?? "—"}
          icon={TriangleAlert}
          tone="rose"
          hint={stats?.mastery_level ? `Mastery level ${stats.mastery_level}%` : "Needs more evidence"}
          loading={dashboard.isLoading}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Performance trend</CardTitle>
              <CardDescription>Every quiz, viva, assignment and graded answer — most recent 12.</CardDescription>
            </div>
            <Badge tone="brand">
              <TrendingUp className="h-3 w-3" /> Evidence based
            </Badge>
          </CardHeader>
          <CardContent>
            {dashboard.isLoading ? (
              <Skeleton className="h-[260px] w-full rounded-2xl" />
            ) : hasScores ? (
              <PerformanceAreaChart data={scoreSeries} />
            ) : (
              <ChartEmpty>
                <Target className="h-8 w-8 text-brand-300" />
                <p className="font-semibold text-ink-500 dark:text-ink-300">No assessment evidence yet</p>
                <p className="max-w-xs">
                  Generate a quiz or start a viva. Your performance chart fills in automatically.
                </p>
                <Link to="/exams" className="mt-1 text-brand-600 hover:underline dark:text-brand-300">
                  Go to exams & quizzes →
                </Link>
              </ChartEmpty>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <CardTitle>Today's focus</CardTitle>
              <CardDescription>Your next incomplete planner tasks.</CardDescription>
            </div>
            <Link to="/planner" className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">
              Planner
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {dashboard.isLoading ? (
              <>
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
                <Skeleton className="h-16 w-full rounded-2xl" />
              </>
            ) : tasks.length ? (
              tasks.slice(0, 3).map((task) => (
                <div
                  key={task.id}
                  className="flex items-start gap-3 rounded-2xl border border-ink-100 bg-ink-50/50 p-3 dark:border-white/[0.06] dark:bg-white/[0.03]"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                    <PlayCircle className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{task.title}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {formatDate(task.date)} • {task.duration_minutes} min • {humanize(task.type)}
                    </p>
                  </div>
                  <Badge tone={task.priority === "high" ? "rose" : task.priority === "medium" ? "amber" : "neutral"}>
                    {task.priority}
                  </Badge>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed border-ink-200 p-5 text-center dark:border-white/10">
                <CalendarClock className="mx-auto h-6 w-6 text-brand-300" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No study plan yet</p>
                <Link to="/planner" className="mt-1 inline-block text-[11px] font-semibold text-brand-600 dark:text-brand-300">
                  Generate a study plan →
                </Link>
              </div>
            )}

            <div className="pt-2">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Recommendations</p>
              {recommendations.length ? (
                <div className="space-y-0.5">
                  {recommendations.slice(0, 2).map((rec, index) => (
                    <InsightRow
                      key={index}
                      icon={Sparkles}
                      title={rec.title}
                      description={rec.detail}
                      href={rec.href}
                      tone={rec.priority === "high" ? "rose" : rec.priority === "medium" ? "amber" : "brand"}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-400">Recommendations appear as you complete assessments.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Subject progress</CardTitle>
              <CardDescription>Performance and mastery computed from your records.</CardDescription>
            </div>
            <Link to="/subjects" className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">
              All subjects
            </Link>
          </CardHeader>
          <CardContent>
            {dashboard.isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)}
              </div>
            ) : subjects.length ? (
              <div className="space-y-3">
                {subjects.map((subject) => {
                  const accent = accentFor(subject.color);
                  return (
                    <Link
                      to={`/subjects/${subject.subject_id}`}
                      key={subject.subject_id}
                      className="block rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 hover:shadow-sm dark:border-white/[0.06] dark:hover:border-brand-500/30"
                    >
                      <div className="flex items-center gap-3">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accent.bg} ${accent.text}`}>
                          <BookOpen className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-3">
                            <p className="truncate text-sm font-semibold text-ink-800 dark:text-white">{subject.name}</p>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-[10px] font-semibold text-ink-400">{subject.code}</span>
                              <ScorePill score={subject.performance} />
                            </div>
                          </div>
                          <div className="mt-2 flex items-center gap-3">
                            <Progress value={subject.progress} barClassName={accent.bar} className="h-1.5 flex-1" />
                            <span className="w-16 text-right text-[10px] text-ink-400">{subject.materials} files</span>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <EmptyCard
                icon={Library}
                title="No subjects yet"
                description="Join a subject or create your own to begin uploading material."
                action={<Link to="/subjects"><Button size="sm">Browse subjects</Button></Link>}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Mastery</CardTitle>
              <CardDescription>Across topics with enough evidence.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {dashboard.isLoading ? (
              <Skeleton className="h-[160px] w-full rounded-2xl" />
            ) : (
              <>
                <MasteryDonut value={stats?.mastery_level || 0} />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-ink-50 p-2.5 text-center dark:bg-white/[0.04]">
                    <p className="font-display text-base font-extrabold text-ink-900 dark:text-white">{stats?.assessments || 0}</p>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">Assessments</p>
                  </div>
                  <div className="rounded-xl bg-ink-50 p-2.5 text-center dark:bg-white/[0.04]">
                    <p className="font-display text-base font-extrabold text-ink-900 dark:text-white">{stats?.notes || 0}</p>
                    <p className="text-[9px] font-semibold uppercase tracking-wide text-ink-400">AI notes</p>
                  </div>
                </div>
              </>
            )}
            <div className="mt-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">Focus areas</p>
              {data?.weak_topics?.length ? (
                <div className="space-y-1.5">
                  {data.weak_topics.slice(0, 3).map((topic) => (
                    <div key={topic.id} className="flex items-center justify-between gap-2 rounded-lg bg-rose-50/60 px-2.5 py-1.5 dark:bg-rose-500/[0.07]">
                      <span className="truncate text-[11px] font-medium text-ink-600 dark:text-ink-300">{topic.topic}</span>
                      <span className={`shrink-0 text-[11px] font-bold ${scoreTone(topic.mastery)}`}>
                        {Math.round(topic.mastery)}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-ink-400">No weak topics identified yet.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>This week</CardTitle>
              <CardDescription>Minutes studied from completed tasks.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {dashboard.isLoading ? (
              <Skeleton className="h-[220px] w-full rounded-2xl" />
            ) : (
              <ActivityBarChart data={data?.weekly_activity || []} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Upcoming</CardTitle>
              <CardDescription>Assignments and planned exams.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashboard.isLoading ? (
              <Skeleton className="h-40 w-full rounded-2xl" />
            ) : data?.upcoming?.length ? (
              data.upcoming.map((item) => (
                <div key={`${item.type}-${item.id}`} className="flex items-start gap-3 rounded-xl border border-ink-100 p-3 dark:border-white/[0.06]">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                    {item.type === "exam" ? <CalendarClock className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{item.title}</p>
                    <p className="text-[10px] text-ink-400">
                      {formatDate(item.date)} {item.subject ? `• ${item.subject}` : ""}
                    </p>
                  </div>
                  {item.type === "assignment" && (
                    <Badge tone={item.submitted ? "green" : "amber"}>{item.submitted ? "Submitted" : "Due"}</Badge>
                  )}
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-ink-400">Nothing due. Enjoy the breathing room.</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Your latest assessment results.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashboard.isLoading ? (
              <Skeleton className="h-40 w-full rounded-2xl" />
            ) : data?.recent_activity?.length ? (
              data.recent_activity.map((activity, index) => (
                <div key={index} className="flex items-center gap-3 rounded-xl px-2 py-2 transition hover:bg-ink-50 dark:hover:bg-white/[0.04]">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink-700 dark:text-ink-200">{activity.title}</p>
                    <p className="text-[10px] text-ink-400">{activity.type} • {formatDate(activity.date)}</p>
                  </div>
                  <span className={`text-xs font-bold ${scoreTone(activity.score)}`}>{Math.round(activity.score)}%</span>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-ink-400">Your results will show here.</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={adviceOpen}
        onClose={() => setAdviceOpen(false)}
        title="Your AI study advice"
        description="Grounded only in your real activity data."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAdviceOpen(false)}>Close</Button>
            <Link to="/planner"><Button>Open planner <ArrowRight className="h-4 w-4" /></Button></Link>
          </>
        }
      >
        {advice ? (
          <div className="space-y-4">
            {advice.headline && (
              <div className="rounded-2xl bg-brand-50 p-4 text-sm font-medium text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
                {advice.headline}
              </div>
            )}
            <div className="space-y-2">
              {(advice.recommendations || []).map((rec, index) => (
                <div key={index} className="rounded-2xl border border-ink-100 p-4 dark:border-white/10">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-ink-900 dark:text-white">{rec.title}</p>
                    <Badge tone={rec.priority === "high" ? "rose" : rec.priority === "medium" ? "amber" : "brand"}>
                      {rec.priority}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-500 dark:text-ink-300">{rec.detail}</p>
                  <p className="mt-2 text-[11px] font-semibold text-brand-600 dark:text-brand-300">{rec.action}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-8 text-xs text-ink-400">No advice returned.</div>
        )}
      </Dialog>
    </div>
  );
}
