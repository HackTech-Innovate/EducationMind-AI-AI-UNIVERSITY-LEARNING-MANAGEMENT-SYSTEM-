import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2 as CheckLine, GraduationCap, Moon, Sparkles, Sun } from "lucide-react";
import { Button } from "@/components/ui";
import { useTheme } from "@/contexts/ThemeContext";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { theme, toggle } = useTheme();
  return (
    <div className="study-canvas relative flex min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-aurora dark:hidden" />
      <div className="pointer-events-none absolute inset-0 hidden bg-chalkboard dark:block" />

      <div className="absolute right-5 top-5 z-20 hidden lg:block">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggle}
          aria-label="Toggle theme"
          className="text-ink-500 dark:text-ink-300"
        >
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>
      </div>

      <div className="relative z-10 hidden w-[46%] flex-col justify-between p-10 xl:p-14 lg:flex">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">
            EduMind<span className="text-brand-500">.</span>AI
          </span>
        </Link>

        <div className="max-w-lg">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-gold-300/70 bg-gold-50/80 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-gold-800 backdrop-blur dark:border-gold-400/25 dark:bg-gold-400/10 dark:text-gold-200">
            <Sparkles className="h-3.5 w-3.5" /> Your AI study companion
          </div>
          <h1 className="font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-ink-950 text-balance dark:text-white">
            Study smarter with material you can <span className="highlighter">trust</span>.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-ink-500 dark:text-ink-300">
            Upload your syllabus and notes, then learn with citations, AI-generated notes, adaptive
            quizzes, viva practice and a study plan built around your real performance.
          </p>
          <div className="mt-8 space-y-3">
            <CheckLine>Grounded answers with page-level citations</CheckLine>
            <CheckLine>AI notes in 10 formats, exportable to PDF & DOCX</CheckLine>
            <CheckLine>Quizzes, vivas and teacher-reviewed evaluations</CheckLine>
            <CheckLine>Analytics built from real assessment evidence</CheckLine>
          </div>
        </div>

        <p className="text-[11px] text-ink-400">
          © {new Date().getFullYear()} EduMind AI. Built for universities.
        </p>
      </div>

      <div className="relative z-10 flex w-full flex-col justify-center px-4 py-10 sm:px-8 lg:w-[54%] xl:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Link to="/" className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow">
                <GraduationCap className="h-5 w-5" />
              </span>
              <span className="font-display text-lg font-extrabold tracking-tight text-ink-950 dark:text-white">
                EduMind<span className="text-brand-500">.</span>AI
              </span>
            </Link>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggle}
                aria-label="Toggle theme"
                className="text-ink-500 dark:text-ink-300"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-400 hover:text-brand-600"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Home
              </Link>
            </div>
          </div>

          <div className="rounded-3xl border border-ink-200/60 bg-white/90 p-6 shadow-card backdrop-blur-xl dark:border-white/[0.08] dark:bg-ink-900/80 sm:p-8">
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink-950 dark:text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-ink-500 dark:text-ink-300">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
          {footer && <div className="mt-5 text-center text-xs text-ink-400">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
