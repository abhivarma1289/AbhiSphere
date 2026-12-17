// apps/web/src/App.tsx
import { Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { useAuthState } from "react-firebase-hooks/auth";
import { getAuth } from "firebase/auth";

// pages
import Login from "./features/auth/Login";
import Signup from "./features/auth/Signup";
import DashboardLayout from "./layouts/DashboardLayout";
import ProtectedRoute from "./routes/ProtectedRoute";
import NotesPage from "./features/notes/pages/NotesPage";
import NoteEditorPage from "./features/notes/pages/NoteEditorPage";
import MeetingsPage from "./features/meetings/pages/MeetingsPage";
import ExpensesPage from "./features/expenses/pages/ExpensesPage";
import ImportStatementPage from "./features/expenses/pages/ImportStatementPage";
import DebtsPage from "./features/debts/pages/DebtsPage";
import SyncPage from "./features/expenses/pages/SyncPage";
import SearchPage from "./features/search/SearchPage";
import VaultPage from "./features/vault/VaultPage";
import VaultDocPage from "./features/vault/VaultDocPage";
import CallPage from "./features/voice/live/CallPage";
import AiAssistantPage from "./features/ai/pages/AiAssistantPage";
import ProfilePage from "./features/profile/ProfilePage";
import ChatPage from "./features/chat/pages/ChatPage";
import HomePage from "./features/home/HomePage";
import SplashScreen from "./components/SplashScreen";

/** "/" and unknown paths → Home if logged in, else Login */
function RootRedirect() {
  const [user] = useAuthState(getAuth());
  return <Navigate to={user ? "/dashboard" : "/login"} replace />;
}

/** Tasks live inside Notes now → /dashboard/tasks(?new=1) opens Notes with the Tasks view */
function TasksRedirect() {
  const wantsNew = new URLSearchParams(window.location.search).has("new");
  return <Navigate to={`/dashboard/notes?type=task${wantsNew ? "&new=task" : ""}`} replace />;
}

/** Login / Sign up — already logged in? go straight to Home */
function PublicOnly({ children }: { children: ReactNode }) {
  const [user] = useAuthState(getAuth());
  return user ? <Navigate to="/dashboard" replace /> : <>{children}</>;
}

/**
 * A "data router" (created ONCE). It unlocks smooth View Transitions:
 * navigate(to, { viewTransition: true }) → the old page fades out while the new one fades in.
 */
const router = createBrowserRouter([
  { path: "/", element: <RootRedirect /> },
  { path: "/login", element: <PublicOnly><Login /></PublicOnly> },
  { path: "/signup", element: <PublicOnly><Signup /></PublicOnly> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <DashboardLayout />,
        children: [
          { path: "/dashboard", element: <HomePage /> },
          { path: "/dashboard/tasks", element: <TasksRedirect /> },
          { path: "/dashboard/notes", element: <NotesPage /> },
          { path: "/dashboard/notes/:id", element: <NoteEditorPage /> },
          { path: "/dashboard/meetings", element: <MeetingsPage /> },
          { path: "/dashboard/expenses", element: <ExpensesPage /> },
          { path: "/dashboard/expenses/import", element: <ImportStatementPage /> },
          { path: "/dashboard/expenses/debts", element: <DebtsPage /> },
          { path: "/dashboard/expenses/sync", element: <SyncPage /> },
          { path: "/dashboard/search", element: <SearchPage /> },
          { path: "/dashboard/vault", element: <VaultPage /> },
          { path: "/dashboard/vault/:id", element: <VaultDocPage /> },
          { path: "/dashboard/call", element: <CallPage /> }, // 📞 reminder call (from the notification)
          { path: "/dashboard/chat", element: <ChatPage /> },
          { path: "/dashboard/ai", element: <AiAssistantPage /> },
          { path: "/dashboard/profile", element: <ProfilePage /> },
        ],
      },
    ],
  },
  { path: "*", element: <RootRedirect /> },
]);

export default function App() {
  const [, loading] = useAuthState(getAuth());

  // still checking the login → a calm splash, NOT the login page for a split second (the old "flicker")
  if (loading) return <SplashScreen />;

  return (
    <Suspense fallback={<SplashScreen />}>
      <RouterProvider router={router} />
    </Suspense>
  );
}
