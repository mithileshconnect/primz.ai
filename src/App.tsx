import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './lib/auth';
import Landing from './pages/Landing';
import AuthPage from './pages/AuthPage';
import Workspace from './pages/Workspace';
import ClipStudio from './pages/ClipStudio';

function AuthRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center bg-ink text-xs text-muted">Loading…</div>;
  return user ? <Navigate to="/clip-studio" replace /> : children;
}

function ProtectedClipStudio() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center bg-ink text-xs text-muted">Loading…</div>;
  return user ? <ClipStudio /> : <Navigate to="/login" replace />;
}

function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center bg-ink text-xs text-muted">Loading…</div>;
  return user ? <Workspace /> : <Navigate to="/login" replace />;
}

export default function App() {
  return <AuthProvider><Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<AuthRoute><AuthPage mode="login" /></AuthRoute>} />
    <Route path="/signup" element={<AuthRoute><AuthPage mode="signup" /></AuthRoute>} />
    <Route path="/reset-password" element={<AuthPage mode="reset" />} />
    <Route path="/clip-studio" element={<ProtectedClipStudio />} />
    <Route path="*" element={<ProtectedRoute />} />
  </Routes></AuthProvider>;
}
