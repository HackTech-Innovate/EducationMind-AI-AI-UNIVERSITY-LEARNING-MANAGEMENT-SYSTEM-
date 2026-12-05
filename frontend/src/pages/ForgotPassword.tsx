import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, KeyRound, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/contexts/ToastContext";

interface ForgotResponse {
  message: string;
  dev_reset_token?: string;
  reset_url?: string;
}

export default function ForgotPassword() {
  const { error: toastError } = useToast();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ForgotResponse | null>(null);
  const [formError, setFormError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    setLoading(true);
    try {
      const response = await api.post<ForgotResponse>("/auth/forgot-password", { email: email.trim() });
      setResult(response);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Could not request a reset link.";
      setFormError(message);
      toastError("Request failed", message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your account email and we'll create a secure reset link."
      footer={
        <>
          Remembered it?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Back to sign in
          </Link>
        </>
      }
    >
      {result ? (
        <div className="space-y-4">
          <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-6 text-center dark:border-emerald-500/20 dark:bg-emerald-500/10">
            <MailCheck className="h-8 w-8 text-emerald-500" />
            <p className="mt-3 text-sm font-semibold text-emerald-900 dark:text-emerald-200">{result.message}</p>
            <p className="mt-1 text-xs leading-relaxed text-emerald-700/80 dark:text-emerald-300/80">
              If this is a development deployment, the reset link is shown below instead of being emailed.
            </p>
          </div>
          {result.reset_url && (
            <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-4 dark:border-brand-500/20 dark:bg-brand-500/10">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300">
                <KeyRound className="h-3.5 w-3.5" /> Development reset link
              </p>
              <Link
                to={`/reset-password?token=${result.dev_reset_token}`}
                className="mt-2 block break-all text-xs font-medium text-brand-600 underline underline-offset-2 dark:text-brand-300"
              >
                {result.reset_url}
              </Link>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
              {formError}
            </div>
          )}
          <Field label="Email address">
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@university.edu"
              autoComplete="email"
            />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={loading}>
            Create reset link <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
