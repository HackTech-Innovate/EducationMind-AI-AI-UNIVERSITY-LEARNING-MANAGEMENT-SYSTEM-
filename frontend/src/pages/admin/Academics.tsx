import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import {
  Building2,
  CalendarDays,
  GraduationCap,
  Layers3,
  Plus,
  Trash2,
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
  Select,
  Skeleton,
  Switch,
  Tabs,
} from "@/components/ui";
import { EmptyCard, ErrorState, StatCard } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { humanize } from "@/lib/utils";
import type {
  AcademicSession,
  AdminCourse,
  Department,
  SemesterInfo,
} from "@/types";

const DEGREE_LEVELS = ["Undergraduate", "Postgraduate", "Diploma", "Doctoral"];

type TabKey = "departments" | "courses" | "sessions" | "semesters";

const TAB_META: Record<TabKey, { label: string; cta: string }> = {
  departments: { label: "Departments", cta: "New department" },
  courses: { label: "Courses", cta: "New course" },
  sessions: { label: "Academic sessions", cta: "New session" },
  semesters: { label: "Semesters", cta: "New semester" },
};

export default function AdminAcademics() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>("departments");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);

  const departments = useQuery({
    queryKey: ["admin-departments"],
    queryFn: () => api.get<Department[]>("/admin/departments"),
  });

  const courses = useQuery({
    queryKey: ["admin-courses"],
    queryFn: () => api.get<AdminCourse[]>("/admin/courses"),
  });

  const sessions = useQuery({
    queryKey: ["admin-sessions"],
    queryFn: () => api.get<AcademicSession[]>("/admin/sessions"),
  });

  const semesters = useQuery({
    queryKey: ["admin-semesters"],
    queryFn: () => api.get<SemesterInfo[]>("/admin/semesters"),
  });

  const deleteDepartment = useMutation({
    mutationFn: (id: number) => api.delete(`/admin/departments/${id}`),
    onSuccess: () => {
      success("Department removed", "The department is no longer part of the catalog.");
      queryClient.invalidateQueries({ queryKey: ["admin-departments"] });
      setDeleteTarget(null);
    },
    onError: (error) =>
      toastError("Could not remove department", error instanceof ApiError ? error.message : undefined),
  });

  const counts = useMemo(
    () => ({
      departments: departments.data?.length || 0,
      courses: courses.data?.length || 0,
      sessions: sessions.data?.length || 0,
      semesters: semesters.data?.length || 0,
    }),
    [departments.data, courses.data, sessions.data, semesters.data],
  );

  const currentSession = sessions.data?.find((item) => item.is_current);

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Academics"
        description="Shape the institution's structure — departments, degree courses, academic sessions and semesters."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> {TAB_META[tab].cta}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Departments"
          value={counts.departments}
          icon={Building2}
          tone="brand"
          hint="Academic units"
          loading={departments.isLoading}
        />
        <StatCard
          label="Courses"
          value={counts.courses}
          icon={GraduationCap}
          tone="sky"
          hint="Degree programmes"
          loading={courses.isLoading}
        />
        <StatCard
          label="Sessions"
          value={counts.sessions}
          icon={CalendarDays}
          tone="amber"
          hint={currentSession ? `${currentSession.name} is current` : "No current session"}
          loading={sessions.isLoading}
        />
        <StatCard
          label="Semesters"
          value={counts.semesters}
          icon={Layers3}
          tone="green"
          hint="Across all sessions"
          loading={semesters.isLoading}
        />
      </div>

      <Tabs
        className="mt-4 w-full max-w-2xl"
        value={tab}
        onChange={(value) => setTab(value as TabKey)}
        items={[
          { value: "departments", label: "Departments", icon: Building2, count: counts.departments },
          { value: "courses", label: "Courses", icon: GraduationCap, count: counts.courses },
          { value: "sessions", label: "Sessions", icon: CalendarDays, count: counts.sessions },
          { value: "semesters", label: "Semesters", icon: Layers3, count: counts.semesters },
        ]}
      />

      <div className="mt-4">
        {tab === "departments" && (
          <DepartmentsPanel
            query={departments}
            courses={courses.data || []}
            onAdd={() => setCreateOpen(true)}
            onDelete={setDeleteTarget}
          />
        )}
        {tab === "courses" && (
          <CoursesPanel query={courses} departments={departments.data || []} onAdd={() => setCreateOpen(true)} />
        )}
        {tab === "sessions" && <SessionsPanel query={sessions} onAdd={() => setCreateOpen(true)} />}
        {tab === "semesters" && (
          <SemestersPanel query={semesters} sessions={sessions.data || []} onAdd={() => setCreateOpen(true)} />
        )}
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={TAB_META[tab].cta}
        description="Changes are applied immediately and recorded in the audit trail."
        footer={
          <Button variant="outline" onClick={() => setCreateOpen(false)}>
            Close
          </Button>
        }
      >
        {tab === "departments" && (
          <DepartmentForm
            onDone={() => {
              queryClient.invalidateQueries({ queryKey: ["admin-departments"] });
              setCreateOpen(false);
            }}
          />
        )}
        {tab === "courses" && (
          <CourseForm
            departments={departments.data || []}
            onDone={() => {
              queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
              setCreateOpen(false);
            }}
          />
        )}
        {tab === "sessions" && (
          <SessionForm
            onDone={() => {
              queryClient.invalidateQueries({ queryKey: ["admin-sessions"] });
              setCreateOpen(false);
            }}
          />
        )}
        {tab === "semesters" && (
          <SemesterForm
            sessions={sessions.data || []}
            onDone={() => {
              queryClient.invalidateQueries({ queryKey: ["admin-semesters"] });
              setCreateOpen(false);
            }}
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteDepartment.mutate(deleteTarget.id)}
        title={`Remove ${deleteTarget?.name || "this department"}?`}
        description="Departments with assigned students cannot be removed. Courses linked to this department will have their department cleared."
        confirmLabel="Remove department"
        loading={deleteDepartment.isPending}
      />
    </div>
  );
}

// ── Panels ───────────────────────────────────────────────────────────────────

function PanelShell({
  title,
  description,
  count,
  onAdd,
  children,
}: {
  title: string;
  description: string;
  count?: number;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {count !== undefined && <Badge tone="neutral">{count} total</Badge>}
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  );
}

function DepartmentsPanel({
  query,
  courses,
  onAdd,
  onDelete,
}: {
  query: UseQueryResult<Department[], Error>;
  courses: AdminCourse[];
  onAdd: () => void;
  onDelete: (department: Department) => void;
}) {
  return (
    <PanelShell
      title="Departments"
      description="The academic units that own courses and staff."
      count={query.data?.length}
      onAdd={onAdd}
    >
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : query.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
          <div className="hidden grid-cols-[1.4fr_100px_1.4fr_120px_110px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] sm:grid">
            <span>Department</span>
            <span>Code</span>
            <span>Description</span>
            <span>Courses</span>
            <span className="text-right">Actions</span>
          </div>
          <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
            {query.data.map((department) => (
              <div
                key={department.id}
                className="grid grid-cols-1 gap-1.5 px-4 py-3 sm:grid-cols-[1.4fr_100px_1.4fr_120px_110px] sm:items-center sm:gap-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{department.name}</p>
                  <p className="text-[10px] text-ink-400 sm:hidden">Code {department.code}</p>
                </div>
                <div><Badge tone="brand">{department.code}</Badge></div>
                <p className="line-clamp-2 text-[11px] text-ink-500 dark:text-ink-300">
                  {department.description || <span className="text-ink-300">No description</span>}
                </p>
                <span className="text-[11px] text-ink-500 dark:text-ink-300">
                  {courses.filter((course) => course.department_id === department.id).length} course
                  {courses.filter((course) => course.department_id === department.id).length === 1 ? "" : "s"}
                </span>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDelete(department)}
                    className="text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyCard
          icon={Building2}
          title="No departments yet"
          description="Create your first department to organise courses and academic staff."
          action={<Button onClick={onAdd}><Plus className="h-4 w-4" /> New department</Button>}
        />
      )}
    </PanelShell>
  );
}

function CoursesPanel({
  query,
  departments,
  onAdd,
}: {
  query: UseQueryResult<AdminCourse[], Error>;
  departments: Department[];
  onAdd: () => void;
}) {
  const departmentName = (id?: number | null) =>
    departments.find((department) => department.id === id)?.name || "Unassigned";

  return (
    <PanelShell
      title="Courses"
      description="Degree programmes offered by each department."
      count={query.data?.length}
      onAdd={onAdd}
    >
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : query.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
          <div className="hidden grid-cols-[1.5fr_100px_140px_1.3fr] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] sm:grid">
            <span>Course</span>
            <span>Code</span>
            <span>Level</span>
            <span>Department</span>
          </div>
          <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
            {query.data.map((course) => (
              <div key={course.id} className="grid grid-cols-1 gap-1.5 px-4 py-3 sm:grid-cols-[1.5fr_100px_140px_1.3fr] sm:items-center sm:gap-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{course.name}</p>
                  <p className="text-[10px] text-ink-400 sm:hidden">{course.code} • {course.degree_level}</p>
                </div>
                <div><Badge tone="sky">{course.code}</Badge></div>
                <span className="text-[11px] text-ink-500 dark:text-ink-300">{humanize(course.degree_level)}</span>
                <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">{departmentName(course.department_id)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyCard
          icon={GraduationCap}
          title="No courses yet"
          description="Add degree programmes so students can be enrolled against the right course."
          action={<Button onClick={onAdd}><Plus className="h-4 w-4" /> New course</Button>}
        />
      )}
    </PanelShell>
  );
}

function SessionsPanel({
  query,
  onAdd,
}: {
  query: UseQueryResult<AcademicSession[], Error>;
  onAdd: () => void;
}) {
  return (
    <PanelShell
      title="Academic sessions"
      description="Academic years used to group semesters and reports."
      count={query.data?.length}
      onAdd={onAdd}
    >
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : query.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
          <div className="hidden grid-cols-[1.5fr_140px_140px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] sm:grid">
            <span>Session</span>
            <span>Years</span>
            <span>Status</span>
          </div>
          <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
            {query.data.map((session) => (
              <div key={session.id} className="grid grid-cols-1 gap-1.5 px-4 py-3 sm:grid-cols-[1.5fr_140px_140px] sm:items-center sm:gap-3">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-bold text-ink-800 dark:text-white">{session.name}</p>
                  {session.is_current && <Badge tone="green"><CalendarDays className="h-3 w-3" /> Current</Badge>}
                </div>
                <span className="text-[11px] text-ink-500 dark:text-ink-300">
                  {session.start_year} – {session.end_year}
                </span>
                <span className="text-[11px] text-ink-400">
                  {session.is_current ? "Active academic year" : "Archived"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyCard
          icon={CalendarDays}
          title="No academic sessions"
          description="Create a session to anchor semesters, timetables and reporting."
          action={<Button onClick={onAdd}><Plus className="h-4 w-4" /> New session</Button>}
        />
      )}
    </PanelShell>
  );
}

function SemestersPanel({
  query,
  sessions,
  onAdd,
}: {
  query: UseQueryResult<SemesterInfo[], Error>;
  sessions: AcademicSession[];
  onAdd: () => void;
}) {
  const sessionName = (id?: number | null) =>
    sessions.find((session) => session.id === id)?.name || "No session";

  return (
    <PanelShell
      title="Semesters"
      description="Semester windows contained within academic sessions."
      count={query.data?.length}
      onAdd={onAdd}
    >
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : query.data?.length ? (
        <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
          <div className="hidden grid-cols-[1.4fr_90px_1.2fr_110px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] sm:grid">
            <span>Semester</span>
            <span>Number</span>
            <span>Session</span>
            <span>Status</span>
          </div>
          <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
            {query.data.map((semester) => (
              <div key={semester.id} className="grid grid-cols-1 gap-1.5 px-4 py-3 sm:grid-cols-[1.4fr_90px_1.2fr_110px] sm:items-center sm:gap-3">
                <p className="text-xs font-bold text-ink-800 dark:text-white">{semester.name}</p>
                <div><Badge tone="brand">Sem {semester.number}</Badge></div>
                <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">{sessionName(semester.academic_session_id)}</span>
                <Badge tone={semester.is_active ? "green" : "neutral"}>
                  {semester.is_active ? "Active" : "Inactive"}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyCard
          icon={Layers3}
          title="No semesters configured"
          description="Create semesters to map students into the right academic period."
          action={<Button onClick={onAdd}><Plus className="h-4 w-4" /> New semester</Button>}
        />
      )}
    </PanelShell>
  );
}

// ── Forms ────────────────────────────────────────────────────────────────────

function DepartmentForm({ onDone }: { onDone: () => void }) {
  const { success, error: toastError } = useToast();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !code.trim()) {
      toastError("Missing details", "Department name and code are required.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/admin/departments", {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
      });
      success("Department created", `${name.trim()} is ready for courses and staff.`);
      onDone();
    } catch (error) {
      toastError("Could not create department", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1.4fr_100px]">
        <Field label="Department name">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Computer Science & Engineering" />
        </Field>
        <Field label="Code">
          <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="CSE" maxLength={20} />
        </Field>
      </div>
      <Field label="Description" hint="Optional — a short summary of the department.">
        <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="AI, systems, theory and software engineering." />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}><Plus className="h-4 w-4" /> Create department</Button>
      </div>
    </form>
  );
}

function CourseForm({ departments, onDone }: { departments: Department[]; onDone: () => void }) {
  const { success, error: toastError } = useToast();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [level, setLevel] = useState(DEGREE_LEVELS[0]);
  const [departmentId, setDepartmentId] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !code.trim()) {
      toastError("Missing details", "Course name and code are required.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/admin/courses", {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        degree_level: level,
        department_id: departmentId ? Number(departmentId) : null,
      });
      success("Course created", `${name.trim()} was added to the catalog.`);
      onDone();
    } catch (error) {
      toastError("Could not create course", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Course name">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="B.Tech Computer Science" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Course code">
          <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="BTECH-CSE" maxLength={30} />
        </Field>
        <Field label="Degree level">
          <Select value={level} onChange={(event) => setLevel(event.target.value)}>
            {DEGREE_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Department" hint="Optional — courses can be reassigned later.">
        <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
          <option value="">Unassigned</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>{department.name} ({department.code})</option>
          ))}
        </Select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}><Plus className="h-4 w-4" /> Create course</Button>
      </div>
    </form>
  );
}

function SessionForm({ onDone }: { onDone: () => void }) {
  const { success, error: toastError } = useToast();
  const now = new Date().getFullYear();
  const [name, setName] = useState(`${now}-${String((now + 1) % 100).padStart(2, "0")}`);
  const [startYear, setStartYear] = useState(String(now));
  const [endYear, setEndYear] = useState(String(now + 1));
  const [isCurrent, setIsCurrent] = useState(true);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const start = Number(startYear);
    const end = Number(endYear);
    if (!name.trim() || !Number.isInteger(start) || !Number.isInteger(end) || end <= start) {
      toastError("Check the dates", "Provide a name and an end year later than the start year.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/admin/sessions", {
        name: name.trim(),
        start_year: start,
        end_year: end,
        is_current: isCurrent,
      });
      success("Session created", `${name.trim()} is now part of the academic calendar.`);
      onDone();
    } catch (error) {
      toastError("Could not create session", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Session name">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="2026-27" maxLength={80} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start year">
          <Input type="number" value={startYear} onChange={(event) => setStartYear(event.target.value)} min={2000} max={2100} />
        </Field>
        <Field label="End year">
          <Input type="number" value={endYear} onChange={(event) => setEndYear(event.target.value)} min={2000} max={2100} />
        </Field>
      </div>
      <div className="rounded-2xl border border-ink-100 p-3.5 dark:border-white/[0.06]">
        <Switch checked={isCurrent} onChange={setIsCurrent} label="Mark as the current academic session" />
        <p className="mt-1.5 text-[11px] text-ink-400">Any previous current session will be archived automatically.</p>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}><Plus className="h-4 w-4" /> Create session</Button>
      </div>
    </form>
  );
}

function SemesterForm({ sessions, onDone }: { sessions: AcademicSession[]; onDone: () => void }) {
  const { success, error: toastError } = useToast();
  const [name, setName] = useState("");
  const [number, setNumber] = useState("1");
  const [sessionId, setSessionId] = useState(
    String(sessions.find((session) => session.is_current)?.id || sessions[0]?.id || ""),
  );
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(number);
    if (!name.trim() || !Number.isInteger(value) || value < 1) {
      toastError("Missing details", "Semester name and a positive number are required.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/admin/semesters", {
        name: name.trim(),
        number: value,
        academic_session_id: sessionId ? Number(sessionId) : null,
        is_active: isActive,
      });
      success("Semester created", `${name.trim()} was added to the calendar.`);
      onDone();
    } catch (error) {
      toastError("Could not create semester", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_110px]">
        <Field label="Semester name">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Semester 1" maxLength={80} />
        </Field>
        <Field label="Number">
          <Input type="number" min={1} max={12} value={number} onChange={(event) => setNumber(event.target.value)} />
        </Field>
      </div>
      <Field label="Academic session">
        <Select value={sessionId} onChange={(event) => setSessionId(event.target.value)}>
          <option value="">No session</option>
          {sessions.map((session) => (
            <option key={session.id} value={session.id}>
              {session.name}{session.is_current ? " (current)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <div className="rounded-2xl border border-ink-100 p-3.5 dark:border-white/[0.06]">
        <Switch checked={isActive} onChange={setIsActive} label="Semester is active" />
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={saving}><Plus className="h-4 w-4" /> Create semester</Button>
      </div>
    </form>
  );
}
