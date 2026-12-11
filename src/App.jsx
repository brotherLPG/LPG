import './App.css';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import Sidebar from './components/Sidebar';
import PageRouter from './routes/PageRouter';
import CalculatorWidget from './components/CalculatorWidget';
import ErpGuide from './components/chat/ErpGuide';
import { ToastProvider } from './utils/GlobalToast';
import logo from './assets/Images/logo.jpeg';

const PUBLIC_PATHS = ['/', '/registration', '/public/logs'];

function hasAuthTokens() {
  if (localStorage.getItem('token') && localStorage.getItem('refreshToken')) return true;
  return sessionStorage.getItem('offlineSession') === '1';
}

function App() {
  const location = useLocation();
  const isPublicPage = PUBLIC_PATHS.includes(location.pathname);
  const isAuthenticated = hasAuthTokens();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const content = document.getElementById('app-content');
    if (!content) return undefined;

    const desktop = window.matchMedia('(min-width: 1024px)').matches;
    if (!isSidebarOpen || desktop) {
      content.style.overflow = '';
      return undefined;
    }

    content.style.overflow = 'hidden';
    return () => {
      content.style.overflow = '';
    };
  }, [isSidebarOpen]);

  if (!isAuthenticated && !isPublicPage) {
    return <Navigate to="/" replace />;
  }

  return (
    <ToastProvider>
      <div className="flex h-dvh bg-gray-100 dark:bg-gray-950 overflow-hidden">
        {!isPublicPage && (
          <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} />
        )}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {!isPublicPage && (
            <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3 shadow-sm dark:border-gray-800 dark:bg-gray-900 lg:hidden">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open navigation"
                aria-expanded={isSidebarOpen}
                aria-controls="app-sidebar"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <img src={logo} alt="" className="h-8 w-8 rounded-md object-cover" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-gray-100">
                  Brother LPG
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-gray-400">
                  ERP Management
                </p>
              </div>
            </header>
          )}
          <PageRouter />
        </div>

        {/* Floating ERP widgets mounted once in signed-in app shell */}
        {!isPublicPage && (
          <>
            <CalculatorWidget />
            <ErpGuide />
          </>
        )}
      </div>
    </ToastProvider>
  );
}

export default App;
