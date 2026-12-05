import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  BadgeCheck,
  Camera,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Label,
  PageHeader,
  Switch,
  Textarea,
} from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useToast } from "@/contexts/ToastContext";
import { formatDate, humanize } from "@/lib/utils";
import type { User } from "@/types";

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { success, error: toastError } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    bio: "",
    university_name: "",
    semester: "1",
    designation: "",
    office_hours: "",
  });
  const [passwords, setPasswords] = useState({ current_password: "", new_password: "", confirm: "" });

  useEffect(() => {
    if (!user) return;
    setForm({
      full_name: user.full_name || "",
      bio: (user.student_profile?.bio || user.teacher_profile?.bio || "") as string,
      university_name: user.student_profile?.university_name || "",
      semester: String(user.student_profile?.semester || 1),
      designation: user.teacher_profile?.designation || "",
      office_hours: user.teacher_profile?.office_hours || "",
    });
  }, [user]);

  const isStudent = user?.role === "student";
  const isTeacher = user?.role === "teacher";

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const updated = await api.patch<User>("/auth/profile", {
        full_name: form.full_name.trim(),
        bio: form.bio.trim() || null,
        ...(isStudent
          ? { university_name: form.university_name.trim() || null, semester: Number(form.semester) }
          : isTeacher
            ? { designation: form.designation.trim() || null, office_hours: form.office_hours.trim() || null }
            : {}),
      });
      setUser(updated);
      success("Profile saved", "Your changes are visible across the workspace.");
    } catch (error) {
      toastError("Could not save profile", error instanceof ApiError ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    if (!file.type.match(/^image\/(png|jpe?g|webp)$/)) {
      toastError("Unsupported image", "Use a PNG, JPG or WEBP image under 3 MB.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toastError("Image too large", "Avatars must be under 3 MB.");
      return;
    }
    setUploading(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const updated = await api.form<User>("/auth/avatar", data);
      setUser(updated);
      success("Avatar updated");
    } catch (error) {
      toastError("Upload failed", error instanceof ApiError ? error.message : undefined);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwords.new_password.length < 8) {
      toastError("Password too short", "Use at least 8 characters.");
      return;
    }
    if (passwords.new_password !== passwords.confirm) {
      toastError("Passwords do not match", "Re-enter the new password to confirm.");
      return;
    }
    setPasswordSaving(true);
    try {
      await api.post("/auth/change-password", {
        current_password: passwords.current_password,
        new_password: passwords.new_password,
      });
      success("Password updated", "Use your new password next time you sign in.");
      setPasswords({ current_password: "", new_password: "", confirm: "" });
    } catch (error) {
      toastError("Could not change password", error instanceof ApiError ? error.message : undefined);
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Settings & profile"
        description="Manage your identity, academic details, appearance and security."
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Profile details</CardTitle>
                <CardDescription>Shown to teachers and in your workspace.</CardDescription>
              </div>
              <Badge tone={user?.is_verified ? "green" : "amber"}>
                {user?.is_verified ? <><BadgeCheck className="h-3 w-3" /> Verified</> : "Verification pending"}
              </Badge>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveProfile} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name">
                    <Input value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} required minLength={2} />
                  </Field>
                  <Field label="Email">
                    <Input value={user?.email || ""} readOnly disabled className="opacity-70" />
                  </Field>
                </div>

                {isStudent && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="University">
                      <Input value={form.university_name} onChange={(event) => setForm({ ...form, university_name: event.target.value })} placeholder="Your university" />
                    </Field>
                    <Field label="Semester">
                      <Input type="number" min={1} max={12} value={form.semester} onChange={(event) => setForm({ ...form, semester: event.target.value })} />
                    </Field>
                  </div>
                )}

                {isTeacher && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Designation">
                      <Input value={form.designation} onChange={(event) => setForm({ ...form, designation: event.target.value })} placeholder="Assistant Professor" />
                    </Field>
                    <Field label="Office hours">
                      <Input value={form.office_hours} onChange={(event) => setForm({ ...form, office_hours: event.target.value })} placeholder="Mon–Wed, 2–4 pm" />
                    </Field>
                  </div>
                )}

                <Field label="Bio" hint="A short introduction shown on your profile.">
                  <Textarea value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} placeholder="Tell us about your study goals or teaching focus…" className="min-h-[100px]" />
                </Field>

                <div className="flex justify-end">
                  <Button type="submit" loading={saving}>Save changes</Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Security</CardTitle>
                <CardDescription>Use a strong password with letters and numbers.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={changePassword} className="space-y-4">
                <Field label="Current password">
                  <Input type="password" value={passwords.current_password} onChange={(event) => setPasswords({ ...passwords, current_password: event.target.value })} autoComplete="current-password" required />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="New password" hint="At least 8 characters.">
                    <Input type="password" value={passwords.new_password} onChange={(event) => setPasswords({ ...passwords, new_password: event.target.value })} autoComplete="new-password" required minLength={8} />
                  </Field>
                  <Field label="Confirm new password">
                    <Input type="password" value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} autoComplete="new-password" required minLength={8} />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" variant="outline" loading={passwordSaving}><KeyRound className="h-4 w-4" /> Update password</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col items-center py-6 text-center">
              <div className="relative">
                <Avatar name={user?.full_name || "User"} src={user?.avatar_url} size="lg" className="h-24 w-24 text-2xl" />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-brand-600 text-white shadow-md transition hover:bg-brand-500 disabled:opacity-50 dark:border-ink-900"
                  aria-label="Change avatar"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadAvatar(file);
                  }}
                />
              </div>
              <h3 className="mt-3 font-display text-base font-bold text-ink-900 dark:text-white">{user?.full_name}</h3>
              <p className="text-xs text-ink-400">{user?.email}</p>
              <Badge tone="brand" className="mt-2 capitalize"><UserRound className="h-3 w-3" /> {user?.role}</Badge>
              {uploading && <p className="mt-2 text-[10px] text-brand-500">Uploading avatar…</p>}
              <p className="mt-3 text-[10px] leading-relaxed text-ink-400">PNG, JPG or WEBP. Maximum 3 MB.</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Choose how EduMind looks.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-ink-100 p-3.5 dark:border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  {theme === "dark" ? <Moon className="h-4 w-4 text-brand-500" /> : <Sun className="h-4 w-4 text-amber-500" />}
                  <div>
                    <p className="text-xs font-semibold text-ink-800 dark:text-white">{theme === "dark" ? "Dark mode" : "Light mode"}</p>
                    <p className="text-[10px] text-ink-400">Switch the workspace theme.</p>
                  </div>
                </div>
                <Switch checked={theme === "dark"} onChange={toggle} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Account</CardTitle>
                <CardDescription>Session and identity details.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-ink-500 dark:text-ink-300">
                <Mail className="h-3.5 w-3.5 text-ink-400" /> {user?.email}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-ink-500 dark:text-ink-300">
                <ShieldCheck className="h-3.5 w-3.5 text-ink-400" /> Role: <span className="font-semibold capitalize">{user?.role}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-ink-500 dark:text-ink-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-ink-400" /> Member since {formatDate(user?.created_at)}
              </div>
              <button
                onClick={() => logout()}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
