import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function parseDateValue(value?: string | null) {
  if (!value) return null;
  // Backends often return naive UTC timestamps (SQLite drops the offset). Treat
  // anything without an explicit zone as UTC, while keeping date-only values
  // anchored to the user's local calendar day.
  if (value.length <= 10) {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const date = new Date(hasZone ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value?: string | null, options?: Intl.DateTimeFormatOptions) {
  if (!value) return "—";
  const date = parseDateValue(value);
  if (!date) return value;
  return date.toLocaleDateString(undefined, options ?? { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = parseDateValue(value);
  if (!date) return value;
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function relativeTime(value?: string | null) {
  if (!value) return "";
  const date = parseDateValue(value);
  if (!date) return "";
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const minutes = Math.round(abs / 60000);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (minutes < 60) return formatter.format(diff < 0 ? -minutes : minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return formatter.format(diff < 0 ? -hours : hours, "hour");
  const days = Math.round(hours / 24);
  if (days < 30) return formatter.format(diff < 0 ? -days : days, "day");
  return formatDate(value);
}

export function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function addDaysISO(days: number, from = todayISO()) {
  const date = new Date(`${from}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function scoreTone(score?: number | null) {
  if (score === null || score === undefined) return "text-ink-400";
  if (score >= 75) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 55) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

export const subjectAccents: Record<string, { bg: string; text: string; ring: string; bar: string }> = {
  indigo: { bg: "bg-brand-50 dark:bg-brand-500/10", text: "text-brand-700 dark:text-brand-300", ring: "ring-brand-100 dark:ring-brand-500/20", bar: "bg-brand-500" },
  navy: { bg: "bg-brand-900/10 dark:bg-brand-500/10", text: "text-brand-900 dark:text-brand-300", ring: "ring-brand-200 dark:ring-brand-500/20", bar: "bg-brand-900" },
  gold: { bg: "bg-gold-50 dark:bg-gold-400/10", text: "text-gold-700 dark:text-gold-300", ring: "ring-gold-100 dark:ring-gold-400/20", bar: "bg-gold-500" },
  teal: { bg: "bg-teal-50 dark:bg-teal-500/10", text: "text-teal-700 dark:text-teal-300", ring: "ring-teal-100 dark:ring-teal-500/20", bar: "bg-teal-500" },
  blue: { bg: "bg-sky-50 dark:bg-sky-500/10", text: "text-sky-700 dark:text-sky-300", ring: "ring-sky-100 dark:ring-sky-500/20", bar: "bg-sky-500" },
  violet: { bg: "bg-violet-50 dark:bg-violet-500/10", text: "text-violet-700 dark:text-violet-300", ring: "ring-violet-100 dark:ring-violet-500/20", bar: "bg-violet-500" },
  fuchsia: { bg: "bg-fuchsia-50 dark:bg-fuchsia-500/10", text: "text-fuchsia-700 dark:text-fuchsia-300", ring: "ring-fuchsia-100 dark:ring-fuchsia-500/20", bar: "bg-fuchsia-500" },
  amber: { bg: "bg-amber-50 dark:bg-amber-500/10", text: "text-amber-700 dark:text-amber-300", ring: "ring-amber-100 dark:ring-amber-500/20", bar: "bg-amber-500" },
  emerald: { bg: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-700 dark:text-emerald-300", ring: "ring-emerald-100 dark:ring-emerald-500/20", bar: "bg-emerald-500" },
  rose: { bg: "bg-rose-50 dark:bg-rose-500/10", text: "text-rose-700 dark:text-rose-300", ring: "ring-rose-100 dark:ring-rose-500/20", bar: "bg-rose-500" },
};

export function accentFor(color?: string) {
  return subjectAccents[color || "indigo"] || subjectAccents.indigo;
}

export const noteFormats = [
  { value: "detailed", label: "Detailed notes" },
  { value: "short_revision", label: "Short revision" },
  { value: "exam_oriented", label: "Exam-oriented" },
  { value: "definitions", label: "Important definitions" },
  { value: "question_answer", label: "Question & answer" },
  { value: "point_wise", label: "Point-wise" },
  { value: "last_minute", label: "Last-minute revision" },
  { value: "concept_explanation", label: "Concept explanations" },
  { value: "formula_sheet", label: "Formula sheet" },
  { value: "practical_examples", label: "Practical examples" },
];

export function humanize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}
