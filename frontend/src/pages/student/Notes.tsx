import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  FileText,
  Languages,
  NotebookPen,
  PencilLine,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { AiNotice, ErrorState, GeneratingOverlay } from "@/components/common";
import { Markdown } from "@/components/Markdown";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { humanize, noteFormats, cn, formatDateTime } from "@/lib/utils";
import type { Health, Note, StudyDocument, Subject } from "@/types";

const LANGUAGES = ["English", "Hindi", "Spanish", "French", "German", "Arabic", "Portuguese"];
const DETAIL_LEVELS = [
  { value: "brief", label: "Brief — high-yield only" },
  { value: "balanced", label: "Balanced — explanations and examples" },
  { value: "comprehensive", label: "Comprehensive — full coverage" },
];

export default function Notes() {
  const [params, setParams] = useSearchParams();
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const initialSubject = params.get("subject") || "";
  const initialUnit = params.get("unit") || "";
  const [subjectFilter, setSubjectFilter] = useState(initialSubject);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [generateOpen, setGenerateOpen] = useState(Boolean(initialSubject));
  const [editOpen, setEditOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    subject_id: initialSubject,
    unit_id: initialUnit,
    note_format: "detailed",
    detail_level: "balanced",
    language: "English",
    instructions: "",
    document_ids: [] as number[],
  });
  const [editForm, setEditForm] = useState({ title: "", content: "" });
  const [regenHeading, setRegenHeading] = useState("");
  const [regenPrompt, setRegenPrompt] = useState("");

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const notes = useQuery({
    queryKey: ["notes", subjectFilter],
    queryFn: () => api.get<Note[]>("/ai/notes", { subject_id: subjectFilter || undefined }),
  });

  const selected = useQuery({
    queryKey: ["note", selectedId],
    queryFn: () => api.get<Note>(`/ai/notes/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const documents = useQuery({
    queryKey: ["documents", "notes", form.subject_id],
    queryFn: () => api.get<StudyDocument[]>("/documents", { subject_id: form.subject_id, status: "ready" }),
    enabled: Boolean(form.subject_id) && generateOpen,
  });

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
  });

  const selectedSubject = useMemo(
    () => (subjects.data || []).find((subject) => subject.id === Number(form.subject_id)),
    [subjects.data, form.subject_id],
  );

  const filteredNotes = useMemo(() => {
    const list = notes.data || [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((note) => note.title.toLowerCase().includes(term));
  }, [notes.data, search]);

  useEffect(() => {
    if (selectedId && !notes.data?.some((note) => note.id === selectedId) && notes.isFetched) {
      setSelectedId(null);
    }
  }, [notes.data, notes.isFetched, selectedId]);

  useEffect(() => {
    if (!selectedId && filteredNotes.length > 0) setSelectedId(filteredNotes[0].id);
  }, [filteredNotes, selectedId]);

  const chooseSubjectFilter = (value: string) => {
    setSubjectFilter(value);
    const next = new URLSearchParams(params);
    if (value) next.set("subject", value);
    else next.delete("subject");
    setParams(next, { replace: true });
  };

  const generate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.subject_id) {
      toastError("Choose a subject", "Notes are grounded in a subject's syllabus and material.");
      return;
    }
    setSaving(true);
    try {
      const note = await api.post<Note>("/ai/generate-notes", {
        subject_id: Number(form.subject_id),
        unit_id: form.unit_id ? Number(form.unit_id) : null,
        document_ids: form.document_ids,
        note_format: form.note_format,
        detail_level: form.detail_level,
        language: form.language,
        instructions: form.instructions.trim() || null,
      });
      success("Notes generated", `"${note.title}" has been saved to your notes.`);
      queryClient.invalidateQueries({ queryKey: ["notes"] });
      queryClient.invalidateQueries({ queryKey: ["student-dashboard"] });
      setSelectedId(note.id);
      setGenerateOpen(false);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not generate notes.";
      toastError("Notes generation failed", message);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = () => {
    if (!selected.data) return;
    setEditForm({ title: selected.data.title, content: selected.data.content });
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!selected.data) return;
    setSaving(true);
    try {
      await api.patch(`/ai/notes/${selected.data.id}`, editForm);
      success("Note updated");
      queryClient.invalidateQueries({ queryKey: ["note", selected.data.id] });
      queryClient.invalidateQueries({ queryKey: ["notes"] });
      setEditOpen(false);
    } catch (error) {
      toastError("Could not save", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const openRegen = (heading: string) => {
    setRegenHeading(heading);
    setRegenPrompt("");
    setRegenOpen(true);
  };

  const regenerate = async () => {
    if (!selected.data) return;
    setSaving(true);
    try {
      await api.post(`/ai/notes/${selected.data.id}/regenerate-section`, {
        heading: regenHeading,
        instructions: regenPrompt.trim() || null,
      });
      success("Section regenerated", `"${regenHeading}" was rewritten.`);
      queryClient.invalidateQueries({ queryKey: ["note", selected.data.id] });
      queryClient.invalidateQueries({ queryKey: ["notes"] });
      setRegenOpen(false);
    } catch (error) {
      toastError("Regeneration failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!selected.data) return;
    setSaving(true);
    try {
      await api.delete(`/ai/notes/${selected.data.id}`);
      success("Note deleted");
      queryClient.invalidateQueries({ queryKey: ["notes"] });
      setSelectedId(null);
      setDeleteOpen(false);
    } catch (error) {
      toastError("Delete failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const exportNote = async (format: "pdf" | "docx") => {
    if (!selected.data) return;
    try {
      await downloadFile(
        `/ai/notes/${selected.data.id}/export?format=${format}`,
        `${selected.data.title.replace(/[^A-Za-z0-9]+/g, "-")}.${format}`,
      );
      success("Export ready", `Downloaded as ${format.toUpperCase()}.`);
    } catch (error) {
      toastError("Export failed", error instanceof ApiError ? error.message : undefined);
    }
  };

  const note = selected.data;

  return (
    <div>
      <PageHeader
        eyebrow="AI study notes"
        title="Notes"
        description="Generate structured notes from your syllabus and material, then edit, regenerate or export them."
        actions={
          <Button onClick={() => setGenerateOpen(true)}>
            <Sparkles className="h-4 w-4" /> Generate notes
          </Button>
        }
      />

      {health.data && !health.data.ai_configured && (
        <div className="mb-5">
          <AiNotice configured={health.data.ai_configured} title="Notes generation needs Gemini" />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        <Card className="h-max">
          <div className="border-b border-ink-100 p-4 dark:border-white/[0.06]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search your notes"
                className="h-9 pl-9 text-xs"
              />
            </div>
            <Select
              value={subjectFilter}
              onChange={(event) => chooseSubjectFilter(event.target.value)}
              className="mt-2 h-9 text-xs"
            >
              <option value="">All subjects</option>
              {(subjects.data || []).map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
          </div>
          <div className="max-h-[calc(100vh-320px)] overflow-y-auto p-2">
            {notes.isLoading ? (
              <div className="space-y-2 p-2">
                {[1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-16 w-full rounded-xl" />)}
              </div>
            ) : notes.isError ? (
              <div className="p-3"><ErrorState error={notes.error} onRetry={() => notes.refetch()} /></div>
            ) : filteredNotes.length ? (
              filteredNotes.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={cn(
                    "mb-1 flex w-full items-start gap-2.5 rounded-xl p-3 text-left transition",
                    selectedId === item.id
                      ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-500/10 dark:ring-brand-500/20"
                      : "hover:bg-ink-50 dark:hover:bg-white/[0.04]",
                  )}
                >
                  <div className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    selectedId === item.id ? "bg-brand-600 text-white" : "bg-ink-100 text-ink-500 dark:bg-white/10 dark:text-ink-300",
                  )}>
                    <NotebookPen className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-semibold text-ink-800 dark:text-white">{item.title}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">
                      {humanize(item.note_format)} • {formatDateTime(item.updated_at)}
                    </p>
                  </div>
                </button>
              ))
            ) : (
              <div className="px-3 py-10 text-center">
                <NotebookPen className="mx-auto h-7 w-7 text-brand-300" />
                <p className="mt-2 text-xs font-semibold text-ink-600 dark:text-ink-300">No notes yet</p>
                <p className="mt-1 text-[10px] text-ink-400">Generate your first set from any subject.</p>
                <Button size="sm" variant="outline" className="mt-3" onClick={() => setGenerateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> New note
                </Button>
              </div>
            )}
          </div>
        </Card>

        <Card className="relative min-h-[500px]">
          {selected.isLoading ? (
            <div className="space-y-4 p-6">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : note ? (
            <>
              <div className="border-b border-ink-100 p-5 dark:border-white/[0.06] sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand">{humanize(note.note_format)}</Badge>
                      <Badge tone="neutral">{humanize(note.detail_level)}</Badge>
                      <Badge tone="neutral">{note.language}</Badge>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">
                      {note.title}
                    </h2>
                    <p className="mt-1 text-[11px] text-ink-400">
                      Created {formatDateTime(note.created_at)}
                      {note.sources.length ? ` • ${note.sources.length} source passages` : ""}
                      {note.model ? ` • ${note.model}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => exportNote("pdf")}>
                      <Download className="h-3.5 w-3.5" /> PDF
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => exportNote("docx")}>
                      <Download className="h-3.5 w-3.5" /> DOCX
                    </Button>
                    <Button variant="outline" size="icon-sm" onClick={openEdit} aria-label="Edit note">
                      <PencilLine className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={() => setDeleteOpen(true)}
                      aria-label="Delete note"
                      className="text-rose-500 hover:border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                {note.sections.length > 0 ? (
                  <div className="space-y-6">
                    {note.sections.map((section, index) => (
                      <div key={`${section.heading}-${index}`} className="group">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h3 className="font-display text-base font-bold text-ink-900 dark:text-white">
                              {section.heading}
                            </h3>
                            {section.importance && section.importance !== "normal" && (
                              <Badge tone={section.importance === "exam" ? "rose" : "amber"}>
                                {section.importance === "exam" ? "Exam critical" : "Important"}
                              </Badge>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="opacity-0 transition group-hover:opacity-100"
                            onClick={() => openRegen(section.heading)}
                          >
                            <RefreshCw className="h-3 w-3" /> Regenerate
                          </Button>
                        </div>
                        <Markdown content={section.content} />
                        {index < note.sections.length - 1 && <div className="mt-5 h-px bg-ink-100 dark:bg-white/[0.06]" />}
                      </div>
                    ))}
                  </div>
                ) : (
                  <Markdown content={note.content} />
                )}

                {note.sources.length > 0 && (
                  <div className="mt-8 rounded-2xl border border-ink-100 bg-ink-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">
                      <FileText className="h-3.5 w-3.5" /> Source documents
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {note.sources.map((source, index) => (
                        <span
                          key={`${source.document_id}-${index}`}
                          className="inline-flex items-center gap-1 rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[10px] font-medium text-ink-600 dark:border-white/10 dark:bg-white/5 dark:text-ink-300"
                        >
                          {source.filename}
                          {source.page ? ` • p. ${source.page}` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-[560px] items-center justify-center p-6">
              <EmptyState
                icon={NotebookPen}
                title="Select a note to read"
                description="Your generated notes appear here. Pick one from the list or create a new set."
                action={<Button onClick={() => setGenerateOpen(true)}><Sparkles className="h-4 w-4" /> Generate notes</Button>}
              />
            </div>
          )}
          {saving && (
            <GeneratingOverlay
              label={
                regenOpen
                  ? "Regenerating that section"
                  : editOpen
                    ? "Saving your note"
                    : deleteOpen
                      ? "Deleting note"
                      : "Working on your notes"
              }
            />
          )}
        </Card>
      </div>

      <Dialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate AI notes"
        description="Notes are built from the syllabus and the material you choose. A Gemini API key is required."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setGenerateOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={generate} loading={saving}>
              <Sparkles className="h-4 w-4" /> Generate notes
            </Button>
          </>
        }
      >
        <form onSubmit={generate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject">
              <Select
                value={form.subject_id}
                onChange={(event) => setForm({ ...form, subject_id: event.target.value, unit_id: "", document_ids: [] })}
              >
                <option value="">Choose a subject</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Unit">
              <Select
                value={form.unit_id}
                onChange={(event) => setForm({ ...form, unit_id: event.target.value })}
                disabled={!selectedSubject}
              >
                <option value="">Whole subject</option>
                {(selectedSubject?.units || []).map((unit) => (
                  <option key={unit.id} value={unit.id}>Unit {unit.number}: {unit.title}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Note format">
              <Select
                value={form.note_format}
                onChange={(event) => setForm({ ...form, note_format: event.target.value })}
              >
                {noteFormats.map((format) => (
                  <option key={format.value} value={format.value}>{format.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Detail level">
              <Select
                value={form.detail_level}
                onChange={(event) => setForm({ ...form, detail_level: event.target.value })}
              >
                {DETAIL_LEVELS.map((level) => (
                  <option key={level.value} value={level.value}>{level.label}</option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Language">
            <div className="relative">
              <Languages className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Select
                value={form.language}
                onChange={(event) => setForm({ ...form, language: event.target.value })}
                className="pl-9"
              >
                {LANGUAGES.map((language) => (
                  <option key={language} value={language}>{language}</option>
                ))}
              </Select>
            </div>
          </Field>

          {documents.data?.length ? (
            <Field label="Source documents" hint="Leave empty to let EduMind retrieve the most relevant passages automatically.">
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-ink-200 p-2 dark:border-white/10">
                {documents.data.map((document) => {
                  const checked = form.document_ids.includes(document.id);
                  return (
                    <label
                      key={document.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-ink-50 dark:hover:bg-white/5"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm({
                            ...form,
                            document_ids: checked
                              ? form.document_ids.filter((id) => id !== document.id)
                              : [...form.document_ids, document.id],
                          })
                        }
                        className="h-3.5 w-3.5 rounded accent-brand-600"
                      />
                      <span className="min-w-0 flex-1 truncate text-ink-700 dark:text-ink-200">{document.original_filename}</span>
                      <span className="text-[9px] uppercase text-ink-400">{document.file_type}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
          ) : null}

          <Field label="Extra instructions" hint="Optional: tone, focus areas, exam date, specific questions to cover.">
            <Textarea
              value={form.instructions}
              onChange={(event) => setForm({ ...form, instructions: event.target.value })}
              placeholder="Focus on numerical examples and previous-year patterns."
              className="min-h-[80px]"
            />
          </Field>
        </form>
      </Dialog>

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit note"
        description="Editing the markdown replaces the structured sections with headings parsed from your content."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={saveEdit} loading={saving}>Save changes</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title">
            <Input value={editForm.title} onChange={(event) => setEditForm({ ...editForm, title: event.target.value })} />
          </Field>
          <Field label="Content (markdown)">
            <Textarea
              value={editForm.content}
              onChange={(event) => setEditForm({ ...editForm, content: event.target.value })}
              className="min-h-[340px] font-mono text-xs"
            />
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={regenOpen}
        onClose={() => setRegenOpen(false)}
        title="Regenerate section"
        description={`Rewrite "${regenHeading}" with a targeted instruction.`}
        footer={
          <>
            <Button variant="outline" onClick={() => setRegenOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={regenerate} loading={saving}><RefreshCw className="h-4 w-4" /> Regenerate</Button>
          </>
        }
      >
        <Field label="Instruction (optional)" hint="Example: simplify the language and add a worked example.">
          <Textarea value={regenPrompt} onChange={(event) => setRegenPrompt(event.target.value)} placeholder="Add a diagram description and two examples." />
        </Field>
      </Dialog>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        title="Delete this note?"
        description="The generated note will be permanently removed. Source documents are not affected."
        loading={saving}
        confirmLabel="Delete note"
      />
    </div>
  );
}
