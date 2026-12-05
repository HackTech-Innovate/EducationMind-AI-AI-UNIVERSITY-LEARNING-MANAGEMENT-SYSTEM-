import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Braces,
  Clock3,
  RefreshCw,
  ScrollText,
  Search,
  Sparkles,
  Timer,
  UserRound,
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
  Select,
  Skeleton,
  Tabs,
} from "@/components/ui";
import { EmptyCard, ErrorState, StatCard } from "@/components/common";
import { api } from "@/lib/api";
import { formatDateTime, humanize, relativeTime } from "@/lib/utils";
import type { AdminAILog, AdminAuditLog } from "@/types";

type TabKey = "ai" | "audit";

const statusTone = (status: string) => {
  const value = status.toLowerCase();
  if (["success", "ok", "completed", "succeeded"].includes(value)) return "green" as const;
  if (["error", "failed", "failure"].includes(value)) return "rose" as const;
  if (["retry", "fallback", "timeout", "rate_limited"].includes(value)) return "amber" as const;
  return "neutral" as const;
};

export default function AdminLogs() {
  const [tab, setTab] = useState<TabKey>("ai");
  const [limit, setLimit] = useState("100");
  const [q, setQ] = useState("");
  const [selectedAudit, setSelectedAudit] = useState<AdminAuditLog | null>(null);

  const aiUsage = useQuery({
    queryKey: ["admin-ai-usage", limit],
    queryFn: () => api.get<AdminAILog[]>("/admin/ai-usage", { limit: Number(limit) }),
  });

  const auditLogs = useQuery({
    queryKey: ["admin-audit-logs", limit],
    queryFn: () => api.get<AdminAuditLog[]>("/admin/audit-logs", { limit: Number(limit) }),
  });

  const aiStats = useMemo(() => {
    const logs = aiUsage.data || [];
    const tokens = logs.reduce((sum, log) => sum + log.prompt_tokens + log.output_tokens, 0);
    const latencies = logs.map((log) => log.latency_ms).filter((value): value is number => typeof value === "number");
    const errors = logs.filter((log) =>
      ["error", "failed", "failure", "timeout", "rate_limited"].includes(log.status.toLowerCase()),
    ).length;
    return {
      calls: logs.length,
      tokens,
      avgLatency: latencies.length
        ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
        : null,
      errors,
    };
  }, [aiUsage.data]);

  const auditStats = useMemo(() => {
    const logs = auditLogs.data || [];
    return {
      events: logs.length,
      actors: new Set(logs.map((log) => log.actor_id).filter((id) => id !== null && id !== undefined)).size,
      actions: new Set(logs.map((log) => log.action)).size,
    };
  }, [auditLogs.data]);

  const term = q.trim().toLowerCase();

  const filteredAI = useMemo(() => {
    const logs = aiUsage.data || [];
    if (!term) return logs;
    return logs.filter((log) =>
      [log.feature, log.model || "", log.status, String(log.user_id ?? "")]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [aiUsage.data, term]);

  const filteredAudit = useMemo(() => {
    const logs = auditLogs.data || [];
    if (!term) return logs;
    return logs.filter((log) =>
      [log.action, log.entity_type || "", String(log.entity_id ?? ""), String(log.actor_id ?? ""), log.ip_address || ""]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [auditLogs.data, term]);

  const activeQuery = tab === "ai" ? aiUsage : auditLogs;

  const refresh = () => {
    activeQuery.refetch();
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="AI usage & audit trail"
        description="Inspect every AI call and security-relevant action recorded by the platform."
        actions={
          <div className="flex items-center gap-2">
            <Select value={limit} onChange={(event) => setLimit(event.target.value)} className="w-32">
              {["50", "100", "200", "500"].map((value) => (
                <option key={value} value={value}>Last {value}</option>
              ))}
            </Select>
            <Button variant="outline" onClick={refresh} loading={activeQuery.isFetching}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </div>
        }
      />

      {tab === "ai" ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard label="AI calls" value={aiStats.calls} icon={Sparkles} tone="brand" hint="In the selected window" loading={aiUsage.isLoading} />
          <StatCard label="Tokens" value={aiStats.tokens.toLocaleString()} icon={Braces} tone="sky" hint="Prompt + output" loading={aiUsage.isLoading} />
          <StatCard label="Avg latency" value={aiStats.avgLatency === null ? "—" : `${aiStats.avgLatency} ms`} icon={Timer} tone="amber" hint="Across recorded calls" loading={aiUsage.isLoading} />
          <StatCard label="Errors" value={aiStats.errors} icon={AlertTriangle} tone="rose" hint="Failed or rate-limited" loading={aiUsage.isLoading} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard label="Audit events" value={auditStats.events} icon={ScrollText} tone="brand" hint="In the selected window" loading={auditLogs.isLoading} />
          <StatCard label="Actors" value={auditStats.actors} icon={UserRound} tone="sky" hint="Distinct accounts" loading={auditLogs.isLoading} />
          <StatCard label="Action types" value={auditStats.actions} icon={Activity} tone="amber" hint="Unique event kinds" loading={auditLogs.isLoading} />
          <StatCard label="Latest event" value={auditLogs.data?.[0] ? relativeTime(auditLogs.data[0].created_at) : "—"} icon={Clock3} tone="green" hint="Most recent activity" loading={auditLogs.isLoading} />
        </div>
      )}

      <Tabs
        className="mt-4 w-full max-w-xl"
        value={tab}
        onChange={(value) => {
          setTab(value as TabKey);
          setQ("");
        }}
        items={[
          { value: "ai", label: "AI usage", icon: Sparkles },
          { value: "audit", label: "Audit log", icon: ScrollText },
        ]}
      />

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>{tab === "ai" ? "AI call history" : "Audit trail"}</CardTitle>
            <CardDescription>
              {tab === "ai"
                ? "Model, token usage, latency and outcome for each Gemini request."
                : "Account, content and configuration changes made by signed-in users."}
            </CardDescription>
          </div>
          <Field className="w-full sm:w-64">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder={tab === "ai" ? "Search feature, model, status…" : "Search action, entity, actor…"}
                className="pl-10"
              />
            </div>
          </Field>
        </CardHeader>
        <CardContent className="pt-4">
          {tab === "ai" ? (
            aiUsage.isError ? (
              <ErrorState error={aiUsage.error} onRetry={() => aiUsage.refetch()} />
            ) : aiUsage.isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)}
              </div>
            ) : filteredAI.length ? (
              <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
                <div className="hidden grid-cols-[1.3fr_120px_150px_100px_100px_120px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] lg:grid">
                  <span>Feature</span>
                  <span>Model</span>
                  <span>Tokens</span>
                  <span>Latency</span>
                  <span>Status</span>
                  <span className="text-right">When</span>
                </div>
                <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
                  {filteredAI.map((log) => (
                    <div key={log.id} className="grid grid-cols-2 gap-1.5 px-4 py-3 lg:grid-cols-[1.3fr_120px_150px_100px_100px_120px] lg:items-center lg:gap-3">
                      <div className="col-span-2 min-w-0 lg:col-span-1">
                        <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{humanize(log.feature)}</p>
                        <p className="text-[10px] text-ink-400">{log.user_id ? `User #${log.user_id}` : "System"}</p>
                      </div>
                      <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">{log.model || "—"}</span>
                      <span className="text-[11px] text-ink-500 dark:text-ink-300">
                        <span className="font-semibold text-ink-700 dark:text-ink-200">{log.prompt_tokens.toLocaleString()}</span> in
                        <span className="mx-1 text-ink-300">/</span>
                        <span className="font-semibold text-ink-700 dark:text-ink-200">{log.output_tokens.toLocaleString()}</span> out
                      </span>
                      <span className="text-[11px] text-ink-500 dark:text-ink-300">{log.latency_ms != null ? `${log.latency_ms} ms` : "—"}</span>
                      <div><Badge tone={statusTone(log.status)}>{humanize(log.status)}</Badge></div>
                      <span className="text-right text-[11px] text-ink-400" title={formatDateTime(log.created_at)}>
                        {relativeTime(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyCard
                icon={Sparkles}
                title={q ? "No AI calls match your search" : "No AI usage yet"}
                description={
                  q
                    ? "Try a different feature, model or status."
                    : "AI calls appear here once Gemini is configured and notes, tutoring, quizzes or evaluations are generated."
                }
              />
            )
          ) : auditLogs.isError ? (
            <ErrorState error={auditLogs.error} onRetry={() => auditLogs.refetch()} />
          ) : auditLogs.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map((index) => <Skeleton key={index} className="h-12 w-full rounded-xl" />)}
            </div>
          ) : filteredAudit.length ? (
            <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
              <div className="hidden grid-cols-[1.5fr_1fr_1.2fr_110px_120px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] lg:grid">
                <span>Action</span>
                <span>Entity</span>
                <span>Actor</span>
                <span>IP address</span>
                <span className="text-right">When</span>
              </div>
              <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
                {filteredAudit.map((log) => (
                  <button
                    key={log.id}
                    onClick={() => setSelectedAudit(log)}
                    className="grid w-full grid-cols-2 gap-1.5 px-4 py-3 text-left transition hover:bg-ink-50/60 dark:hover:bg-white/[0.03] lg:grid-cols-[1.5fr_1fr_1.2fr_110px_120px] lg:items-center lg:gap-3"
                  >
                    <div className="col-span-2 min-w-0 lg:col-span-1">
                      <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{humanize(log.action.replace(/\./g, " "))}</p>
                      <p className="truncate text-[10px] text-ink-400">{log.action}</p>
                    </div>
                    <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">
                      {log.entity_type ? `${humanize(log.entity_type)} #${log.entity_id ?? "—"}` : "—"}
                    </span>
                    <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">
                      {log.actor_id ? `User #${log.actor_id}` : "System"}
                    </span>
                    <span className="truncate text-[11px] text-ink-400">{log.ip_address || "—"}</span>
                    <span className="text-right text-[11px] text-ink-400" title={formatDateTime(log.created_at)}>
                      {relativeTime(log.created_at)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <EmptyCard
              icon={ScrollText}
              title={q ? "No audit events match your search" : "No audit events yet"}
              description={
                q
                  ? "Try a different action, entity or account id."
                  : "Sign-ins, uploads, reviews, provisioning and academic changes are recorded here as they happen."
              }
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selectedAudit)}
        onClose={() => setSelectedAudit(null)}
        title="Audit event details"
        description={selectedAudit ? humanize(selectedAudit.action.replace(/\./g, " ")) : undefined}
        size="md"
        footer={<Button variant="outline" onClick={() => setSelectedAudit(null)}>Close</Button>}
      >
        {selectedAudit && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <DetailRow label="Action" value={selectedAudit.action} />
              <DetailRow label="Recorded" value={formatDateTime(selectedAudit.created_at)} />
              <DetailRow label="Actor" value={selectedAudit.actor_id ? `User #${selectedAudit.actor_id}` : "System"} />
              <DetailRow label="IP address" value={selectedAudit.ip_address || "—"} />
              <DetailRow
                label="Entity"
                value={selectedAudit.entity_type ? `${humanize(selectedAudit.entity_type)} #${selectedAudit.entity_id ?? "—"}` : "—"}
              />
              <DetailRow label="Event ID" value={`#${selectedAudit.id}`} />
            </div>
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                <Braces className="h-3.5 w-3.5" /> Context
              </p>
              <pre className="max-h-64 overflow-auto rounded-xl border border-ink-100 bg-ink-50/70 p-3 text-[11px] leading-relaxed text-ink-600 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-ink-300">
{selectedAudit.extra ? JSON.stringify(selectedAudit.extra, null, 2) : "No additional context recorded."}
              </pre>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-ink-50/70 px-3 py-2 dark:bg-white/[0.03]">
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-400">{label}</p>
      <p className="mt-0.5 break-all text-[11px] font-semibold text-ink-700 dark:text-ink-200">{value}</p>
    </div>
  );
}
