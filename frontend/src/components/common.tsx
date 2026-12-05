import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Badge, Button, Card, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn, scoreTone } from "@/lib/utils";

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  tone = "brand",
  loading,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  hint?: ReactNode;
  tone?: "brand" | "green" | "amber" | "sky" | "rose";
  loading?: boolean;
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
    green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
    sky: "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300",
  };
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">{label}</p>
          {loading ? (
            <Skeleton className="mt-3 h-8 w-20" />
          ) : (
            <p className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink-950 dark:text-white">
              {value}
            </p>
          )}
          {hint && <div className="mt-1.5 text-[11px] text-ink-400">{hint}</div>}
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl", tones[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

export function ScorePill({ score }: { score?: number | null }) {
  if (score === null || score === undefined) {
    return <Badge tone="neutral">No evidence</Badge>;
  }
  return (
    <span className={cn("font-display text-sm font-extrabold", scoreTone(score))}>
      {Math.round(score)}%
    </span>
  );
}

export function EmptyCard({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/10 dark:text-brand-300">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="mt-4 font-display text-base font-bold text-ink-900 dark:text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-400">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function LoadingBlock({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <Card className={cn("space-y-3 p-5", className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </Card>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const apiError = error instanceof ApiError ? error : null;
  const message =
    apiError?.message ||
    (error instanceof Error ? error.message : "We could not load this section. Please retry.");
  return (
    <Card className="flex flex-col items-start gap-3 border-rose-100 bg-rose-50/50 p-5 dark:border-rose-500/20 dark:bg-rose-500/10">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
        <div>
          <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">Unable to load data</p>
          <p className="mt-1 text-xs leading-relaxed text-rose-600 dark:text-rose-300">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </Card>
  );
}

export function AiNotice({
  configured,
  title = "Connect Gemini to unlock this feature",
  detail,
}: {
  configured?: boolean | null;
  title?: string;
  detail?: string;
}) {
  if (configured !== false) return null;
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="text-xs leading-relaxed">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 opacity-80">
          {detail ||
            "Add GEMINI_API_KEY to the backend .env and restart the server. Uploads, retrieval and everything else still work without it."}
        </p>
      </div>
    </div>
  );
}

export function MiniTrend({ values, className }: { values: number[]; className?: string }) {
  if (!values.length) return null;
  const max = Math.max(...values, 1);
  return (
    <div className={cn("flex h-10 items-end gap-1", className)}>
      {values.map((value, index) => (
        <div
          key={index}
          className="flex-1 rounded-t-sm bg-gradient-to-t from-brand-300 to-brand-500 dark:from-brand-500/40 dark:to-brand-300"
          style={{ height: `${Math.max(8, (value / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

export function InsightRow({
  icon: Icon,
  title,
  description,
  href,
  tone = "brand",
}: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  href?: string;
  tone?: "brand" | "green" | "amber" | "rose";
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
    green: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300",
  };
  const body = (
    <div className="flex items-start gap-3 rounded-2xl border border-transparent p-3 transition hover:border-ink-100 hover:bg-ink-50/60 dark:hover:border-white/10 dark:hover:bg-white/[0.03]">
      <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tones[tone])}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink-800 dark:text-white">{title}</p>
        <div className="mt-0.5 text-xs leading-relaxed text-ink-400">{description}</div>
      </div>
      {href && <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-300" />}
    </div>
  );
  return href ? <Link to={href}>{body}</Link> : body;
}

export function QuickAction({
  to,
  icon: Icon,
  title,
  description,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-start gap-3 rounded-2xl border border-ink-100 bg-white p-4 transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-soft dark:border-white/[0.06] dark:bg-ink-900/60 dark:hover:border-brand-500/30"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white dark:bg-brand-500/10 dark:text-brand-300">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-semibold text-ink-800 dark:text-white">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">{description}</p>
      </div>
    </Link>
  );
}

export function GeneratingOverlay({ label }: { label: string }) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-3xl bg-white/80 backdrop-blur-sm dark:bg-ink-900/80">
      <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-glow">
        <Sparkles className="h-6 w-6 animate-pulse" />
      </div>
      <div className="text-center">
        <p className="text-sm font-semibold text-ink-900 dark:text-white">{label}</p>
        <p className="mt-0.5 text-xs text-ink-400">This can take up to a minute. Please keep this tab open.</p>
      </div>
      <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
    </div>
  );
}

export function Trend({ value, label }: { value?: number | null; label?: string }) {
  if (value === null || value === undefined) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-400">
        <BookOpen className="h-3.5 w-3.5" /> {label || "No data yet"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
      <TrendingUp className="h-3.5 w-3.5" /> {label || `${value}%`}
    </span>
  );
}

export function CheckLine({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-xs text-ink-500 dark:text-ink-300">
      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
      <span>{children}</span>
    </div>
  );
}
