import { Suspense, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  FileQuestion,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  NotebookPen,
  School,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useToast } from "@/contexts/ToastContext";
import { Avatar, Badge, Button, Spinner } from "@/components/ui";
import { cn, relativeTime } from "@/lib/utils";
import type { Health, Notification, Role } from "@/types";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: string;
}

const studentNav: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Workspace",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { to: "/subjects", label: "My subjects", icon: BookOpen },
      { to: "/materials", label: "Study materials", icon: Library },
      { to: "/notes", label: "AI notes", icon: NotebookPen },
    ],
  },
  {
    heading: "Practise",
    items: [
      { to: "/tutor", label: "AI tutor", icon: MessageSquareText },
      { to: "/exams", label: "Exams & quizzes", icon: FileQuestion },
      { to: "/viva", label: "Viva examiner", icon: GraduationCap },
      { to: "/evaluation", label: "Answer evaluation", icon: FileText },
      { to: "/assignments", label: "Assignments", icon: ClipboardList },
    ],
  },
  {
    heading: "Insights",
    items: [
      { to: "/analytics", label: "Performance", icon: BarChart3 },
      { to: "/planner", label: "Study planner", icon: CalendarClock },
    ],
  },
];

const teacherNav: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Teaching",
    items: [
      { to: "/teacher", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/subjects", label: "My classes", icon: BookOpen },
      { to: "/teacher/students", label: "Students", icon: Users },
      { to: "/teacher/assignments", label: "Assignments", icon: ClipboardList },
      { to: "/teacher/reviews", label: "Evaluation desk", icon: FileText },
    ],
  },
  {
    heading: "Insights",
    items: [{ to: "/analytics", label: "Class analytics", icon: BarChart3 }],
  },
];

const adminNav: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Administration",
    items: [
      { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/admin/users", label: "People", icon: Users },
      { to: "/admin/academics", label: "Academics", icon: School },
      { to: "/admin/logs", label: "AI & audit logs", icon: Activity },
    ],
  },
  {
    heading: "Insights",
    items: [
      { to: "/analytics", label: "Platform analytics", icon: BarChart3 },
      { to: "/subjects", label: "All subjects", icon: BookOpen },
    ],
  },
];

function navFor(role?: Role) {
  if (role === "teacher") return teacherNav;
  if (role === "admin") return adminNav;
  return studentNav;
}

const roleLabel: Record<Role, string> = {
  student: "Student workspace",
  teacher: "Faculty workspace",
  admin: "Administrator",
};

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { error: toastError } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const groups = useMemo(() => navFor(user?.role), [user?.role]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    if (mobileOpen) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
    staleTime: 5 * 60_000,
  });

  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.get<Notification[]>("/notifications"),
    refetchInterval: 60_000,
  });

  const unread = notifications.data?.filter((item) => !item.read).length || 0;

  const markRead = useMutation({
    mutationFn: (id: number) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAll = useMutation({
    mutationFn: () => api.post("/notifications/read-all"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const onSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? `/subjects?q=${encodeURIComponent(query)}` : "/subjects");
  };

  const openNotification = (item: Notification) => {
    if (!item.read) markRead.mutate(item.id);
    if (item.link) navigate(item.link);
    setNotifOpen(false);
  };

  const onLogout = async () => {
    try {
      await logout();
    } catch {
      toastError("Sign out failed", "Please try again.");
    }
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[76px] items-center justify-between px-5">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight text-ink-950 dark:text-white">
            EduMind<span className="text-brand-500">.</span>AI
          </span>
        </Link>
        <Button
          variant="ghost"
          size="icon-sm"
          className="lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="mx-4 mb-4 rounded-2xl border border-gold-200/80 bg-gold-50/80 p-3.5 dark:border-gold-400/20 dark:bg-gold-400/10">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-gold-600 dark:text-gold-300" />
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gold-800 dark:text-gold-200">
            {health.data?.gemini_model?.replace(/-/g, " ") || "AI study copilot"}
          </p>
        </div>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-gold-800/80 dark:text-gold-200/80">
          {health.isLoading ? (
            <>
              <Spinner className="h-3 w-3" /> Checking AI status…
            </>
          ) : health.data?.ai_configured ? (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Gemini connected
            </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Gemini not configured
            </>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-6">
        {groups.map((group) => (
          <div key={group.heading} className="mb-5">
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-400">
              {group.heading}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition",
                      isActive
                        ? "bg-brand-gradient text-white shadow-glow before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-full before:bg-gold-300"
                        : "text-ink-500 hover:bg-paper-100/80 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon
                        className={cn(
                          "h-[18px] w-[18px]",
                          isActive ? "text-white" : "text-ink-400 group-hover:text-brand-500",
                        )}
                      />
                      <span className="flex-1">{item.label}</span>
                      {item.badge && (
                        <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-ink-100 p-3 dark:border-white/[0.06]">
        <Link
          to="/settings"
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-ink-500 transition hover:bg-ink-100/70 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <Settings className="h-[18px] w-[18px] text-ink-400" />
          Settings & profile
        </Link>
        <button
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-ink-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-ink-300 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
        >
          <LogOut className="h-[18px] w-[18px]" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="study-canvas min-h-screen">
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-br from-gold-100/25 via-transparent to-brand-100/20 dark:from-brand-950/20 dark:to-ink-950" />

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[272px] border-r border-ink-100 bg-white/85 backdrop-blur-xl dark:border-white/[0.06] dark:bg-ink-900/80 lg:block">
        {sidebar}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          />
          <aside className="absolute inset-y-0 left-0 w-[290px] animate-fade-in border-r border-ink-100 bg-white shadow-2xl dark:border-white/10 dark:bg-ink-900">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="relative lg:pl-[272px]">
        <header className="sticky top-0 z-30 border-b border-ink-100/80 bg-white/80 backdrop-blur-xl dark:border-white/[0.06] dark:bg-ink-950/75">
          <div className="flex h-[76px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </Button>

            <form onSubmit={onSearch} className="relative hidden max-w-md flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search subjects, notes, documents…"
                className="h-10 w-full rounded-xl border border-ink-200/80 bg-paper-100/70 pl-10 pr-16 text-sm outline-none transition placeholder:text-ink-400 focus:border-brand-300 focus:bg-white focus:ring-4 focus:ring-brand-500/10 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:bg-ink-900"
              />
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-ink-400 dark:border-white/10 dark:bg-white/5 lg:block">
                Enter
              </kbd>
            </form>

            <div className="ml-auto flex items-center gap-1.5">
              <Badge tone={health.data?.ai_configured ? "green" : "amber"} className="hidden md:inline-flex">
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    health.data?.ai_configured ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
                {health.data?.ai_configured ? "AI online" : "AI setup needed"}
              </Badge>

              <Button
                variant="ghost"
                size="icon"
                onClick={toggle}
                aria-label="Toggle theme"
                className="text-ink-500 dark:text-ink-300"
              >
                {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </Button>

              <div className="relative">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setNotifOpen((open) => !open);
                    setMenuOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative text-ink-500 dark:text-ink-300"
                >
                  <Bell className="h-5 w-5" />
                  {unread > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white dark:ring-ink-950">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </Button>
                {notifOpen && (
                  <>
                    <button
                      className="fixed inset-0 z-40 cursor-default"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                    />
                    <div className="absolute right-0 z-50 mt-2 w-[min(370px,calc(100vw-2rem))] animate-fade-up overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-2xl dark:border-white/10 dark:bg-ink-900">
                      <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3 dark:border-white/10">
                        <p className="text-sm font-bold text-ink-900 dark:text-white">Notifications</p>
                        <button
                          onClick={() => markAll.mutate()}
                          disabled={!unread}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 disabled:opacity-40 dark:text-brand-300"
                        >
                          <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                        </button>
                      </div>
                      <div className="max-h-[420px] overflow-y-auto">
                        {notifications.isLoading ? (
                          <div className="flex items-center justify-center py-10">
                            <Spinner />
                          </div>
                        ) : notifications.data?.length ? (
                          notifications.data.slice(0, 12).map((item) => (
                            <button
                              key={item.id}
                              onClick={() => openNotification(item)}
                              className={cn(
                                "flex w-full items-start gap-3 border-b border-ink-50 px-4 py-3 text-left transition last:border-0 hover:bg-ink-50 dark:border-white/[0.04] dark:hover:bg-white/[0.03]",
                                !item.read && "bg-brand-50/50 dark:bg-brand-500/[0.06]",
                              )}
                            >
                              <span
                                className={cn(
                                  "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                                  item.read ? "bg-ink-200 dark:bg-white/20" : "bg-brand-500",
                                )}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-ink-800 dark:text-white">{item.title}</p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-ink-400">
                                  {item.message}
                                </p>
                                <p className="mt-1 text-[10px] text-ink-300">{relativeTime(item.created_at)}</p>
                              </div>
                            </button>
                          ))
                        ) : (
                          <div className="px-4 py-10 text-center text-xs text-ink-400">
                            You're all caught up.
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="relative">
                <button
                  onClick={() => {
                    setMenuOpen((open) => !open);
                    setNotifOpen(false);
                  }}
                  className="ml-1 flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-ink-100/70 dark:hover:bg-white/5"
                >
                  <Avatar name={user?.full_name || "Student"} src={user?.avatar_url} size="sm" />
                  <span className="hidden text-left md:block">
                    <span className="block max-w-[130px] truncate text-xs font-bold text-ink-900 dark:text-white">
                      {user?.full_name}
                    </span>
                    <span className="block text-[10px] capitalize text-ink-400">{user?.role}</span>
                  </span>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 md:block" />
                </button>
                {menuOpen && (
                  <>
                    <button
                      className="fixed inset-0 z-40 cursor-default"
                      onClick={() => setMenuOpen(false)}
                      aria-label="Close account menu"
                    />
                    <div className="absolute right-0 z-50 mt-2 w-56 animate-fade-up overflow-hidden rounded-2xl border border-ink-100 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-ink-900">
                      <div className="px-3 py-2.5">
                        <p className="truncate text-sm font-bold text-ink-900 dark:text-white">{user?.full_name}</p>
                        <p className="truncate text-[11px] text-ink-400">{user?.email}</p>
                        <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-brand-500">
                          {user ? roleLabel[user.role] : ""}
                        </p>
                      </div>
                      <div className="my-1 h-px bg-ink-100 dark:bg-white/10" />
                      <Link
                        to="/settings"
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-white/5"
                      >
                        <Settings className="h-4 w-4" /> Account settings
                      </Link>
                      <Link
                        to="/subjects"
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-ink-600 hover:bg-ink-50 dark:text-ink-300 dark:hover:bg-white/5"
                      >
                        <ShieldCheck className="h-4 w-4" /> My workspace
                      </Link>
                      <button
                        onClick={onLogout}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                      >
                        <LogOut className="h-4 w-4" /> Sign out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="page-container relative">
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center">
                <Spinner />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
