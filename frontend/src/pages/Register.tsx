import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, GraduationCap, UserRound } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { Button, Field, Input, Select } from "@/components/ui";
import { useAuth, type RegisterPayload } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError } from "@/lib/api";
import { homeFor } from "@/components/ProtectedRoute";
import { cn } from "@/lib/utils";

export default function Register() {
  const { register } = useAuth();
  const { error: toastError, success } = useToast();
  const navigate = useNavigate();
  const [role, setRole] = useState<"student" | "teacher">("student");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    department: "",
    university_name: "",
    course: "",
    semester: "1",
    enrollment_number: "",
    designation: "",
    employee_id: "",
  });

  const update = (key: keyof typeof form, value: string) =>
    setForm((previous) => ({ ...previous, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (form.password.length < 8) {
      setFormError("Password must be at least 8 characters.");
      return;
    }
    if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      setFormError("Password must contain both letters and numbers.");
      return;
    }
    const payload: RegisterPayload = {
      role,
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      password: form.password,
      department: form.department.trim() || undefined,
    };
    if (role === "student") {
      payload.university_name = form.university_name.trim() || undefined;
      payload.course = form.course.trim() || undefined;
      payload.semester = Number(form.semester) || 1;
      payload.enrollment_number = form.enrollment_number.trim() || undefined;
    } else {
      payload.designation = form.designation.trim() || undefined;
      payload.employee_id = form.employee_id.trim() || undefined;
    }

    setLoading(true);
    try {
      const user = await register(payload);
      success("Account created", `Welcome to EduMind AI, ${user.full_name.split(" ")[0]}.`);
      navigate(homeFor(user.role), { replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "We could not create your account. Please try again.";
      setFormError(message);
      toastError("Registration failed", message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Set up your account in under a minute."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-300">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: "student" as const, label: "Student", icon: UserRound, hint: "Learn & practise" },
            { value: "teacher" as const, label: "Teacher", icon: GraduationCap, hint: "Teach & review" },
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setRole(option.value)}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
                role === option.value
                  ? "border-brand-400 bg-brand-50/70 ring-4 ring-brand-500/10 dark:border-brand-500/50 dark:bg-brand-500/10"
                  : "border-ink-200 hover:border-brand-200 dark:border-white/10 dark:hover:border-brand-500/30",
              )}
            >
              <option.icon
                className={cn(
                  "mt-0.5 h-4 w-4",
                  role === option.value ? "text-brand-600 dark:text-brand-300" : "text-ink-400",
                )}
              />
              <div>
                <p className="text-xs font-bold text-ink-800 dark:text-white">{option.label}</p>
                <p className="text-[10px] text-ink-400">{option.hint}</p>
              </div>
            </button>
          ))}
        </div>

        {formError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">
            {formError}
          </div>
        )}

        <Field label="Full name">
          <Input
            required
            value={form.full_name}
            onChange={(event) => update("full_name", event.target.value)}
            placeholder="Aarav Sharma"
            autoComplete="name"
          />
        </Field>

        <Field label="Email address">
          <Input
            type="email"
            required
            value={form.email}
            onChange={(event) => update("email", event.target.value)}
            placeholder="you@university.edu"
            autoComplete="email"
          />
        </Field>

        <Field label="Password" hint="At least 8 characters, including letters and numbers.">
          <div className="relative">
            <Input
              type={show ? "text" : "password"}
              required
              minLength={8}
              value={form.password}
              onChange={(event) => update("password", event.target.value)}
              placeholder="Create a strong password"
              autoComplete="new-password"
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

        <Field label="Department" hint="We use this to auto-match your subjects.">
          <Input
            value={form.department}
            onChange={(event) => update("department", event.target.value)}
            placeholder="Computer Science & Engineering"
          />
        </Field>

        {role === "student" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="University">
                <Input
                  value={form.university_name}
                  onChange={(event) => update("university_name", event.target.value)}
                  placeholder="State University"
                />
              </Field>
              <Field label="Semester">
                <Select value={form.semester} onChange={(event) => update("semester", event.target.value)}>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                    <option key={value} value={value}>Semester {value}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course">
                <Input
                  value={form.course}
                  onChange={(event) => update("course", event.target.value)}
                  placeholder="B.Tech CSE"
                />
              </Field>
              <Field label="Enrollment number" hint="Optional but unique.">
                <Input
                  value={form.enrollment_number}
                  onChange={(event) => update("enrollment_number", event.target.value)}
                  placeholder="2026CSE001"
                />
              </Field>
            </div>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Designation">
              <Input
                value={form.designation}
                onChange={(event) => update("designation", event.target.value)}
                placeholder="Assistant Professor"
              />
            </Field>
            <Field label="Employee ID">
              <Input
                value={form.employee_id}
                onChange={(event) => update("employee_id", event.target.value)}
                placeholder="EMP-2041"
              />
            </Field>
          </div>
        )}

        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Create account
        </Button>
        <p className="text-center text-[10px] leading-relaxed text-ink-400">
          By creating an account you agree to use EduMind AI responsibly. AI outputs are study aids, not a
          substitute for your syllabus or instructor feedback.
        </p>
      </form>
    </AuthShell>
  );
}
