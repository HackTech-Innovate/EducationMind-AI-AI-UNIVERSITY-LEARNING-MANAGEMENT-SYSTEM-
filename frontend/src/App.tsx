import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/layout/DashboardLayout";
import { ProtectedRoute, ScrollToTop, homeFor } from "@/components/ProtectedRoute";
import { Spinner } from "@/components/ui";

const Landing = lazy(() => import("@/pages/Landing"));
const Login = lazy(() => import("@/pages/Login"));
const Register = lazy(() => import("@/pages/Register"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const StudentDashboard = lazy(() => import("@/pages/student/Dashboard"));
const Subjects = lazy(() => import("@/pages/student/Subjects"));
const SubjectDetail = lazy(() => import("@/pages/student/SubjectDetail"));
const Materials = lazy(() => import("@/pages/student/Materials"));
const Notes = lazy(() => import("@/pages/student/Notes"));
const Tutor = lazy(() => import("@/pages/student/Tutor"));
const Exams = lazy(() => import("@/pages/student/Exams"));
const Viva = lazy(() => import("@/pages/student/Viva"));
const Evaluation = lazy(() => import("@/pages/student/Evaluation"));
const Assignments = lazy(() => import("@/pages/student/Assignments"));
const Analytics = lazy(() => import("@/pages/student/Analytics"));
const Planner = lazy(() => import("@/pages/student/Planner"));
const Settings = lazy(() => import("@/pages/student/Settings"));

const TeacherDashboard = lazy(() => import("@/pages/teacher/Dashboard"));
const TeacherStudents = lazy(() => import("@/pages/teacher/Students"));
const TeacherAssignments = lazy(() => import("@/pages/teacher/Assignments"));
const TeacherReviews = lazy(() => import("@/pages/teacher/Reviews"));

const AdminDashboard = lazy(() => import("@/pages/admin/Dashboard"));
const AdminUsers = lazy(() => import("@/pages/admin/Users"));
const AdminAcademics = lazy(() => import("@/pages/admin/Academics"));
const AdminLogs = lazy(() => import("@/pages/admin/Logs"));

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner />
    </div>
  );
}

function RootRoute() {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return <Landing />;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<RootRoute />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route
          element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute roles={["student"]}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/subjects/:subjectId" element={<SubjectDetail />} />
          <Route
            path="/materials"
            element={
              <ProtectedRoute roles={["student"]}>
                <Materials />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notes"
            element={
              <ProtectedRoute roles={["student"]}>
                <Notes />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tutor"
            element={
              <ProtectedRoute roles={["student"]}>
                <Tutor />
              </ProtectedRoute>
            }
          />
          <Route path="/exams" element={<Exams />} />
          <Route
            path="/viva"
            element={
              <ProtectedRoute roles={["student"]}>
                <Viva />
              </ProtectedRoute>
            }
          />
          <Route path="/evaluation" element={<Evaluation />} />
          <Route
            path="/assignments"
            element={
              <ProtectedRoute roles={["student"]}>
                <Assignments />
              </ProtectedRoute>
            }
          />
          <Route path="/analytics" element={<Analytics />} />
          <Route
            path="/planner"
            element={
              <ProtectedRoute roles={["student"]}>
                <Planner />
              </ProtectedRoute>
            }
          />
          <Route path="/settings" element={<Settings />} />

          <Route
            path="/teacher"
            element={
              <ProtectedRoute roles={["teacher", "admin"]}>
                <TeacherDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/students"
            element={
              <ProtectedRoute roles={["teacher", "admin"]}>
                <TeacherStudents />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/assignments"
            element={
              <ProtectedRoute roles={["teacher", "admin"]}>
                <TeacherAssignments />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/reviews"
            element={
              <ProtectedRoute roles={["teacher", "admin"]}>
                <TeacherReviews />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={["admin"]}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute roles={["admin"]}>
                <AdminUsers />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/academics"
            element={
              <ProtectedRoute roles={["admin"]}>
                <AdminAcademics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/logs"
            element={
              <ProtectedRoute roles={["admin"]}>
                <AdminLogs />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </>
  );
}
