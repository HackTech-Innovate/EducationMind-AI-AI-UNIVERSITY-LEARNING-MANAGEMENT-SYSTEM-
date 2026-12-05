import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  ClipboardList,
  ClipboardCheck,
  FileCheck2,
  Plus,
  Send,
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
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { EmptyCard, ErrorState, StatCard } from "@/components/common";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatDateTime, scoreTone } from "@/lib/utils";
import type { Assignment, AssignmentSubmissions, Subject, TeacherSubmission } from "@/types";

function defaultDue() {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  date.setHours(17, 0, 0, 0);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
}

export default function TeacherAssignments() {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [grading, setGrading] = useState<TeacherSubmission | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    subject_id: "",
    title: "",
    description: "",
    due_date: defaultDue(),
    max_marks: "10",
  });
  const [gradeForm, setGradeForm] = useState({ marks: "", feedback: "" });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const assignments = useQuery({
    queryKey: ["teacher-assignments"],
    queryFn: () => api.get<Assignment[]>("/teacher/assignments"),
  });

  const submissions = useQuery({
    queryKey: ["teacher-submissions", selected?.id],
    queryFn: () => api.get<AssignmentSubmissions>(`/teacher/assignments/${selected!.id}/submissions`),
    enabled: Boolean(selected),
  });

  useEffect(() => {
    if (grading) {
      setGradeForm({ marks: grading.marks != null ? String(grading.marks) : "", feedback: grading.feedback || "" });
    }
  }, [grading]);

  const list = assignments.data || [];
  const totalSubmissions = list.reduce((sum, item) => sum + item.submission_count, 0);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.subject_id || !form.title.trim() || !form.due_date) {
      toastError("Complete the form", "Choose a subject, add a title and a due date.");
      return;
    }
    setSaving(true);
    try {
      await api.post<Assignment>("/teacher/assignments", {
        subject_id: Number(form.subject_id),
        title: form.title.trim(),
        description: form.description.trim(),
        due_date: new Date(form.due_date).toISOString(),
        max_marks: Number(form.max_marks),
      });
      success("Assignment created", "Enrolled students have been notified.");
      queryClient.invalidateQueries({ queryKey: ["teacher-assignments"] });
      setCreateOpen(false);
      setForm({ subject_id: form.subject_id, title: "", description: "", due_date: defaultDue(), max_marks: "10" });
    } catch (error) {
      toastError("Could not create assignment", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const grade = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!grading || !selected) return;
    const marks = Number(gradeForm.marks);
    if (!Number.isFinite(marks) || marks < 0 || marks > selected.max_marks) {
      toastError("Invalid marks", `Enter a score between 0 and ${selected.max_marks}.`);
      return;
    }
    setSaving(true);
    try {
      await api.post(`/teacher/assignments/submissions/${grading.id}/grade`, {
        marks,
        feedback: gradeForm.feedback.trim() || null,
      });
      success("Marks published", `${grading.student_name} has been notified.`);
      queryClient.invalidateQueries({ queryKey: ["teacher-submissions", selected.id] });
      queryClient.invalidateQueries({ queryKey: ["teacher-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["teacher-dashboard"] });
      setGrading(null);
    } catch (error) {
      toastError("Could not publish marks", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const subjectName = useMemo(() => {
    const map = new Map<number, string>();
    (subjects.data || []).forEach((subject) => map.set(subject.id, subject.name));
    return map;
  }, [subjects.data]);

  return (
    <div>
      <PageHeader
        eyebrow="Coursework"
        title="Assignments"
        description="Create work, track submissions and publish marks with feedback."
        actions={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create assignment</Button>}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Assignments" value={list.length} icon={ClipboardList} tone="brand" hint="Across your classes" loading={assignments.isLoading} />
        <StatCard label="Submissions" value={totalSubmissions} icon={Send} tone="sky" hint="Received from students" loading={assignments.isLoading} />
        <StatCard label="To grade" value={submissions.data?.submissions.filter((item) => item.marks == null).length ?? "—"} icon={ClipboardCheck} tone="amber" hint="In the open assignment" loading={submissions.isLoading} />
        <StatCard label="Classes" value={subjects.data?.length ?? "—"} icon={Users} tone="green" hint="Subjects you teach" loading={subjects.isLoading} />
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>Assignment list</CardTitle>
            <CardDescription>Click an assignment to review submissions and grade them.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {assignments.isError ? (
            <ErrorState error={assignments.error} onRetry={() => assignments.refetch()} />
          ) : assignments.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((index) => <Skeleton key={index} className="h-20 w-full rounded-2xl" />)}
            </div>
          ) : list.length ? (
            <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
              <div className="hidden grid-cols-[1fr_140px_110px_110px_110px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] md:grid">
                <span>Assignment</span>
                <span>Subject</span>
                <span>Due</span>
                <span>Submitted</span>
                <span className="text-right">Action</span>
              </div>
              <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
                {list.map((assignment) => {
                  const overdue = new Date(assignment.due_date).getTime() < Date.now();
                  return (
                    <div key={assignment.id} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[1fr_140px_110px_110px_110px] md:items-center md:gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-ink-800 dark:text-white">{assignment.title}</p>
                        <p className="mt-0.5 line-clamp-1 text-[10px] text-ink-400">{assignment.description || "No description"}</p>
                      </div>
                      <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">{assignment.subject_name || subjectName.get(assignment.subject_id)}</span>
                      <div>
                        <Badge tone={overdue ? "rose" : "neutral"}>{formatDateTime(assignment.due_date)}</Badge>
                      </div>
                      <span className="text-[11px] text-ink-400">{assignment.submission_count} / {assignment.max_marks} marks</span>
                      <div className="flex justify-end">
                        <Button size="sm" variant="outline" onClick={() => setSelected(assignment)}>
                          <FileCheck2 className="h-3.5 w-3.5" /> Submissions
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <EmptyCard
              icon={ClipboardList}
              title="No assignments yet"
              description="Create your first assignment to collect and grade student submissions."
              action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create assignment</Button>}
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create an assignment"
        description="All students enrolled in the subject will be notified immediately."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={create} loading={saving}><Plus className="h-4 w-4" /> Create assignment</Button>
          </>
        }
      >
        <form onSubmit={create} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject">
              <Select value={form.subject_id} onChange={(event) => setForm({ ...form, subject_id: event.target.value })}>
                <option value="">Choose a subject</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Maximum marks">
              <Input type="number" min={1} max={200} value={form.max_marks} onChange={(event) => setForm({ ...form, max_marks: event.target.value })} />
            </Field>
          </div>
          <Field label="Title">
            <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Unit 3 problem set" />
          </Field>
          <Field label="Description / instructions">
            <Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Explain the requirements and submission format…" />
          </Field>
          <Field label="Due date & time">
            <Input type="datetime-local" value={form.due_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(selected)}
        onClose={() => { setSelected(null); setGrading(null); }}
        title={selected ? `Submissions — ${selected.title}` : "Submissions"}
        description={selected ? `${selected.submission_count} submitted • ${selected.max_marks} marks • due ${formatDateTime(selected.due_date)}` : undefined}
        size="xl"
      >
        {submissions.isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((index) => <Skeleton key={index} className="h-24 w-full rounded-2xl" />)}
          </div>
        ) : submissions.data?.submissions.length ? (
          <div className="space-y-2.5">
            {submissions.data.submissions.map((submission) => (
              <div key={submission.id} className="rounded-2xl border border-ink-100 p-4 dark:border-white/[0.06]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-bold text-ink-800 dark:text-white">{submission.student_name}</p>
                      <Badge tone={submission.marks != null ? "green" : "amber"}>
                        {submission.marks != null ? `Graded ${submission.marks}/${selected?.max_marks}` : "Awaiting grade"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[10px] text-ink-400">Submitted {formatDateTime(submission.submitted_at)}</p>
                  </div>
                  <Button size="sm" variant={submission.marks != null ? "outline" : "default"} onClick={() => setGrading(submission)}>
                    {submission.marks != null ? "Update grade" : "Grade submission"}
                  </Button>
                </div>
                <div className="mt-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-ink-50/70 p-3 text-[11px] leading-relaxed text-ink-600 dark:bg-white/[0.03] dark:text-ink-300">
                  {submission.content || "Empty submission"}
                </div>
                {submission.feedback && (
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-500 dark:text-ink-300">
                    <span className="font-semibold">Feedback:</span> {submission.feedback}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyCard
            icon={CalendarClock}
            title="No submissions yet"
            description="Students will appear here once they submit this assignment."
          />
        )}
      </Dialog>

      <Dialog
        open={Boolean(grading)}
        onClose={() => setGrading(null)}
        title={grading ? `Grade ${grading.student_name}` : "Grade submission"}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setGrading(null)} disabled={saving}>Cancel</Button>
            <Button onClick={grade} loading={saving}><Send className="h-4 w-4" /> Publish marks</Button>
          </>
        }
      >
        <form onSubmit={grade} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-ink-50 px-3.5 py-2.5 text-xs dark:bg-white/[0.04]">
            <span className="text-ink-500 dark:text-ink-300">Maximum marks</span>
            <span className="font-bold text-ink-900 dark:text-white">{selected?.max_marks}</span>
          </div>
          <Field label="Marks awarded">
            <Input type="number" min={0} max={selected?.max_marks} step={0.5} value={gradeForm.marks} onChange={(event) => setGradeForm({ ...gradeForm, marks: event.target.value })} />
          </Field>
          <Field label="Feedback (optional)">
            <Textarea value={gradeForm.feedback} onChange={(event) => setGradeForm({ ...gradeForm, feedback: event.target.value })} placeholder="Well structured. Add a worked example next time." className="min-h-[90px]" />
          </Field>
          {gradeForm.marks && selected && (
            <p className={cn("text-center font-display text-lg font-extrabold", scoreTone((Number(gradeForm.marks) / selected.max_marks) * 100))}>
              {Math.round((Number(gradeForm.marks) / selected.max_marks) * 100)}%
            </p>
          )}
        </form>
      </Dialog>
    </div>
  );
}
