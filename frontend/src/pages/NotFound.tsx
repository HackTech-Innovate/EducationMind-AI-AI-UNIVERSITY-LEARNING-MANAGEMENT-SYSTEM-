import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { Button } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { homeFor } from "@/components/ProtectedRoute";

export default function NotFound() {
  const { user } = useAuth();
  return (
    <div className="study-canvas flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-gradient text-white shadow-glow">
        <Compass className="h-8 w-8" />
      </div>
      <p className="mt-6 font-display text-6xl font-extrabold tracking-tight text-ink-950 dark:text-white">404</p>
      <h1 className="mt-2 font-display text-xl font-bold text-ink-800 dark:text-ink-100">This page took a study break</h1>
      <p className="mt-2 max-w-sm text-sm text-ink-400">
        The page you are looking for does not exist, or it may have moved.
      </p>
      <div className="mt-6 flex gap-2">
        <Link to={user ? homeFor(user.role) : "/"}>
          <Button>
            <ArrowLeft className="h-4 w-4" /> {user ? "Back to workspace" : "Back to home"}
          </Button>
        </Link>
      </div>
    </div>
  );
}
