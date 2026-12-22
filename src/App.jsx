import { useCallback, useEffect, useState } from 'react';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '@/components/ui/toaster';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import { authApi } from './api/localClient';
import LoginGate from './components/altcld/LoginGate';
import PageNotFound from './lib/PageNotFound';
import ScrollToTop from './components/ScrollToTop';
import Dashboard from './pages/Dashboard';

function App() {
  const [authStatus, setAuthStatus] = useState(null);

  const refreshAuth = useCallback(async () => {
    try {
      const status = await authApi.status();
      setAuthStatus(status);
    } catch {
      // If the API is unreachable locally, let Dashboard render its normal retry state.
      setAuthStatus({ authRequired: false, authenticated: true, misconfigured: false });
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
    const onUnauthorized = () => {
      setAuthStatus((prev) => ({
        ...(prev || {}),
        authRequired: true,
        authenticated: false,
        misconfigured: false,
      }));
    };
    window.addEventListener('altcld:unauthorized', onUnauthorized);
    return () => window.removeEventListener('altcld:unauthorized', onUnauthorized);
  }, [refreshAuth]);

  const handleLogout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      await refreshAuth();
    }
  }, [refreshAuth]);

  const showGate = authStatus && (authStatus.misconfigured || (authStatus.authRequired && !authStatus.authenticated));

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {!authStatus ? (
        <div className="min-h-screen bg-frame" />
      ) : showGate ? (
        <LoginGate
          status={authStatus}
          onAuthenticated={refreshAuth}
          onRetry={refreshAuth}
        />
      ) : (
        <Router>
          <ScrollToTop />
          <Routes>
            <Route
              path="/"
              element={<Dashboard authRequired={Boolean(authStatus.authRequired)} onLogout={handleLogout} />}
            />
            <Route path="*" element={<PageNotFound />} />
          </Routes>
        </Router>
      )}
      <Toaster />
    </ThemeProvider>
  );
}

export default App;
