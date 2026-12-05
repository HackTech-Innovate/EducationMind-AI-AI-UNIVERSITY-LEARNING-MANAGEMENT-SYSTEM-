import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, Search, Users, GraduationCap } from "lucide-react";
import {
  Avatar,
  Badge,
  Card,
  CardContent,
  Input,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui";
import { EmptyCard, ErrorState } from "@/components/common";
import { api } from "@/lib/api";
import type { Subject, TeacherStudent } from "@/types";

export default function TeacherStudents() {
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");

  const students = useQuery({
    queryKey: ["teacher-students"],
    queryFn: () => api.get<TeacherStudent[]>("/teacher/students"),
  });

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: () => api.get<Subject[]>("/subjects"),
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const code = (subjects.data || []).find((subject) => subject.id === Number(subjectFilter))?.code;
    return (students.data || []).filter((student) => {
      if (code && !student.subjects.includes(code)) return false;
      if (!term) return true;
      return (
        student.full_name.toLowerCase().includes(term) ||
        student.email.toLowerCase().includes(term) ||
        (student.enrollment_number || "").toLowerCase().includes(term)
      );
    });
  }, [students.data, search, subjectFilter, subjects.data]);

  return (
    <div>
      <PageHeader
        eyebrow="People"
        title="Students"
        description="Everyone enrolled in the classes you teach, with their subject registrations."
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, email or enrollment number…"
            className="pl-10"
          />
        </div>
        <Select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="sm:w-64">
          <option value="">All my classes</option>
          {(subjects.data || []).map((subject) => (
            <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
          ))}
        </Select>
      </div>

      {students.isError ? (
        <ErrorState error={students.error} onRetry={() => students.refetch()} />
      ) : students.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((index) => <Skeleton key={index} className="h-32 w-full rounded-3xl" />)}
        </div>
      ) : filtered.length ? (
        <>
          <p className="mb-3 text-[11px] font-semibold text-ink-400">
            {filtered.length} student{filtered.length === 1 ? "" : "s"}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((student) => (
              <Card key={student.id} className="p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={student.full_name} src={student.avatar_url} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink-900 dark:text-white">{student.full_name}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-400">
                      <Mail className="h-3 w-3 shrink-0" /> {student.email}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {student.enrollment_number && (
                        <Badge tone="neutral"><GraduationCap className="h-3 w-3" /> {student.enrollment_number}</Badge>
                      )}
                      {student.semester && <Badge tone="brand">Sem {student.semester}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {student.subjects.length ? student.subjects.map((code) => (
                    <span key={code} className="rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500 dark:bg-white/[0.05] dark:text-ink-300">
                      {code}
                    </span>
                  )) : (
                    <span className="text-[10px] text-ink-400">No active subject registration</span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <EmptyCard
          icon={Users}
          title={search || subjectFilter ? "No matching students" : "No students yet"}
          description={
            search || subjectFilter
              ? "Try a different name, email, or class filter."
              : "Students appear here once they enroll in one of your classes."
          }
        />
      )}
    </div>
  );
}
