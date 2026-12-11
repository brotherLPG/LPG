import { useEffect, useState } from "react";
import { AlertCircle, LoaderCircle, Sun, Moon } from "lucide-react";
import logo from "../../assets/Images/logo.jpeg";
import loginpimage from "../../assets/Images/loginpage.jpg";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../utils/GlobalToast";
import { useLogin } from "../../queries/auth/auth.queries";
import { getCurrentUser } from "../../api/auth.api";
import { useTheme } from "../../contexts/ThemeContext";
import { endBrowserSession, hasOfflineProfile, saveOfflineVerifier, unlockOffline } from "../../offline/session";
import { afterOnlineLogin } from "../../offline/httpOffline";

function Login() {
  const navigate = useNavigate();
  const toast = useToast();
  const loginMutation = useLogin();
  const { isDark, toggleTheme } = useTheme();

  const [showPassword, setShowPassword] = useState(false);
  const [canUnlockOffline, setCanUnlockOffline] = useState(false);
  const [restoringSession, setRestoringSession] = useState(() =>
    Boolean(localStorage.getItem("token") || localStorage.getItem("refreshToken"))
  );

  useEffect(() => {
    hasOfflineProfile().then(setCanUnlockOffline);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    const refreshToken = localStorage.getItem("refreshToken");
    if (!token && !refreshToken) return undefined;

    let cancelled = false;
    let leaving = false;

    const openDashboard = () => {
      if (cancelled) return false;
      if (!localStorage.getItem("token") && !localStorage.getItem("refreshToken")) return false;
      leaving = true;
      navigate("/Dashboard", { replace: true });
      return true;
    };

    (async () => {
      try {
        if (navigator.onLine) {
          await Promise.race([
            getCurrentUser({ authCheck: true }),
            new Promise((_, reject) => {
              window.setTimeout(() => reject(new Error("timeout")), 8000);
            }),
          ]);
        }
        openDashboard();
      } catch (error) {
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          endBrowserSession();
          return;
        }
        openDashboard();
      } finally {
        if (!cancelled && !leaving) setRestoringSession(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate]);
  const [form, setForm] = useState({
    emailAddress: "",
    password: "",
  });

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!navigator.onLine) {
      const unlocked = await unlockOffline(form.emailAddress, form.password);
      if (!unlocked.ok) {
        toast.error(unlocked.message);
        return;
      }
      navigate("/Dashboard", { replace: true });
      toast.success("Offline session unlocked.");
      return;
    }

    loginMutation.mutate(form, {
      onSuccess: async () => {
        const user = JSON.parse(localStorage.getItem("user") || "null");
        await saveOfflineVerifier({
          email: form.emailAddress,
          password: form.password,
          user,
        });
        afterOnlineLogin();
        navigate("/Dashboard", { replace: true });
        toast.success("Login successful!");
      },
      onError:(error)=>{
        toast.error(error?.response?.data?.message || "Login failed. Please try again.");
      }
    });
  };

  if (restoringSession) {
    return (
      <main className="flex min-h-screen w-full items-center justify-center bg-white dark:bg-gray-900">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-500 dark:text-gray-400">
          <LoaderCircle className="h-5 w-5 animate-spin text-blue-600" />
          Checking your session...
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen w-full bg-white dark:bg-gray-900">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="fixed right-4 top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-gray-300 shadow-sm transition-colors hover:bg-slate-50 dark:hover:bg-gray-700"
      >
        {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
      <section className="grid w-full lg:grid-cols-2">
        {/* Left Panel - Branding */}
        <div
          className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden bg-cover bg-bottom bg-no-repeat "
          style={{ backgroundImage: `url(${loginpimage})` }}
        >
          {/* Overlay */}
          <div className="absolute inset-0 bg-black/60" />

          {/* Decorative elements */}
          <div className="absolute inset-0 overflow-hidden">
            <div className="absolute top-20 right-20 w-64 h-64 rounded-full border border-white/10" />
            <div className="absolute top-40 right-40 w-32 h-32 rounded-full border border-white/10" />
            <div className="absolute bottom-32 left-32 w-48 h-48 rounded-full border border-white/10" />
            <div className="absolute top-1/3 left-1/4 w-2 h-32 bg-white/10 rounded-full" />
            <div className="absolute bottom-1/4 right-1/3 w-2 h-24 bg-white/10 rounded-full" />
          </div>

          <div className="relative z-10 flex items-center gap-3"></div>

          <div className="relative z-10">
            <img
              src={logo}
              alt="Logo"
              className="h-16 w-16 border rounded-sm object-cover"
            />
            <h1 className="text-5xl font-bold text-white leading-tight mb-3">
              Brother LPG
            </h1>
            <p className="text-xl text-white/90">
              Pakistan's leading LPG cylinder management system
            </p>
          </div>
        </div>

        {/* Right Panel - Form */}
        <div className="flex items-center justify-center py-2 bg-white dark:bg-gray-900 w-full">
          <div>
            {/* Desktop Logo */}
            <div className="mb-6 hidden lg:flex items-center">
              <img
                src={logo}
                alt="Logo"
                className="h-10 w-10 border rounded-sm"
              />
            </div>

            <p className="text-sm font-bold text-accent-blue">Welcome back</p>
            <h2 className="mt-1 text-4xl font-bold text-BLUE-dark">
              Sign in to your account
            </h2>
            <p className="mt-2 text-sm text-tertiary">
              Access your LPG plant operations, inventory, and reports securely.
            </p>
            {!navigator.onLine && canUnlockOffline && (
              <p className="mt-3 text-sm font-medium text-amber-700">
                No internet. Enter the same password to unlock this computer.
              </p>
            )}

            {loginMutation.isError && (
              <div className="mt-6 p-4 rounded-xl flex items-start gap-3 bg-error-light border border-error-light">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-error" />
                <div>
                  <p className="font-semibold text-sm text-error">
                    Access Denied
                  </p>
                  <p className="text-sm mt-1 text-error-dark">
                    {loginMutation?.error?.response?.data?.message || "Something went wrong. Please try again."}
                  </p>
                </div>
              </div>
            )}

            <div className="bg-[white] dark:bg-gray-800 shadow-2xl shadow-[#0F172A1A] rounded-lg p-6">
              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <label className="block">
                  <span className="block text-sm font-semibold mb-2 text-slate-900 dark:text-gray-100">
                    Email Address
                  </span>
                  <input
                    required
                    type="email"
                    name="emailAddress"
                    placeholder="ri.ahmad@overlandlpg.pk"
                    className="w-full rounded-lg border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 py-2.5 px-4 text-sm font-normal outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    value={form.emailAddress}
                    onChange={handleChange}
                  />
                </label>

                <label className="block">
                  <span className="block text-sm font-semibold mb-2 text-slate-900 dark:text-gray-100">
                    Password
                  </span>
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-300 dark:border-gray-600 bg-white dark:bg-gray-900 py-2.5 px-4 pr-20 text-sm font-normal outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      value={form.password}
                      onChange={handleChange}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors text-sm font-medium"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-slate-300 dark:border-gray-600 text-blue-600 dark:text-blue-400 focus:ring-blue-500"
                    />
                    <span className="text-BLUE-dark">Remember me</span>
                  </label>
                  {/* <button
                    type="button"
                    className="font-semibold hover:underline text-accent-blue"
                  >
                    Forgot Password?
                  </button> */}
                </div>

                <button
                  type="submit"
                  disabled={loginMutation.isPending}
                  className="flex w-full items-center justify-center gap-2 rounded-lg py-3 font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed bg-blue-600"
                >
                  {loginMutation.isPending ? (
                    <div className="flex items-center gap-2">
                      <LoaderCircle className="h-5 w-5 animate-spin" /> Signing
                      in...
                    </div>
                  ) : (
                    "Sign In"
                  )}
                </button>
              </form>

              <div className="mt-6 flex items-center gap-4">
                <div className="flex-1 h-px bg-slate-200 dark:bg-gray-700"></div>
                <span className="text-sm text-slate-400 dark:text-gray-500">or</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-gray-700"></div>
              </div>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  className="text-sm text-tertiary hover:underline"
                >
                  Contact Administrator for Account Access
                </button>
              </div>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => navigate("/public/logs")}
                  className="text-sm font-medium text-accent-blue hover:underline"
                >
                  View Server Logs
                </button>
              </div>
            </div>

            <div className="mt-3 text-center">
              <p className="text-sm text-[#6B7280] dark:text-gray-400">
                Authorized personnel only. Activities are recorded under
                Pakistan Cybersecurity Law.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default Login;
