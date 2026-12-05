import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  ShieldCheck,
  UserRoundCheck,
  UserRoundX,
  Users,
} from "lucide-react";
import {
  Avatar,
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
  Select,
  Skeleton,
} from "@/components/ui";
import { EmptyCard, ErrorState } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { formatDate, humanize, relativeTime } from "@/lib/utils";
import type { AdminUser } from "@/types";

const ROLES = ["student", "teacher", "admin"];

const roleTone = { student: "brand", teacher: "sky", admin: "amber" } as const;

export default function AdminUsers() {
  const { user: me } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "student",
    semester: "1",
    designation: "",
  });

  const users = useQuery({
    queryKey: ["admin-users", q, role, status],
    queryFn: () =>
      api.get<AdminUser[]>("/admin/users", {
        q: q.trim() || undefined,
        role: role || undefined,
        suspended: status === "suspended" ? true : status === "active" ? false : undefined,
      }),
  });

  const counts = useMemo(() => {
    const all = users.data || [];
    return {
      total: all.length,
      active: all.filter((item) => item.is_active).length,
      suspended: all.filter((item) => !item.is_active).length,
    };
  }, [users.data]);

  const provision = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.full_name.trim() || !form.email.trim() || form.password.length < 8) {
      toastError("Complete the form", "Name, email and an 8+ character password are required.");
      return;
    }
    setSaving(true);
    try {
      const created = await api.post<AdminUser>("/admin/users", {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        semester: form.role === "student" ? Number(form.semester) : undefined,
        designation: form.role === "teacher" ? form.designation.trim() || null : undefined,
      });
      success("Account created", `${created.full_name} can now sign in as a ${created.role}.`);
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setCreateOpen(false);
      setForm({ full_name: "", email: "", password: "", role: "student", semester: "1", designation: "" });
    } catch (error) {
      toastError("Could not create account", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const suspend = useMutation({
    mutationFn: (id: number) => api.patch(`/admin/users/${id}/suspend`, { reason: null }),
    onSuccess: () => {
      success("Account suspended", "The user can no longer sign in.");
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
      setSuspendTarget(null);
    },
    onError: (error) => toastError("Could not suspend user", error instanceof ApiError ? error.message : undefined),
  });

  const restore = useMutation({
    mutationFn: (id: number) => api.patch(`/admin/users/${id}/restore`),
    onSuccess: () => {
      success("Account restored", "The user can sign in again.");
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
    },
    onError: (error) => toastError("Could not restore user", error instanceof ApiError ? error.message : undefined),
  });

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="People"
        description="Provision accounts, manage roles and control access across the institution."
        actions={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Provision account</Button>}
      />

      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Search by name or email…" className="pl-10" />
        </div>
        <div className="flex gap-2">
          <Select value={role} onChange={(event) => setRole(event.target.value)} className="w-36">
            <option value="">All roles</option>
            {ROLES.map((item) => <option key={item} value={item}>{humanize(item)}</option>)}
          </Select>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-40">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-400">
        <span><span className="font-bold text-ink-700 dark:text-ink-200">{counts.total}</span> shown</span>
        <span className="text-ink-300">•</span>
        <span><span className="font-bold text-emerald-600 dark:text-emerald-400">{counts.active}</span> active</span>
        <span className="text-ink-300">•</span>
        <span><span className="font-bold text-rose-600 dark:text-rose-400">{counts.suspended}</span> suspended</span>
      </div>

      {users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : users.isLoading ? (
        <Card className="space-y-2 p-5">
          {[1, 2, 3, 4, 5].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
        </Card>
      ) : users.data?.length ? (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[1.6fr_100px_110px_120px_1fr_120px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] lg:grid">
            <span>Person</span>
            <span>Role</span>
            <span>Status</span>
            <span>Joined</span>
            <span>Last active</span>
            <span className="text-right">Actions</span>
          </div>
          <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
            {(users.data || []).map((person) => (
              <div key={person.id} className="grid grid-cols-1 gap-2 px-4 py-3 lg:grid-cols-[1.6fr_100px_110px_120px_1fr_120px] lg:items-center lg:gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={person.full_name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{person.full_name}</p>
                    <p className="truncate text-[10px] text-ink-400">{person.email}</p>
                  </div>
                </div>
                <div>
                  <Badge tone={roleTone[person.role]}>{humanize(person.role)}</Badge>
                </div>
                <div>
                  <Badge tone={person.is_active ? "green" : "rose"}>
                    {person.is_active ? "Active" : "Suspended"}
                  </Badge>
                </div>
                <span className="text-[11px] text-ink-500 dark:text-ink-300">{formatDate(person.created_at)}</span>
                <span className="text-[11px] text-ink-400">{person.last_login_at ? relativeTime(person.last_login_at) : "Never"}</span>
                <div className="flex justify-end gap-1">
                  {person.is_active ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={person.id === me?.id}
                      onClick={() => setSuspendTarget(person)}
                      className="text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                    >
                      <UserRoundX className="h-3.5 w-3.5" /> Suspend
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => restore.mutate(person.id)} loading={restore.isPending}>
                      <UserRoundCheck className="h-3.5 w-3.5" /> Restore
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <EmptyCard
          icon={Users}
          title="No people match these filters"
          description="Adjust your search or provision a new account."
          action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Provision account</Button>}
        />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision an account"
        description="Create a verified account for a student, teacher or administrator."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={provision} loading={saving}><ShieldCheck className="h-4 w-4" /> Create account</Button>
          </>
        }
      >
        <form onSubmit={provision} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} placeholder="Aarav Sharma" />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@university.edu" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Temporary password" hint="At least 8 characters.">
              <Input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
            </Field>
            <Field label="Role">
              <Select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                {ROLES.map((item) => <option key={item} value={item}>{humanize(item)}</option>)}
              </Select>
            </Field>
          </div>
          {form.role === "student" && (
            <Field label="Semester">
              <Input type="number" min={1} max={12} value={form.semester} onChange={(event) => setForm({ ...form, semester: event.target.value })} />
            </Field>
          )}
          {form.role === "teacher" && (
            <Field label="Designation">
              <Input value={form.designation} onChange={(event) => setForm({ ...form, designation: event.target.value })} placeholder="Assistant Professor" />
            </Field>
          )}
          <p className="text-[11px] leading-relaxed text-ink-400">
            The account is created verified. Share the temporary password securely and ask the user to change it after signing in.
          </p>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        onConfirm={() => suspendTarget && suspend.mutate(suspendTarget.id)}
        title={`Suspend ${suspendTarget?.full_name || "this account"}?`}
        description="They will be signed out immediately and blocked from signing in until an administrator restores the account."
        loading={suspend.isPending}
        confirmLabel="Suspend account"
      />
    </div>
  );
}
