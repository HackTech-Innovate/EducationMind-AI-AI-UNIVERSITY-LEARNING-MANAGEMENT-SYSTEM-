import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { error: toastError, success } = useToast();
  const [token, setToken] = useState(params.get("token") || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (password !== confirm) {
      setFormError("The two passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/reset-password", { token: token.trim(), new_password: password });
      setDone(true);
      success("Password reset", "You can now sign in with your new password.");
      window.setTimeout(() => navigate("/login"), 1600);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not reset your password.";
      setFormError(message);
      toastError("Reset failed", message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Your reset link is valid for 30 minutes."
      footer={
        <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
          Back to sign in
        </Link>
      }
    >
      {done ? (
        <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-8 text-center dark:border-emerald-500/20 dark:bg-emerald-500/10">
          <CheckCircle2 className="h-9 w-9 text-emerald-500" />
          <p className="mt-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">Password updated</p>
          <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">Redirecting you to sign in…</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
              {formError}
            </div>
          )}
          <Field label="Reset token" hint="Pre-filled from your reset link when available.">
            <Input
              required
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste your reset token"
            />
          </Field>
          <Field label="New password" hint="At least 8 characters with letters and numbers.">
            <div className="relative">
              <Input
                type={show ? "text" : "password"}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="New password"
                className="pr-11"
                autoComplete="new-password"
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
          <Field label="Confirm new password">
            <Input
              type={show ? "text" : "password"}
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="Repeat password"
              autoComplete="new-password"
            />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={loading}>
            Update password
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
