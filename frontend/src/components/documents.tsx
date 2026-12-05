import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  Eye,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  Progress,
  Select,
  Spinner,
} from "@/components/ui";
import { api, ApiError, downloadFile, uploadFiles } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";
import { cn, formatBytes, formatDateTime, humanize } from "@/lib/utils";
import type { DocumentText, StudyDocument, Subject } from "@/types";

const ACCEPT = ".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.txt,.csv,.md,.png,.jpg,.jpeg,.webp";

function fileIcon(type: string) {
  if (["png", "jpg", "jpeg", "webp"].includes(type)) return FileImage;
  if (["xlsx", "xls", "csv"].includes(type)) return FileSpreadsheet;
  if (["pptx", "ppt"].includes(type)) return FileArchive;
  return FileText;
}

const statusTone = {
  ready: "green",
  processing: "amber",
  failed: "rose",
} as const;

export function UploadDialog({
  open,
  onClose,
  subjects,
  defaultSubjectId,
  defaultUnitId,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  subjects: Subject[];
  defaultSubjectId?: number | null;
  defaultUnitId?: number | null;
  onUploaded?: () => void;
}) {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [subjectId, setSubjectId] = useState<string>(defaultSubjectId ? String(defaultSubjectId) : "");
  const [unitId, setUnitId] = useState<string>(defaultUnitId ? String(defaultUnitId) : "");
  const [folder, setFolder] = useState("General");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setFiles([]);
      setProgress(0);
      setLoading(false);
      setSubjectId(defaultSubjectId ? String(defaultSubjectId) : "");
      setUnitId(defaultUnitId ? String(defaultUnitId) : "");
      setFolder("General");
    }
  }, [open, defaultSubjectId, defaultUnitId]);

  const selectedSubject = useMemo(
    () => subjects.find((subject) => subject.id === Number(subjectId)),
    [subjects, subjectId],
  );

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const next = Array.from(incoming);
    setFiles((previous) => {
      const names = new Set(previous.map((file) => `${file.name}:${file.size}`));
      return [...previous, ...next.filter((file) => !names.has(`${file.name}:${file.size}`))];
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!files.length) {
      toastError("Add at least one file", "Choose a PDF, document, presentation, spreadsheet or image.");
      return;
    }
    setLoading(true);
    setProgress(0);
    try {
      await uploadFiles(
        files,
        {
          subject_id: subjectId || undefined,
          unit_id: unitId || undefined,
          folder: folder.trim() || "General",
        },
        setProgress,
      );
      success(
        files.length === 1 ? "File uploaded" : `${files.length} files uploaded`,
        "Processing runs in the background. Status updates automatically.",
      );
      queryClient.invalidateQueries({ queryKey: ["documents"] });
      queryClient.invalidateQueries({ queryKey: ["folders"] });
      onUploaded?.();
      onClose();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Upload failed. Please retry.";
      toastError("Upload failed", message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload study material"
      description="PDF, DOCX, PPTX, XLSX, TXT, CSV, Markdown or images. Maximum 25 MB per file."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={submit} loading={loading} disabled={!files.length}>
            <Upload className="h-4 w-4" /> Upload {files.length ? `${files.length} file${files.length === 1 ? "" : "s"}` : ""}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(event.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "cursor-pointer rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
            dragging
              ? "border-brand-400 bg-brand-50 dark:border-brand-500/50 dark:bg-brand-500/10"
              : "border-ink-200 hover:border-brand-300 hover:bg-brand-50/40 dark:border-white/10 dark:hover:border-brand-500/30 dark:hover:bg-brand-500/[0.04]",
          )}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => addFiles(event.target.files)}
          />
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
            <Upload className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-ink-800 dark:text-white">
            Drop files here or click to browse
          </p>
          <p className="mt-1 text-[11px] text-ink-400">
            Your material is scoped to you and your subject. Other students cannot see it.
          </p>
        </div>

        {files.length > 0 && (
          <div className="space-y-1.5">
            {files.map((file, index) => (
              <div key={`${file.name}-${index}`} className="flex items-center gap-2.5 rounded-xl border border-ink-100 px-3 py-2 dark:border-white/10">
                <FileText className="h-4 w-4 shrink-0 text-brand-500" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-700 dark:text-ink-200">{file.name}</span>
                <span className="text-[10px] text-ink-400">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setFiles((previous) => previous.filter((_, itemIndex) => itemIndex !== index));
                  }}
                  className="rounded p-0.5 text-ink-400 hover:text-rose-500"
                  aria-label={`Remove ${file.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-ink-500 dark:text-ink-300">
              <span>Uploading…</span>
              <span>{progress}%</span>
            </div>
            <Progress value={progress} />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Subject">
            <Select value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setUnitId(""); }}>
              <option value="">Personal material (no subject)</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Folder">
            <Input value={folder} onChange={(event) => setFolder(event.target.value)} placeholder="e.g. Unit 2 — Graphs" />
          </Field>
        </div>

        {selectedSubject && selectedSubject.units.length > 0 && (
          <Field label="Unit (optional)">
            <Select value={unitId} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Whole subject</option>
              {selectedSubject.units.map((unit) => (
                <option key={unit.id} value={unit.id}>Unit {unit.number}: {unit.title}</option>
              ))}
            </Select>
          </Field>
        )}
      </form>
    </Dialog>
  );
}

export function DocumentTable({
  documents,
  loading,
  onChanged,
  showSubject = true,
}: {
  documents: StudyDocument[];
  loading?: boolean;
  onChanged?: () => void;
  showSubject?: boolean;
}) {
  const { success, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<StudyDocument | null>(null);
  const [deleting, setDeleting] = useState<StudyDocument | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["documents"] });
    onChanged?.();
  };

  const text = useQuery({
    queryKey: ["document-text", preview?.id],
    queryFn: () => api.get<DocumentText>(`/documents/${preview!.id}/text`),
    enabled: Boolean(preview),
    retry: false,
  });

  const reprocess = useMutation({
    mutationFn: (id: number) => api.post(`/documents/${id}/reprocess`),
    onSuccess: () => {
      success("Reprocessing started", "Extraction will run again in the background.");
      refresh();
    },
    onError: (error) => toastError("Could not reprocess", error instanceof ApiError ? error.message : undefined),
  });

  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete(`/documents/${deleting.id}`);
      success("Document deleted", `${deleting.original_filename} has been removed.`);
      setDeleting(null);
      refresh();
    } catch (error) {
      toastError("Delete failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const download = async (document: StudyDocument) => {
    try {
      await downloadFile(`/documents/${document.id}/download`, document.original_filename);
    } catch (error) {
      toastError("Download failed", error instanceof ApiError ? error.message : undefined);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-ink-100 py-16 dark:border-white/10">
        <Spinner />
      </div>
    );
  }

  if (!documents.length) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 px-6 py-14 text-center dark:border-white/10">
        <FolderOpen className="h-8 w-8 text-brand-300" />
        <p className="mt-3 text-sm font-semibold text-ink-700 dark:text-ink-200">No study material here yet</p>
        <p className="mt-1 max-w-sm text-xs text-ink-400">
          Upload notes, slides, previous papers or a syllabus. EduMind indexes them for grounded AI answers.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-ink-100 dark:border-white/[0.06]">
        <div className="hidden grid-cols-[1fr_100px_90px_120px_110px] gap-3 border-b border-ink-100 bg-ink-50/70 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:border-white/[0.06] dark:bg-white/[0.03] md:grid">
          <span>File</span>
          {showSubject && <span>Subject</span>}
          <span>Size</span>
          <span>Status</span>
          <span className="text-right">Actions</span>
        </div>
        <div className="divide-y divide-ink-100 dark:divide-white/[0.06]">
          {documents.map((document) => {
            const Icon = fileIcon(document.file_type);
            return (
              <div
                key={document.id}
                className="grid grid-cols-1 gap-2 px-4 py-3 transition hover:bg-ink-50/60 dark:hover:bg-white/[0.02] md:grid-cols-[1fr_100px_90px_120px_110px] md:items-center md:gap-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink-800 dark:text-white">{document.original_filename}</p>
                    <p className="mt-0.5 truncate text-[10px] text-ink-400">
                      {document.folder} • {document.file_type.toUpperCase()} • {formatDateTime(document.created_at)}
                      {document.page_count ? ` • ${document.page_count} pages` : ""}
                    </p>
                    {document.error_message && (
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-rose-500">{document.error_message}</p>
                    )}
                  </div>
                </div>
                {showSubject && (
                  <span className="truncate text-[11px] text-ink-500 dark:text-ink-300">
                    {document.subject_name || "Personal"}
                  </span>
                )}
                <span className="text-[11px] text-ink-400">{formatBytes(document.size_bytes)}</span>
                <div>
                  <Badge tone={statusTone[document.status]}>
                    {document.status === "processing" && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                    {humanize(document.status)}
                  </Badge>
                </div>
                <div className="flex items-center justify-end gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setPreview(document)}
                    aria-label="Preview extracted text"
                    disabled={document.status !== "ready"}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => download(document)} aria-label="Download file">
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => reprocess.mutate(document.id)}
                    aria-label="Reprocess document"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setDeleting(document)}
                    aria-label="Delete document"
                    className="text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.original_filename || "Document preview"}
        description="Extracted text preview — this is the content EduMind retrieves for AI answers."
        size="xl"
      >
        {preview && (
          <div className="max-h-[60vh] overflow-y-auto rounded-2xl bg-ink-50/70 p-4 dark:bg-white/[0.03]">
            {text.isLoading ? (
              <div className="flex items-center justify-center py-10"><Spinner /></div>
            ) : text.isError ? (
              <p className="text-xs text-rose-500">
                {text.error instanceof ApiError ? text.error.message : "This document could not be previewed."}
              </p>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink-700 dark:text-ink-200">
                {text.data?.text || "No extracted text available."}
              </pre>
            )}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="Delete this document?"
        description={`"${deleting?.original_filename}" and its indexed chunks will be permanently removed. Existing citations will no longer resolve.`}
        loading={busy}
        confirmLabel="Delete document"
      />
    </>
  );
}
