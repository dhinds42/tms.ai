import LoadingSkeleton from '@/components/design-system/LoadingSkeleton';
import ErrorBoundary from '@/components/providers/ErrorBoundary';
import './App.css'
import { useEffect } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import { setupIframeMessaging } from './lib/iframe-messaging';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

setupIframeMessaging();

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <main id="main" tabIndex={-1}>{children}</main>;

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, isAuthenticated, navigateToLogin } = useAuth();
  useEffect(() => {
    if (!isLoadingAuth && !isLoadingPublicSettings && !isAuthenticated && authError?.type !== 'user_not_registered') navigateToLogin();
  }, [isLoadingAuth, isLoadingPublicSettings, isAuthenticated, authError?.type, navigateToLogin]);

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return <LoadingSkeleton message="Opening your workspace" />;
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      return null;
    }
  }

  if (!isAuthenticated) return <div role="status" className="p-8 text-center">Sign in to open your workspace.</div>;

  // Render the main app
  return (
    <><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded focus:bg-white focus:p-4 focus:text-blue-800">Skip to main</a>
    <LayoutWrapper currentPageName={mainPageKey}>
      <Routes>
        <Route path="/" element={<ErrorBoundary key="home"><MainPage /></ErrorBoundary>} />
        {Object.entries(Pages).map(([path, Page]) => (
          <Route key={path} path={`/${path}`} element={<ErrorBoundary key={path}><Page /></ErrorBoundary>} />
        ))}
        <Route path="*" element={<ErrorBoundary key="not-found"><PageNotFound /></ErrorBoundary>} />
      </Routes>
    </LayoutWrapper></>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <AuthenticatedApp />
        </Router>
        <Toaster />
        <VisualEditAgent />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
