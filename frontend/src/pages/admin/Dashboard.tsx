import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Database,
  FileText,
  HardDrive,
  Sparkles,
  Users,
  GraduationCap,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Progress,
  Skeleton,
} from "@/components/ui";
import { ErrorState, StatCard } from "@/components/common";
import { UsageBarChart } from "@/components/charts";
import { api } from "@/lib/api";
import { formatBytes, formatDateTime, humanize, relativeTime } from "@/lib/utils";
import type { AdminAnalytics, AdminConfig, StorageBreakdown } from "@/types";

export default function AdminDashboard() {
  const analytics = useQuery({
    queryKey: ["admin-analytics"],
    queryFn: () => api.get<AdminAnalytics>("/admin/analytics"),
  });

  const storage = useQuery({
    queryKey: ["admin-storage"],
    queryFn: () => api.get<StorageBreakdown>("/admin/storage"),
  });

  const config = useQuery({
    queryKey: ["admin-config"],
    queryFn: () => api.get<AdminConfig>("/admin/config"),
  });

  const data = analytics.data;
  const summary = data?.summary;

  if (analytics.isError) {
    return (
      <>
        <PageHeader title="Platform overview" description="Administration at a glance." />
        <ErrorState error={analytics.error} onRetry={() => analytics.refetch()} />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Platform overview"
        description="Monitor people, academic content, AI usage and platform health."
        actions={
          <>
            <Link to="/admin/users"><Button variant="outline"><Users className="h-4 w-4" /> Manage people</Button></Link>
            <Link to="/admin/logs"><Button><Activity className="h-4 w-4" /> Audit & AI logs</Button></Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Students" value={summary?.students ?? "—"} icon={GraduationCap} tone="brand" hint={`${summary?.teachers ?? 0} teachers`} loading={analytics.isLoading} />
        <StatCard label="Subjects" value={summary?.subjects ?? "—"} icon={BookOpen} tone="sky" hint="Active academic catalog" loading={analytics.isLoading} />
        <StatCard label="Documents" value={summary?.documents ?? "—"} icon={FileText} tone="green" hint={`${formatBytes(summary?.storage_bytes || 0)} stored`} loading={analytics.isLoading} />
        <StatCard label="AI calls (30d)" value={summary?.ai_calls_30d ?? "—"} icon={Sparkles} tone="amber" hint={`${(summary?.ai_tokens_30d || 0).toLocaleString()} tokens`} loading={analytics.isLoading} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>AI usage</CardTitle>
              <CardDescription>Gemini calls per day across the last 30 days.</CardDescription>
            </div>
            <Badge tone="brand"><Activity className="h-3 w-3" /> {summary?.active_users_30d ?? 0} active users</Badge>
          </CardHeader>
          <CardContent>
            {analytics.isLoading ? (
              <Skeleton className="h-[220px] w-full rounded-2xl" />
            ) : (
              <UsageBarChart data={data?.ai_usage || []} height={240} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>AI features</CardTitle>
              <CardDescription>Calls by feature in the last 30 days.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {analytics.isLoading ? (
              [1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-10 w-full rounded-xl" />)
            ) : data?.ai_features.length ? (
              data.ai_features.map((feature) => {
                const max = Math.max(...(data.ai_features.map((item) => item.calls) || [1]));
                return (
                  <div key={feature.feature}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold text-ink-600 dark:text-ink-300">{humanize(feature.feature)}</span>
                      <span className="text-[10px] font-bold text-ink-500 dark:text-ink-400">{feature.calls}</span>
                    </div>
                    <Progress value={(feature.calls / Math.max(1, max)) * 100} className="h-1.5" />
                  </div>
                );
              })
            ) : (
              <p className="py-8 text-center text-[11px] text-ink-400">No AI usage recorded yet. Configure Gemini to enable AI features.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>System configuration</CardTitle>
              <CardDescription>Runtime settings from the backend.</CardDescription>
            </div>
            <Badge tone={config.data?.ai_configured ? "green" : "amber"}>
              {config.data?.ai_configured ? "AI online" : "AI offline"}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {config.isLoading ? (
              [1, 2, 3, 4, 5].map((index) => <Skeleton key={index} className="h-8 w-full rounded-lg" />)
            ) : config.data ? (
              <>
                {[
                  ["Environment", humanize(config.data.environment)],
                  ["Database", config.data.database === "postgresql" ? "PostgreSQL" : "SQLite"],
                  ["Gemini model", config.data.gemini_model],
                  ["Upload limit", `${config.data.max_upload_mb} MB`],
                  ["Registration", config.data.registration_open ? "Open" : "Closed"],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-2 rounded-lg bg-ink-50/60 px-3 py-2 dark:bg-white/[0.03]">
                    <span className="text-[11px] text-ink-400">{label}</span>
                    <span className="max-w-[55%] truncate text-[11px] font-semibold text-ink-700 dark:text-ink-200">{value}</span>
                  </div>
                ))}
                <p className="flex items-center gap-1.5 break-all text-[10px] text-ink-400">
                  <HardDrive className="h-3 w-3 shrink-0" /> {config.data.storage_path}
                </p>
              </>
            ) : (
              <p className="text-xs text-ink-400">Configuration unavailable.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Storage</CardTitle>
              <CardDescription>Documents by file type.</CardDescription>
            </div>
            <Badge tone="neutral"><Database className="h-3 w-3" /> {formatBytes(storage.data?.total_bytes || 0)}</Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {storage.isLoading ? (
              [1, 2, 3].map((index) => <Skeleton key={index} className="h-10 w-full rounded-xl" />)
            ) : storage.data?.by_type.length ? (
              storage.data.by_type.map((item) => (
                <div key={item.type} className="flex items-center justify-between gap-2 rounded-xl border border-ink-100 px-3 py-2 dark:border-white/[0.06]">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-ink-600 dark:text-ink-300">{item.type}</p>
                    <p className="text-[10px] text-ink-400">{item.count} file{item.count === 1 ? "" : "s"}</p>
                  </div>
                  <span className="text-[11px] font-semibold text-ink-500 dark:text-ink-300">{formatBytes(item.size_bytes)}</span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-[11px] text-ink-400">No documents uploaded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent audit events</CardTitle>
              <CardDescription>Last recorded platform actions.</CardDescription>
            </div>
            <Link to="/admin/logs" className="text-[11px] font-semibold text-brand-600 dark:text-brand-300">All logs</Link>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {analytics.isLoading ? (
              [1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-10 w-full rounded-xl" />)
            ) : data?.recent_audit.length ? (
              data.recent_audit.map((event, index) => (
                <div key={index} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-50 dark:hover:bg-white/[0.04]">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-ink-700 dark:text-ink-200">{humanize(event.action.replace(/\./g, " "))}</p>
                    <p className="text-[10px] text-ink-400">{event.entity || "platform"} • {relativeTime(event.at)}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-[11px] text-ink-400">No audit events recorded.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>Administration shortcuts</CardTitle>
            <CardDescription>Common setup tasks.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Link to="/admin/users" className="group flex items-center gap-3 rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Users className="h-4 w-4" /></span>
            <div className="min-w-0"><p className="text-xs font-bold text-ink-800 dark:text-white">People</p><p className="truncate text-[10px] text-ink-400">Provision, suspend, restore</p></div>
            <ArrowRight className="ml-auto h-3.5 w-3.5 text-ink-300" />
          </Link>
          <Link to="/admin/academics" className="group flex items-center gap-3 rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300"><BookOpen className="h-4 w-4" /></span>
            <div className="min-w-0"><p className="text-xs font-bold text-ink-800 dark:text-white">Academics</p><p className="truncate text-[10px] text-ink-400">Departments, courses, sessions</p></div>
            <ArrowRight className="ml-auto h-3.5 w-3.5 text-ink-300" />
          </Link>
          <Link to="/admin/logs" className="group flex items-center gap-3 rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"><Activity className="h-4 w-4" /></span>
            <div className="min-w-0"><p className="text-xs font-bold text-ink-800 dark:text-white">Logs</p><p className="truncate text-[10px] text-ink-400">AI usage and audit trail</p></div>
            <ArrowRight className="ml-auto h-3.5 w-3.5 text-ink-300" />
          </Link>
          <Link to="/analytics" className="group flex items-center gap-3 rounded-2xl border border-ink-100 p-3.5 transition hover:border-brand-200 dark:border-white/[0.06] dark:hover:border-brand-500/30">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><GraduationCap className="h-4 w-4" /></span>
            <div className="min-w-0"><p className="text-xs font-bold text-ink-800 dark:text-white">Platform analytics</p><p className="truncate text-[10px] text-ink-400">Institution performance</p></div>
            <ArrowRight className="ml-auto h-3.5 w-3.5 text-ink-300" />
          </Link>
        </CardContent>
      </Card>

      <p className="mt-4 text-center text-[10px] text-ink-400">
        Last refreshed {formatDateTime(new Date().toISOString())}
      </p>
    </div>
  );
}
