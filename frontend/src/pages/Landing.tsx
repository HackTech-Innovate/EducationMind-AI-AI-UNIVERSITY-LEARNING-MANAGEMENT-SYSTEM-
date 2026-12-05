import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  FileQuestion,
  GraduationCap,
  LayoutDashboard,
  LockKeyhole,
  MessageSquareText,
  Moon,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { homeFor } from "@/components/ProtectedRoute";
import { cn } from "@/lib/utils";

const features = [
  {
    icon: MessageSquareText,
    title: "Grounded AI tutor",
    detail: "Ask questions across your own uploads. Every answer cites the exact document and page, with a strict mode that refuses unsupported claims.",
    tone: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300",
  },
  {
    icon: NotebookPen,
    title: "Notes in 10 formats",
    detail: "Turn a unit or a full syllabus into detailed notes, formula sheets, last-minute revision or question–answer sets. Export to PDF or DOCX.",
    tone: "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300",
  },
  {
    icon: FileQuestion,
    title: "Papers & adaptive quizzes",
    detail: "Generate blueprint-matched question papers with answer keys, then practice with quizzes that feed topic mastery analytics.",
    tone: "bg-gold-50 text-gold-600 dark:bg-gold-400/10 dark:text-gold-300",
  },
  {
    icon: GraduationCap,
    title: "AI viva examiner",
    detail: "A multi-question viva that adapts to your answers, awards marks, exposes missing points and produces an examiner report.",
    tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300",
  },
  {
    icon: BarChart3,
    title: "Evidence-based insights",
    detail: "No invented dashboard numbers. Weak topics, streaks and averages are computed from quizzes, vivas, assignments and graded answers.",
    tone: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300",
  },
  {
    icon: CalendarClock,
    title: "Personal study planner",
    detail: "Generate a realistic day-by-day revision schedule around your exam date, priorities and daily hours — then complete tasks to build your streak.",
    tone: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300",
  },
];

const roles = [
  {
    icon: BookOpen,
    label: "Students",
    points: ["Upload syllabus and study material", "Generate notes and practise with AI", "Track weak topics and study streaks"],
  },
  {
    icon: Users,
    label: "Teachers",
    points: ["Manage classes and course material", "Create assignments and announcements", "Review AI evaluations before publishing"],
  },
  {
    icon: ShieldCheck,
    label: "Administrators",
    points: ["Provision people and academic structure", "Monitor storage and AI usage", "Full audit trail of sensitive actions"],
  },
];

export default function Landing() {
  const { user } = useAuth();
  const { theme, toggle } = useTheme();

  return (
    <div className="study-canvas min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] bg-aurora dark:bg-chalkboard" />

      <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight text-ink-950 dark:text-white">
            EduMind<span className="text-brand-500">.</span>AI
          </span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm font-semibold text-ink-500 md:flex dark:text-ink-300">
          <a href="#features" className="transition hover:text-brand-600">Features</a>
          <a href="#workflow" className="transition hover:text-brand-600">How it works</a>
          <a href="#roles" className="transition hover:text-brand-600">For every role</a>
        </nav>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label="Toggle theme"
            className="text-ink-500 dark:text-ink-300"
          >
            {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </Button>
          {user ? (
            <Link to={homeFor(user.role)}>
              <Button size="sm">
                Open workspace <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          ) : (
            <>
              <Link to="/login" className="hidden sm:block">
                <Button variant="ghost" size="sm">Sign in</Button>
              </Link>
              <Link to="/register">
                <Button size="sm">
                  Get started <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="relative z-10">
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:pb-28 lg:pt-20">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold-300/70 bg-gold-50/80 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-gold-800 shadow-sm backdrop-blur dark:border-gold-400/25 dark:bg-gold-400/10 dark:text-gold-200">
              <GraduationCap className="h-3.5 w-3.5" /> The AI learning workspace for universities
            </div>
            <h1 className="font-display text-4xl font-extrabold leading-[1.06] tracking-tight text-ink-950 text-balance dark:text-white sm:text-5xl lg:text-[3.4rem]">
              From syllabus to <span className="highlighter">mastery</span>, with AI
              that shows its sources.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-500 dark:text-ink-300">
              EduMind AI turns your course material into notes, quizzes, vivas and a personalised study
              plan — grounded in your own documents, reviewed by your teachers, and measured on real
              assessment evidence.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={user ? homeFor(user.role) : "/register"}>
                <Button size="lg">
                  {user ? "Go to your workspace" : "Start learning free"} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button size="lg" variant="outline">
                  Explore the demo <Star className="h-4 w-4 text-amber-500" />
                </Button>
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] font-semibold text-ink-400">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Real persistence</span>
              <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5 text-emerald-500" /> Role-isolated data</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Server-side AI keys</span>
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 rounded-[2.5rem] bg-brand-gradient opacity-[0.07] blur-2xl" />
            <div className="relative rounded-[2rem] border border-white/70 bg-white/85 p-3 shadow-[0_40px_100px_-30px_rgba(61,36,156,0.35)] backdrop-blur-xl dark:border-white/10 dark:bg-ink-900/80">
              <div className="rounded-[1.5rem] border border-ink-100 bg-ink-50/60 p-4 dark:border-white/[0.06] dark:bg-ink-950/50">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-400">Student dashboard</p>
                    <p className="mt-0.5 font-display text-sm font-bold text-ink-900 dark:text-white">Good morning, Aarav</p>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-bold text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> AI online
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Average", value: "78%", tone: "text-brand-600 dark:text-brand-300" },
                    { label: "Streak", value: "6 days", tone: "text-amber-600 dark:text-amber-300" },
                    { label: "Weak topics", value: "3", tone: "text-rose-600 dark:text-rose-300" },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-xl border border-ink-100 bg-white p-3 dark:border-white/[0.06] dark:bg-ink-900">
                      <p className="text-[8px] font-bold uppercase tracking-wider text-ink-400">{stat.label}</p>
                      <p className={cn("mt-1 font-display text-lg font-extrabold", stat.tone)}>{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-2 rounded-xl border border-ink-100 bg-white p-4 dark:border-white/[0.06] dark:bg-ink-900">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[10px] font-bold text-ink-700 dark:text-ink-200">Weekly study activity</p>
                    <span className="text-[9px] font-semibold text-brand-500">+18% vs last week</span>
                  </div>
                  <div className="flex h-24 items-end gap-2">
                    {[38, 62, 48, 78, 92, 55, 70].map((height, index) => (
                      <div key={index} className="flex flex-1 flex-col items-center gap-1.5">
                        <div
                          className={cn(
                            "w-full rounded-t-md",
                            index === 4 ? "bg-brand-gradient" : "bg-brand-100 dark:bg-brand-500/20",
                          )}
                          style={{ height: `${height}%` }}
                        />
                        <span className="text-[7px] font-semibold text-ink-300">{["M", "T", "W", "T", "F", "S", "S"][index]}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-ink-100 bg-white p-3 dark:border-white/[0.06] dark:bg-ink-900">
                    <div className="flex items-center gap-1.5 text-[9px] font-bold text-brand-600 dark:text-brand-300">
                      <Sparkles className="h-3 w-3" /> AI recommendation
                    </div>
                    <p className="mt-1.5 text-[10px] font-semibold leading-snug text-ink-700 dark:text-ink-200">
                      Revise graph traversals — mastery 42%
                    </p>
                    <p className="mt-1 text-[8px] leading-relaxed text-ink-400">3 assessments • DSA</p>
                  </div>
                  <div className="rounded-xl border border-ink-100 bg-white p-3 dark:border-white/[0.06] dark:bg-ink-900">
                    <div className="flex items-center gap-1.5 text-[9px] font-bold text-ink-500 dark:text-ink-300">
                      <CalendarClock className="h-3 w-3" /> Up next
                    </div>
                    <p className="mt-1.5 text-[10px] font-semibold leading-snug text-ink-700 dark:text-ink-200">
                      Dynamic programming quiz
                    </p>
                    <p className="mt-1 text-[8px] leading-relaxed text-ink-400">Today • 25 min</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-5 hidden animate-float rounded-2xl border border-ink-100 bg-white p-3.5 shadow-soft dark:border-white/10 dark:bg-ink-900 sm:block">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-[10px] font-bold text-ink-800 dark:text-white">Citations included</p>
                  <p className="text-[9px] text-ink-400">DSA-Notes.pdf • page 14</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-700 dark:text-gold-300">One connected workspace</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink-950 dark:text-white sm:text-4xl">
              Everything you need between enrolling and acing the exam
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-ink-500 dark:text-ink-300">
              Purpose-built learning tools for students, with the controls teachers and administrators need.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-3xl border border-ink-100 bg-white/80 p-6 shadow-card backdrop-blur transition hover:-translate-y-1 hover:border-brand-200 hover:shadow-soft dark:border-white/[0.06] dark:bg-ink-900/60 dark:hover:border-brand-500/30"
              >
                <div className={cn("flex h-12 w-12 items-center justify-center rounded-2xl", feature.tone)}>
                  <feature.icon className="h-6 w-6" />
                </div>
                <h3 className="mt-5 font-display text-base font-bold text-ink-900 dark:text-white">{feature.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-ink-500 dark:text-ink-300">{feature.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="workflow" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-[2.5rem] border border-ink-100 bg-white/80 p-8 shadow-card backdrop-blur-lg dark:border-white/[0.06] dark:bg-ink-900/60 sm:p-12">
            <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-700 dark:text-gold-300">Built around your material</p>
                <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink-950 dark:text-white">
                  Upload once. Learn every way.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-ink-500 dark:text-ink-300">
                  Your documents are parsed, chunked and indexed. AI features retrieve the right passages
                  first, then answer, summarise or question you — instead of inventing content.
                </p>
                <div className="mt-6">
                  <Link to="/register">
                    <Button>
                      Create your workspace <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </div>
              <div className="space-y-3">
                {[
                  { icon: Upload, title: "1. Add your syllabus and files", detail: "PDF, DOCX, PPTX, XLSX, TXT, CSV, images — up to 25 MB each, with private, subject-scoped access." },
                  { icon: BrainCircuit, title: "2. Let AI structure the knowledge", detail: "RAG retrieval, typed notes, papers, quizzes and viva questions grounded in your course." },
                  { icon: LayoutDashboard, title: "3. Practise and see what to fix", detail: "Every attempt updates topic mastery. Recommendations and your planner adapt to the evidence." },
                ].map((step) => (
                  <div key={step.title} className="flex gap-4 rounded-2xl border border-ink-100 bg-ink-50/60 p-4 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm dark:bg-ink-900 dark:text-brand-300">
                      <step.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-ink-900 dark:text-white">{step.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-400">{step.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="roles" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold-700 dark:text-gold-300">Role-aware by design</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink-950 dark:text-white sm:text-4xl">
              The right view for every person
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {roles.map((role) => (
              <div key={role.label} className="rounded-3xl border border-ink-100 bg-white/80 p-6 shadow-card dark:border-white/[0.06] dark:bg-ink-900/60">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-glow">
                  <role.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-ink-900 dark:text-white">{role.label}</h3>
                <ul className="mt-3 space-y-2">
                  {role.points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-xs text-ink-500 dark:text-ink-300">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-brand-gradient px-8 py-14 text-center shadow-glow sm:px-14">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,255,255,0.18),transparent_35%),radial-gradient(circle_at_85%_90%,rgba(255,255,255,0.12),transparent_40%)]" />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl font-display text-3xl font-extrabold tracking-tight text-white text-balance sm:text-4xl">
                Your next study session can start from your own notes.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/80">
                Join as a student, teacher or administrator. Demo accounts are available on the sign-in page.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link to="/register">
                  <Button size="lg" className="bg-white text-brand-700 hover:bg-brand-50">
                    Create an account <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/login">
                  <Button size="lg" variant="outline" className="border-white/30 bg-white/10 text-white hover:border-white/50 hover:bg-white/20 hover:text-white">
                    Sign in
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-ink-100 bg-white/60 py-8 backdrop-blur dark:border-white/[0.06] dark:bg-ink-950/60">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-ink-400 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-gold-500" />
            <span className="font-display font-bold text-ink-700 dark:text-ink-200">EduMind AI</span>
            <span>• AI-powered university LMS</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-brand-600">Sign in</Link>
            <Link to="/register" className="hover:text-brand-600">Register</Link>
            <a href="#features" className="hover:text-brand-600">Features</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
