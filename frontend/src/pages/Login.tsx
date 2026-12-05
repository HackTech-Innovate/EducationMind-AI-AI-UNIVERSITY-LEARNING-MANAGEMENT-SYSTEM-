import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, GraduationCap, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError } from "@/lib/api";
import { homeFor } from "@/components/ProtectedRoute";

const demos = [
  { role: "Student", email: "aarav@student.edumind.ai", icon: UserRound, tone: "text-brand-600 bg-brand-50 dark:bg-brand-500/10 dark:text-brand-300" },
  { role: "Teacher", email: "priya@edumind.ai", icon: GraduationCap, tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-300" },
  { role: "Admin", email: "admin@edumind.ai", icon: ShieldCheck, tone: "text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-300" },
];

export default function Login() {
  const { login } = useAuth();
  const { error: toastError, success } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");

  const from = (location.state as { from?: string } | null)?.from;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      success("Welcome back", `Signed in as ${user.full_name}.`);
      navigate(from && from !== "/login" ? from : homeFor(user.role), { replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "We could not sign you in. Please try again.";
      setFormError(message);
      toastError("Sign in failed", message);
    } finally {
      setLoading(false);
    }
  };

  const useDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("Demo@12345");
    setFormError("");
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to continue to your learning workspace."
      footer={
        <>
          New to EduMind?{" "}
          <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {formError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
            {formError}
          </div>
        )}
        <Field label="Email address">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@university.edu"
          />
        </Field>
        <Field label="Password">
          <div className="relative">
            <Input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              className="pr-11"
            />
            <button
              type="button"
              onClick={() => setShow((value) => !value)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-400 hover:text-ink-700 dark:hover:text-white"
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-ink-500 dark:text-ink-300">
            <input type="checkbox" defaultChecked className="h-3.5 w-3.5 rounded border-ink-300 accent-brand-600" />
            Keep me signed in
          </label>
          <Link to="/forgot-password" className="text-xs font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Sign in
        </Button>
      </form>

      <div className="mt-6">
        <div className="mb-3 flex items-center gap-3">
          <div className="h-px flex-1 bg-ink-100 dark:bg-white/10" />
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">Demo accounts</span>
          <div className="h-px flex-1 bg-ink-100 dark:bg-white/10" />
        </div>
        <div className="grid grid-cols-3 gap-2">
          {demos.map((demo) => (
            <button
              key={demo.role}
              type="button"
              onClick={() => useDemo(demo.email)}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-ink-100 p-2.5 text-center transition hover:border-brand-200 hover:bg-brand-50/50 dark:border-white/10 dark:hover:border-brand-500/30 dark:hover:bg-brand-500/[0.06]"
            >
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${demo.tone}`}>
                <demo.icon className="h-4 w-4" />
              </span>
              <span className="text-[10px] font-semibold text-ink-600 dark:text-ink-300">{demo.role}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
          <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-brand-400" />
          Click a role to fill the demo credentials (password Demo@12345), then press Sign in.
        </p>
      </div>
    </AuthShell>
  );
}
