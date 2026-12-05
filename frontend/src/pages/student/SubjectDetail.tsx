import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  FileQuestion,
  FileText,
  GraduationCap,
  Layers,
  Library,
  MessageSquareText,
  NotebookPen,
  Plus,
  Sparkles,
  Trash2,
  Upload,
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
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  PageHeader,
  Progress,
  Tabs,
  Textarea,
} from "@/components/ui";
import { AiNotice, EmptyCard, ErrorState, LoadingBlock, ScorePill } from "@/components/common";
import { DocumentTable, UploadDialog } from "@/components/documents";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accentFor, cn, formatDate } from "@/lib/utils";
import type { Dashboard, Health, StudyDocument, Subject } from "@/types";

export default function SubjectDetail() {
  const { subjectId: subjectParam } = useParams();
  const parsedId = Number(subjectParam);
  const subjectId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : NaN;
  const validSubjectId = Number.isFinite(subjectId);
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("syllabus");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const [unitToDelete, setUnitToDelete] = useState<number | null>(null);
  const [savingUnit, setSavingUnit] = useState(false);
  const [unitError, setUnitError] = useState("");
  const [unitForm, setUnitForm] = useState({
    number: "1",
    title: "",
    description: "",
    topics: "",
    estimated_hours: "6",
  });

  // Show the card from the subjects list instantly while the detail request runs.
  const cachedSubject = useMemo(() => {
    const direct = queryClient.getQueryData<Subject>(["subject", subjectId]);
    if (direct) return direct;
    const lists = queryClient.getQueriesData<Subject[]>({ queryKey: ["subjects"] });
    for (const [, rows] of lists) {
      const match = rows?.find((row) => row.id === subjectId);
      if (match) return match;
    }
    return undefined;
  }, [queryClient, subjectId]);

  const subject = useQuery({
    queryKey: ["subject", subjectId],
    queryFn: () => api.get<Subject>(`/subjects/${subjectId}`),
    enabled: validSubjectId,
    placeholderData: cachedSubject,
    staleTime: 60_000,
  });

  const documents = useQuery({
    queryKey: ["documents", "subject", subjectId],
    queryFn: () => api.get<StudyDocument[]>("/documents", { subject_id: subjectId }),
    enabled: validSubjectId,
    refetchInterval: (query) =>
      (query.state.data as StudyDocument[] | undefined)?.some((doc) => doc.status === "processing") ? 3000 : false,
  });

  const dashboard = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: () => api.get<Dashboard>("/analytics/dashboard"),
    enabled: user?.role === "student",
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const progress = useMemo(
    () => dashboard.data?.subjects.find((row) => row.subject_id === subjectId),
    [dashboard.data, subjectId],
  );

  const data = subject.data;
  const accent = accentFor(data?.color);
  const canManage =
    Boolean(data) && (user?.role === "admin" || user?.role === "teacher" || data?.created_by === user?.id);

  const addUnit = async (event: React.FormEvent) => {
    event.preventDefault();
    setUnitError("");
    if (unitForm.title.trim().length < 2) {
      setUnitError("A unit title is required.");
      return;
    }
    setSavingUnit(true);
    try {
      await api.post(`/subjects/${subjectId}/units`, {
        number: Number(unitForm.number) || 1,
        title: unitForm.title.trim(),
        description: unitForm.description.trim() || null,
        topics: unitForm.topics
          .split(",")
          .map((topic) => topic.trim())
          .filter(Boolean),
        estimated_hours: Number(unitForm.estimated_hours) || 6,
      });
      success("Unit added", "The syllabus has been updated.");
      queryClient.invalidateQueries({ queryKey: ["subject", subjectId] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      setUnitOpen(false);
      setUnitForm({ number: "1", title: "", description: "", topics: "", estimated_hours: "6" });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not add the unit.";
      setUnitError(message);
      toastError("Unit not saved", message);
    } finally {
      setSavingUnit(false);
    }
  };

  const deleteUnit = async () => {
    if (!unitToDelete) return;
    setSavingUnit(true);
    try {
      await api.delete(`/subjects/${subjectId}/units/${unitToDelete}`);
      success("Unit removed");
      queryClient.invalidateQueries({ queryKey: ["subject", subjectId] });
      queryClient.invalidateQueries({ queryKey: ["subjects"] });
      setUnitToDelete(null);
    } catch (error) {
      toastError("Could not delete unit", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSavingUnit(false);
    }
  };

  const nextUnitNumber = (data?.units.length || 0) + 1;

  if (!validSubjectId) {
    return (
      <>
        <PageHeader title="Subject" />
        <ErrorState
          error={new Error("This subject link is invalid. Open a subject from your subject list.")}
        />
      </>
    );
  }

  if (subject.isError && !data) {
    return (
      <>
        <PageHeader title="Subject" />
        <ErrorState error={subject.error} onRetry={() => subject.refetch()} />
      </>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <LoadingBlock rows={3} />
        <LoadingBlock rows={5} />
      </div>
    );
  }

  return (
    <div>
      <Link
        to="/subjects"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-400 transition hover:text-brand-600 dark:hover:text-brand-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to subjects
      </Link>

      <Card className="relative overflow-hidden">
        <div className={cn("absolute inset-x-0 top-0 h-1.5", accent.bar)} />
        <div className={cn("pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-60 blur-2xl", accent.bg)} />
        <CardContent className="relative p-6 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl", accent.bg, accent.text)}>
                <BookOpen className="h-7 w-7" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="brand">{data.code}</Badge>
                  <Badge tone="neutral">Semester {data.semester}</Badge>
                  <Badge tone="neutral">{data.credits} credits</Badge>
                </div>
                <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink-950 dark:text-white sm:text-3xl">
                  {data.name}
                </h1>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-500 dark:text-ink-300">
                  {data.description || "No description has been added for this subject yet."}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-ink-400">
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="h-3.5 w-3.5" />
                    {data.teacher ? data.teacher.full_name : "No teacher assigned"}
                  </span>
                  <span className="inline-flex items-center gap-1.5"><Layers className="h-3.5 w-3.5" /> {data.units.length} units</span>
                  <span className="inline-flex items-center gap-1.5"><Library className="h-3.5 w-3.5" /> {data.material_count} materials</span>
                  <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {data.student_count} students</span>
                  <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" /> Active</span>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="outline" onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" /> Upload material
              </Button>
              <Link to={`/notes?subject=${subjectId}`}>
                <Button>
                  <Sparkles className="h-4 w-4" /> Generate notes
                </Button>
              </Link>
            </div>
          </div>

          {user?.role === "student" && progress && (
            <div className="mt-6 rounded-2xl border border-ink-100 bg-ink-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">Your progress</p>
                  <p className="mt-1 text-xs text-ink-500 dark:text-ink-300">
                    {progress.materials} materials • {progress.completed_tasks} completed tasks • {progress.assessments} assessments
                  </p>
                </div>
                <div className="text-right">
                  <ScorePill score={progress.performance} />
                  <p className="text-[10px] text-ink-400">Performance</p>
                </div>
              </div>
              <Progress value={progress.progress} barClassName={accent.bar} className="mt-3 h-1.5" />
            </div>
          )}
        </CardContent>
      </Card>

      {health.data && !health.data.ai_configured && (
        <div className="mt-4">
          <AiNotice configured={health.data.ai_configured} />
        </div>
      )}

      <div className="mt-5 flex items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "syllabus", label: "Syllabus", icon: Layers, count: data.units.length },
            { value: "materials", label: "Materials", icon: Library, count: documents.data?.length },
            { value: "tools", label: "AI tools", icon: Sparkles },
          ]}
        />
        {tab === "syllabus" && canManage && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setUnitForm((previous) => ({ ...previous, number: String(nextUnitNumber) }));
              setUnitOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add unit
          </Button>
        )}
      </div>

      {tab === "syllabus" && (
        <div className="mt-4">
          {data.units.length ? (
            <div className="space-y-3">
              {data.units
                .slice()
                .sort((a, b) => a.number - b.number)
                .map((unit) => (
                  <Card key={unit.id} className="p-5">
                    <div className="flex items-start gap-4">
                      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold", accent.bg, accent.text)}>
                        {unit.number}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display text-sm font-bold text-ink-900 dark:text-white">{unit.title}</h3>
                            <p className="mt-0.5 text-[11px] text-ink-400">{unit.estimated_hours} estimated hours</p>
                          </div>
                          {canManage && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              onClick={() => setUnitToDelete(unit.id)}
                              aria-label="Delete unit"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        {unit.description && (
                          <p className="mt-2 text-xs leading-relaxed text-ink-500 dark:text-ink-300">{unit.description}</p>
                        )}
                        {unit.topics.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {unit.topics.map((topic) => (
                              <span
                                key={topic}
                                className="rounded-full bg-ink-100 px-2.5 py-1 text-[10px] font-medium text-ink-600 dark:bg-white/10 dark:text-ink-300"
                              >
                                {topic}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link to={`/notes?subject=${subjectId}&unit=${unit.id}`}>
                            <Button variant="outline" size="sm"><NotebookPen className="h-3.5 w-3.5" /> Notes</Button>
                          </Link>
                          <Link to={`/exams?subject=${subjectId}&unit=${unit.id}`}>
                            <Button variant="outline" size="sm"><FileQuestion className="h-3.5 w-3.5" /> Quiz</Button>
                          </Link>
                          <Link to={`/tutor?subject=${subjectId}`}>
                            <Button variant="outline" size="sm"><MessageSquareText className="h-3.5 w-3.5" /> Ask tutor</Button>
                          </Link>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
            </div>
          ) : (
            <EmptyCard
              icon={Layers}
              title="No syllabus units yet"
              description={
                canManage
                  ? "Add units and topics so AI notes, papers and vivas are grounded in the right syllabus."
                  : "Your teacher has not published the syllabus for this subject yet."
              }
              action={
                canManage ? (
                  <Button size="sm" onClick={() => setUnitOpen(true)}><Plus className="h-3.5 w-3.5" /> Add first unit</Button>
                ) : undefined
              }
            />
          )}
        </div>
      )}

      {tab === "materials" && (
        <div className="mt-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Subject material</CardTitle>
                <CardDescription>
                  {canManage
                    ? "Shared material is visible to enrolled students. Personal uploads stay private."
                    : "Your own uploads and material shared by your teacher."}
                </CardDescription>
              </div>
              <Button size="sm" onClick={() => setUploadOpen(true)}>
                <Upload className="h-3.5 w-3.5" /> Upload
              </Button>
            </CardHeader>
            <CardContent>
              <DocumentTable
                documents={documents.data || []}
                loading={documents.isLoading}
                onChanged={() => {
                  subject.refetch();
                  documents.refetch();
                }}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "tools" && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[
            {
              icon: NotebookPen,
              title: "AI notes",
              detail: "Turn this subject or a single unit into detailed, exam-oriented or revision notes.",
              to: `/notes?subject=${subjectId}`,
              action: "Generate notes",
            },
            {
              icon: MessageSquareText,
              title: "AI tutor",
              detail: "Ask questions grounded in this subject's material, with citations and strict mode.",
              to: `/tutor?subject=${subjectId}`,
              action: "Start a conversation",
            },
            {
              icon: FileQuestion,
              title: "Question papers",
              detail: "Create blueprint-matched papers or short practice quizzes with answer keys.",
              to: `/exams?subject=${subjectId}`,
              action: "Open exams",
            },
            {
              icon: GraduationCap,
              title: "Viva examiner",
              detail: "Practise spoken-style answers and receive marks, missing points and a report.",
              to: `/viva?subject=${subjectId}`,
              action: "Start a viva",
            },
            {
              icon: FileText,
              title: "Answer evaluation",
              detail: "Submit descriptive answers and get criterion-level feedback, reviewed by your teacher.",
              to: `/evaluation?subject=${subjectId}`,
              action: "Evaluate an answer",
            },
            {
              icon: CalendarClock,
              title: "Study planner",
              detail: "Build a revision schedule around your exam date, priorities and available hours.",
              to: "/planner",
              action: "Plan your revision",
            },
          ].map((tool) => (
            <Card key={tool.title} className="group flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-soft">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                <tool.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-ink-900 dark:text-white">{tool.title}</h3>
              <p className="mt-1 flex-1 text-xs leading-relaxed text-ink-400">{tool.detail}</p>
              <Link to={tool.to} className="mt-4">
                <Button variant="ghost" size="sm" className="px-0 text-brand-600 hover:bg-transparent dark:text-brand-300">
                  {tool.action} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </Card>
          ))}
        </div>
      )}

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        subjects={[data]}
        defaultSubjectId={data.id}
        onUploaded={() => {
          documents.refetch();
          subject.refetch();
        }}
      />

      <Dialog
        open={unitOpen}
        onClose={() => setUnitOpen(false)}
        title="Add a syllabus unit"
        description="Units and topics guide AI notes, question papers and viva questions."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setUnitOpen(false)} disabled={savingUnit}>Cancel</Button>
            <Button onClick={addUnit} loading={savingUnit}><Plus className="h-4 w-4" /> Add unit</Button>
          </>
        }
      >
        <form onSubmit={addUnit} className="space-y-4">
          {unitError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
              {unitError}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-[100px_1fr]">
            <Field label="Unit no.">
              <Input
                type="number"
                min={1}
                value={unitForm.number}
                onChange={(event) => setUnitForm({ ...unitForm, number: event.target.value })}
              />
            </Field>
            <Field label="Unit title">
              <Input
                required
                value={unitForm.title}
                onChange={(event) => setUnitForm({ ...unitForm, title: event.target.value })}
                placeholder="Graphs and traversals"
              />
            </Field>
          </div>
          <Field label="Description">
            <Textarea
              value={unitForm.description}
              onChange={(event) => setUnitForm({ ...unitForm, description: event.target.value })}
              placeholder="What is covered in this unit?"
              className="min-h-[80px]"
            />
          </Field>
          <Field label="Topics" hint="Separate topics with commas.">
            <Input
              value={unitForm.topics}
              onChange={(event) => setUnitForm({ ...unitForm, topics: event.target.value })}
              placeholder="BFS, DFS, topological sort, shortest paths"
            />
          </Field>
          <Field label="Estimated hours">
            <Input
              type="number"
              min={1}
              max={100}
              value={unitForm.estimated_hours}
              onChange={(event) => setUnitForm({ ...unitForm, estimated_hours: event.target.value })}
            />
          </Field>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(unitToDelete)}
        onClose={() => setUnitToDelete(null)}
        onConfirm={deleteUnit}
        title="Delete this unit?"
        description="The unit and its topics will be removed from the syllabus. Existing notes and papers are not deleted."
        loading={savingUnit}
        confirmLabel="Delete unit"
      />
    </div>
  );
}
