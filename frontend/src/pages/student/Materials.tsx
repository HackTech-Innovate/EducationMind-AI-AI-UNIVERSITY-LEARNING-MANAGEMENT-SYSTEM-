import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileCheck2, FolderOpen, HardDrive, Library, Loader2, Plus, Search, Upload } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  Select,
} from "@/components/ui";
import { ErrorState, StatCard } from "@/components/common";
import { DocumentTable, UploadDialog } from "@/components/documents";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/utils";
import type { StudyDocument, Subject } from "@/types";

interface Folder {
  name: string;
  count: number;
  size_bytes: number;
}

export default function Materials() {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const folders = useQuery({
    queryKey: ["folders", subjectId],
    queryFn: () => api.get<Folder[]>("/documents/folders", { subject_id: subjectId || undefined }),
  });

  const documents = useQuery({
    queryKey: ["documents", "all", subjectId, folder, search],
    queryFn: () =>
      api.get<StudyDocument[]>("/documents", {
        subject_id: subjectId || undefined,
        folder: folder || undefined,
        q: search || undefined,
      }),
    refetchInterval: (query) =>
      (query.state.data as StudyDocument[] | undefined)?.some((doc) => doc.status === "processing") ? 3000 : false,
  });

  const stats = useMemo(() => {
    const list = documents.data || [];
    return {
      total: list.length,
      ready: list.filter((doc) => doc.status === "ready").length,
      processing: list.filter((doc) => doc.status === "processing").length,
      bytes: list.reduce((sum, doc) => sum + doc.size_bytes, 0),
    };
  }, [documents.data]);

  return (
    <div>
      <PageHeader
        eyebrow="Knowledge base"
        title="Study materials"
        description="Upload and manage the documents EduMind retrieves from for notes, answers, papers and vivas."
        actions={
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" /> Upload material
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Documents" value={stats.total} icon={Library} tone="brand" loading={documents.isLoading} />
        <StatCard label="Ready for AI" value={stats.ready} icon={FileCheck2} tone="green" hint="Indexed and searchable" loading={documents.isLoading} />
        <StatCard
          label="Processing"
          value={stats.processing}
          icon={Loader2}
          tone="amber"
          hint={stats.processing ? "This list refreshes automatically" : "Nothing in the queue"}
          loading={documents.isLoading}
        />
        <StatCard label="Storage used" value={formatBytes(stats.bytes)} icon={HardDrive} tone="sky" loading={documents.isLoading} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[240px_1fr]">
        <Card className="h-max">
          <CardHeader>
            <div>
              <CardTitle>Folders</CardTitle>
              <p className="mt-1 text-[11px] text-ink-400">Group material by unit or purpose.</p>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => setUploadOpen(true)} aria-label="Upload">
              <Plus className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-1 p-3 pt-0 sm:p-3">
            <button
              onClick={() => setFolder("")}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                folder === "" ? "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "text-ink-500 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-white/5"
              }`}
            >
              <span className="inline-flex items-center gap-2"><FolderOpen className="h-4 w-4" /> All folders</span>
              <span className="text-[10px] opacity-60">{documents.data?.length || 0}</span>
            </button>
            {(folders.data || []).map((item) => (
              <button
                key={item.name}
                onClick={() => setFolder(item.name)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                  folder === item.name ? "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" : "text-ink-500 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-white/5"
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <FolderOpen className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="shrink-0 text-[10px] opacity-60">{item.count}</span>
              </button>
            ))}
            {folders.isLoading && <div className="px-3 py-4 text-[11px] text-ink-400">Loading folders…</div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{folder || "All study material"}</CardTitle>
              <p className="mt-1 text-[11px] text-ink-400">
                Uploaded files are private unless attached to a subject you teach.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search files"
                  className="h-9 w-full pl-9 text-xs sm:w-48"
                />
              </div>
              <Select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="h-9 text-xs sm:w-44">
                <option value="">All subjects</option>
                {(subjects.data || []).map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.code}</option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {documents.isError ? (
              <ErrorState error={documents.error} onRetry={() => documents.refetch()} />
            ) : (
              <DocumentTable
                documents={documents.data || []}
                loading={documents.isLoading}
                onChanged={() => documents.refetch()}
              />
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-brand-50/60 px-4 py-3 text-[11px] text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
              <Badge tone="brand">Tip</Badge>
              <span>
                Scanned PDFs and images need OCR. If extraction looks incomplete, enable OCR in the backend
                configuration and reprocess the file.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <UploadDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        subjects={subjects.data || []}
        defaultSubjectId={subjectId ? Number(subjectId) : undefined}
        onUploaded={() => {
          documents.refetch();
          folders.refetch();
        }}
      />
    </div>
  );
}
