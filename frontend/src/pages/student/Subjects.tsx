import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Compass,
  GraduationCap,
  Layers,
  Library,
  Plus,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Progress,
  Select,
  Tabs,
  Textarea,
} from "@/components/ui";
import { EmptyCard, ErrorState, LoadingBlock, ScorePill } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accentFor, cn } from "@/lib/utils";
import type { Dashboard, Subject } from "@/types";

const COLORS = ["navy", "gold", "emerald", "teal", "blue", "violet", "rose"];

export default function Subjects() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("mine");
  const [search, setSearch] = useState(params.get("q") || "");
  const [semester, setSemester] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    name: "",
    code: "",
    description: "",
    semester: "1",
    credits: "4",
    color: "navy",
  });

  const subjects = useQuery({
    queryKey: ["subjects", search, semester],
    queryFn: () =>
      api.get<Subject[]>("/subjects", {
        search: search || undefined,
        semester: semester || undefined,
      }),
  });

  const available = useQuery({
    queryKey: ["available-subjects"],
    queryFn: () => api.get<Subject[]>("/subjects/available"),
    enabled: user?.role === "student" && tab === "discover",
  });

  const dashboard = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: () => api.get<Dashboard>("/analytics/dashboard"),
    enabled: user?.role === "student",
  });

  const progressMap = useMemo(() => {
    const map = new Map<number, { performance: number | null; progress: number }>();
    (dashboard.data?.subjects || []).forEach((row) => {
      map.set(row.subject_id, { performance: row.performance, progress: row.progress });
    });
    return map;
  }, [dashboard.data]);

  const enroll = useMutation({
    mutationFn: (subjectId: number) => api.post(`/subjects/${subjectId}/enroll`),
    onSuccess: () => {
      success("Enrolled", "The subject is now in your workspace.");
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      queryClient.invalidateQueries({ queryKey: ["available-subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      setTab("mine");
    },
    onError: (error) => toastError("Could not enroll", error instanceof ApiError ? error.message : undefined),
  });

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (form.name.trim().length < 2 || form.code.trim().length < 2) {
      setFormError("A subject name and a code of at least 2 characters are required.");
      return;
    }
    setCreating(true);
    try {
      const subject = await api.post<Subject>("/subjects", {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        description: form.description.trim() || null,
        semester: Number(form.semester),
        credits: Number(form.credits),
        color: form.color,
      });
      success("Subject created", `${subject.code} is ready for material and syllabus.`);
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      setCreateOpen(false);
      setForm({ name: "", code: "", description: "", semester: "1", credits: "4", color: "navy" });
      navigate(`/subjects/${subject.id}`);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not create the subject.";
      setFormError(message);
      toastError("Create failed", message);
    } finally {
      setCreating(false);
    }
  };

  const list = tab === "discover" ? available.data || [] : subjects.data || [];
  const loading = tab === "discover" ? available.isLoading : subjects.isLoading;
  const failed = tab === "discover" ? available.isError : subjects.isError;
  const error = tab === "discover" ? available.error : subjects.error;

  const canCreate = user?.role !== "admin";

  const prefetchSubject = (subjectId: number) => {
    void queryClient.prefetchQuery({
      queryKey: ["subject", subjectId],
      queryFn: () => api.get<Subject>(`/subjects/${subjectId}`),
      staleTime: 60_000,
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow={user?.role === "teacher" ? "Faculty" : user?.role === "admin" ? "Platform" : "Learning"}
        title={user?.role === "teacher" ? "My classes" : user?.role === "admin" ? "All subjects" : "My subjects"}
        description={
          user?.role === "student"
            ? "Everything you're enrolled in, plus electives you can join."
            : user?.role === "teacher"
              ? "The courses you teach, their syllabus and material."
              : "Browse every active subject across the institution."
        }
        actions={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> New subject
            </Button>
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {user?.role === "student" ? (
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: "mine", label: "Enrolled subjects", icon: BookOpen, count: subjects.data?.length },
              { value: "discover", label: "Discover electives", icon: Compass },
            ]}
          />
        ) : (
          <div />
        )}
        <div className="flex flex-1 flex-col gap-2 sm:flex-row lg:max-w-lg lg:justify-end">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                const next = new URLSearchParams(params);
                if (event.target.value) next.set("q", event.target.value);
                else next.delete("q");
                setParams(next, { replace: true });
              }}
              placeholder="Search by name or code"
              className="pl-10"
            />
          </div>
          <Select value={semester} onChange={(event) => setSemester(event.target.value)} className="sm:w-44">
            <option value="">All semesters</option>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>Semester {value}</option>
            ))}
          </Select>
        </div>
      </div>

      {failed ? (
        <ErrorState
          error={error}
          onRetry={() => (tab === "discover" ? available.refetch() : subjects.refetch())}
        />
      ) : loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((index) => <LoadingBlock key={index} rows={3} />)}
        </div>
      ) : list.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((subject) => {
            const accent = accentFor(subject.color);
            const progress = progressMap.get(subject.id);
            return (
              <Card key={subject.id} className="group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-soft">
                <div className={cn("h-2 w-full", accent.bar)} />
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl", accent.bg, accent.text)}>
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <Badge tone="neutral">Sem {subject.semester}</Badge>
                  </div>
                  <div className="mt-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">{subject.code}</p>
                    <h3 className="mt-1 font-display text-base font-bold text-ink-900 dark:text-white">{subject.name}</h3>
                    <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-ink-400">
                      {subject.description || "No description provided yet."}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-ink-400">
                    <span className="inline-flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> {subject.units.length} units</span>
                    <span className="inline-flex items-center gap-1"><Library className="h-3.5 w-3.5" /> {subject.material_count} files</span>
                    <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {subject.student_count}</span>
                  </div>

                  {user?.role === "student" && progress && (
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Progress</span>
                        <ScorePill score={progress.performance} />
                      </div>
                      <Progress value={progress.progress} barClassName={accent.bar} className="h-1.5" />
                    </div>
                  )}

                  <div className="mt-auto flex items-center gap-2 pt-5">
                    {tab === "discover" ? (
                      <Button
                        className="w-full"
                        size="sm"
                        onClick={() => enroll.mutate(subject.id)}
                        loading={enroll.isPending && enroll.variables === subject.id}
                      >
                        <Plus className="h-3.5 w-3.5" /> Enroll in subject
                      </Button>
                    ) : (
                      <Link
                        to={`/subjects/${subject.id}`}
                        className="w-full"
                        onMouseEnter={() => prefetchSubject(subject.id)}
                        onFocus={() => prefetchSubject(subject.id)}
                      >
                        <Button variant="outline" className="w-full" size="sm">
                          Open subject
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : tab === "discover" ? (
        <EmptyCard
          icon={Compass}
          title="No electives to discover"
          description="You're enrolled in every subject available for your course right now. Create a custom subject if you're studying something specific."
          action={canCreate ? <Button size="sm" onClick={() => setCreateOpen(true)}>Create a subject</Button> : undefined}
        />
      ) : (
        <EmptyCard
          icon={BookOpen}
          title={user?.role === "teacher" ? "You don't teach any subjects yet" : "You're not enrolled in any subjects"}
          description={
            user?.role === "teacher"
              ? "Create a class to start uploading syllabus, material and assignments."
              : "Discover electives or create a personal subject to begin."
          }
          action={
            user?.role === "student" ? (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setTab("discover")}>Discover electives</Button>
                <Button size="sm" onClick={() => setCreateOpen(true)}>Create subject</Button>
              </div>
            ) : canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>Create a subject</Button>
            ) : undefined
          }
        />
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a subject"
        description={
          user?.role === "teacher"
            ? "You'll be assigned as the teacher for this class."
            : "You'll be enrolled automatically and can start adding material."
        }
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>Cancel</Button>
            <Button onClick={create} loading={creating}>
              <Sparkles className="h-4 w-4" /> Create subject
            </Button>
          </>
        }
      >
        <form onSubmit={create} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
              {formError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-[1.5fr_1fr]">
            <Field label="Subject name">
              <Input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Data Structures & Algorithms"
              />
            </Field>
            <Field label="Subject code">
              <Input
                required
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
                placeholder="CS201"
              />
            </Field>
          </div>
          <Field label="Description">
            <Textarea
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="What does this course cover?"
              className="min-h-[80px]"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Semester">
              <Select value={form.semester} onChange={(event) => setForm({ ...form, semester: event.target.value })}>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                  <option key={value} value={value}>Semester {value}</option>
                ))}
              </Select>
            </Field>
            <Field label="Credits">
              <Input
                type="number"
                min={1}
                max={30}
                value={form.credits}
                onChange={(event) => setForm({ ...form, credits: event.target.value })}
              />
            </Field>
          </div>
          <Field label="Accent colour">
            <div className="flex flex-wrap gap-2">
              {COLORS.map((color) => {
                const accent = accentFor(color);
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setForm({ ...form, color })}
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-full transition",
                      accent.bg,
                      form.color === color ? "ring-2 ring-brand-500 ring-offset-2 dark:ring-offset-ink-900" : "",
                    )}
                    aria-label={color}
                  >
                    <span className={cn("h-3.5 w-3.5 rounded-full", accent.bar)} />
                  </button>
                );
              })}
            </div>
          </Field>
        </form>
      </Dialog>
    </div>
  );
}
