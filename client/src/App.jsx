import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/common/Toast';
import ErrorBoundary from './components/common/ErrorBoundary';
import ProtectedRoute from './components/common/ProtectedRoute';
import { PageLoader } from './components/common/States';
import Sidebar from './components/layout/Sidebar';

// Route-level code splitting: each page is downloaded only when first visited.
const LoginPage          = lazy(() => import('./pages/LoginPage'));
const RegisterPage       = lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage  = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage    = lazy(() => import('./pages/VerifyEmailPage'));
const HomePage           = lazy(() => import('./pages/HomePage'));
const SettingsPage       = lazy(() => import('./pages/SettingsPage'));
const ChatPage           = lazy(() => import('./pages/ChatPage'));
const BrowsePage         = lazy(() => import('./pages/BrowsePage'));
const ComicsPage         = lazy(() => import('./pages/ComicsPage'));
const ComicDetailPage    = lazy(() => import('./pages/ComicDetailPage'));
const ReaderPage         = lazy(() => import('./pages/ReaderPage'));
const CreatorDashboard   = lazy(() => import('./pages/CreatorDashboard'));
const UserProfilePage    = lazy(() => import('./pages/UserProfilePage'));
const BookmarksPage      = lazy(() => import('./pages/BookmarksPage'));
const RecentlyReadPage   = lazy(() => import('./pages/RecentlyReadPage'));
const AdminPage          = lazy(() => import('./pages/AdminPage'));
const SearchPage         = lazy(() => import('./pages/SearchPage'));
const MessagesPage       = lazy(() => import('./pages/MessagesPage'));
const NotificationsPage  = lazy(() => import('./pages/NotificationsPage'));
const NotFoundPage       = lazy(() => import('./pages/NotFoundPage'));

function Layout({ children }) {
  const { pathname } = useLocation();
  return (
    <div style={{ display: 'flex' }}>
      <Sidebar />
      <main style={{ marginLeft: 'var(--sidebar-w)', flex: 1, minWidth: 0 }} className="pageIn" key={pathname.split('/')[1]}>
        <ErrorBoundary><Suspense fallback={<PageLoader />}>{children}</Suspense></ErrorBoundary>
      </main>
    </div>
  );
}

/* Chat-style pages manage their own scrolling */
function ChatLayout({ children }) {
  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <Sidebar />
      <div className="chatMain" style={{ marginLeft: 'var(--sidebar-w)', flex: 1, minWidth: 0, overflow: 'hidden' }}>
        <ErrorBoundary><Suspense fallback={<PageLoader />}>{children}</Suspense></ErrorBoundary>
      </div>
    </div>
  );
}

const Bare = ({ children }) => <ErrorBoundary><Suspense fallback={<PageLoader />}>{children}</Suspense></ErrorBoundary>;

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Auth */}
            <Route path="/login"                 element={<Bare><LoginPage /></Bare>} />
            <Route path="/register"              element={<Bare><RegisterPage /></Bare>} />
            <Route path="/forgot-password"       element={<Bare><ForgotPasswordPage /></Bare>} />
            <Route path="/reset-password/:token" element={<Bare><ResetPasswordPage /></Bare>} />
            <Route path="/verify-email/:token"   element={<Bare><VerifyEmailPage /></Bare>} />

            {/* Public */}
            <Route path="/"              element={<Layout><HomePage /></Layout>} />
            <Route path="/comics"        element={<Layout><ComicsPage /></Layout>} />
            <Route path="/comics/:slug"  element={<Layout><ComicDetailPage /></Layout>} />
            <Route path="/users/:username" element={<Layout><UserProfilePage /></Layout>} />
            <Route path="/search"        element={<Layout><SearchPage /></Layout>} />
            <Route path="/servers"       element={<Layout><BrowsePage /></Layout>} />
            <Route path="/comics/:slug/chapters/:chapterId" element={<Bare><ReaderPage /></Bare>} />

            {/* Logged-in */}
            <Route path="/settings"      element={<ProtectedRoute><Layout><SettingsPage /></Layout></ProtectedRoute>} />
            <Route path="/bookmarks"     element={<ProtectedRoute><Layout><BookmarksPage /></Layout></ProtectedRoute>} />
            <Route path="/history"       element={<ProtectedRoute><Layout><RecentlyReadPage /></Layout></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><Layout><NotificationsPage /></Layout></ProtectedRoute>} />
            <Route path="/creator/dashboard" element={<ProtectedRoute><Layout><CreatorDashboard /></Layout></ProtectedRoute>} />
            <Route path="/chat"          element={<ProtectedRoute><ChatLayout><ChatPage /></ChatLayout></ProtectedRoute>} />
            <Route path="/messages"                 element={<ProtectedRoute><ChatLayout><MessagesPage /></ChatLayout></ProtectedRoute>} />
            <Route path="/messages/:conversationId" element={<ProtectedRoute><ChatLayout><MessagesPage /></ChatLayout></ProtectedRoute>} />

            {/* Staff */}
            <Route path="/admin" element={<ProtectedRoute minRole="moderator"><Layout><AdminPage /></Layout></ProtectedRoute>} />

            <Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Layout><NotFoundPage /></Layout>} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
