import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import type { PublicUser } from '../types';
import {
  fetchAuthConfigApi,
  googleDemoSignInApi,
  googleSignInCredentialApi,
  loginApi,
  sendOtpApi,
  signupApi,
  verifyOtpApi,
} from '../api';
import { TwiggyLogo } from './TwiggyLogo';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
            ux_mode?: 'popup' | 'redirect';
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;
function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;
  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[data-twiggy-gis="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.twiggyGis = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Google Sign-In could not load (blocked by browser or preview frame).'));
    };
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

const DEMO_GOOGLE_ACCOUNTS = [
  { name: 'Aarav Sharma', email: 'aarav.demo@gmail.com', initial: 'A', color: 'bg-indigo-600' },
  { name: 'Priya Nair', email: 'priya.demo@gmail.com', initial: 'P', color: 'bg-emerald-600' },
  { name: 'Rohan Mehta', email: 'rohan.demo@gmail.com', initial: 'R', color: 'bg-amber-600' },
] as const;

interface Props {
  open: boolean;
  defaultCity?: string;
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

export function AuthModal({ open, defaultCity, onClose, onAuthenticated }: Props) {
  const [authTab, setAuthTab] = useState<'email' | 'otp'>('email');
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  // Email/Username tab state
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');

  // Mobile + OTP tab state
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | null>(null);

  // Google sign-in state
  const [googlePickerOpen, setGooglePickerOpen] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [googleConfigLoaded, setGoogleConfigLoaded] = useState(false);
  const [googleWidgetFailed, setGoogleWidgetFailed] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState('');
  const [customGoogleName, setCustomGoogleName] = useState('');
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const activeCity = defaultCity && defaultCity !== 'All Cities' ? defaultCity : 'Bengaluru';

  useEffect(() => {
    if (!open) return;
    setError('');
    setGooglePickerOpen(false);
    setGoogleWidgetFailed(false);
    let cancelled = false;
    fetchAuthConfigApi()
      .then((cfg) => {
        if (!cancelled) {
          setGoogleClientId(cfg.googleClientId || null);
          setGoogleConfigLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGoogleClientId(null);
          setGoogleConfigLoaded(true);
        }
      });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (googlePickerOpen) setGooglePickerOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, googlePickerOpen]);

  useEffect(() => {
    if (!open || googlePickerOpen || !googleClientId) return;
    const container = googleBtnRef.current;
    if (!container) return;
    let cancelled = false;
    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          ux_mode: 'popup',
          callback: async (response) => {
            if (!response.credential) {
              setError('Google did not return a sign-in token. Please try again.');
              return;
            }
            setError('');
            setLoading(true);
            try {
              const res = await googleSignInCredentialApi(response.credential, activeCity);
              onAuthenticated(res.token, res.user);
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
            } finally {
              setLoading(false);
            }
          },
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: Math.min(360, googleBtnRef.current.parentElement?.clientWidth || 340),
        });
      })
      .catch(() => {
        if (!cancelled) setGoogleWidgetFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, googlePickerOpen, googleClientId, activeCity, onAuthenticated, onClose]);

  if (!open) return null;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await loginApi(identifier.trim(), password);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await signupApi({
          name: name.trim(),
          email: email.trim(),
          password,
          city: activeCity,
        });
        onAuthenticated(res.token, res.user);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setLoading(true);
    try {
      const res = await sendOtpApi(digits);
      setOtpSent(true);
      setDemoOtp(res.demo_otp);
      setOtpInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setError('Enter the 6-digit OTP.');
      return;
    }
    setLoading(true);
    try {
      const res = await verifyOtpApi(digits, otpInput.trim(), activeCity);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAccountSelect = async (acct: { name: string; email: string }) => {
    setError('');
    setLoading(true);
    try {
      const res = await googleDemoSignInApi({
        name: acct.name,
        email: acct.email,
        city: activeCity,
      });
      onAuthenticated(res.token, res.user);
      setGooglePickerOpen(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in with Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAccount = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await loginApi('demo@twiggy.app', 'Demo@1234');
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign into demo account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={googlePickerOpen ? 'Choose a Google account' : 'Sign in to Twiggy'}
    >
      <div
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {googlePickerOpen ? (
        <div className="relative z-10 w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGooglePickerOpen(false)}
                aria-label="Back to sign in"
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Choose an account
                </h2>
                <p className="text-[11px] text-slate-500">
                  to continue to Twiggy
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              Demo Google Sign-In
            </span>
          </div>

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
            {DEMO_GOOGLE_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleAccountSelect(acct)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${acct.color}`}
                >
                  {acct.initial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{acct.name}</p>
                  <p className="truncate text-xs text-slate-500">{acct.email}</p>
                </div>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customGoogleEmail.trim() || !customGoogleName.trim()) return;
              void handleGoogleAccountSelect({
                name: customGoogleName.trim(),
                email: customGoogleEmail.trim(),
              });
            }}
            className="space-y-2 border-t border-slate-100 pt-3"
          >
            <p className="text-[11px] font-semibold text-slate-500">
              Or use another email
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Your name"
                value={customGoogleName}
                onChange={(e) => setCustomGoogleName(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
              />
              <input
                type="email"
                placeholder="you@gmail.com"
                value={customGoogleEmail}
                onChange={(e) => setCustomGoogleEmail(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#FC8019] focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !customGoogleEmail.trim() || !customGoogleName.trim()}
              className="w-full rounded-full bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Continue
            </button>
          </form>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <TwiggyLogo size={36} />
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {authTab === 'otp'
                    ? 'Sign in with Mobile'
                    : mode === 'login'
                      ? 'Welcome back'
                      : 'Join Twiggy'}
                </h2>
                <p className="text-xs text-slate-500">
                  Fast sign-in. Add your delivery address at checkout.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in"
              className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Auth Method Tabs */}
          <div className="grid grid-cols-2 rounded-full bg-slate-100 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'email'}
              onClick={() => {
                setAuthTab('email');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition cursor-pointer ${
                authTab === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              Email / Password
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authTab === 'otp'}
              onClick={() => {
                setAuthTab('otp');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition cursor-pointer ${
                authTab === 'otp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              Mobile OTP
            </button>
          </div>

          {authTab === 'email' ? (
            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <div className="space-y-1">
                  <label htmlFor="auth-name" className="text-xs font-bold text-slate-700">
                    Name / Username
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019] focus:bg-white"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="auth-identifier" className="text-xs font-bold text-slate-700">
                  {mode === 'login' ? 'Email or Username' : 'Email'}
                </label>
                <input
                  id="auth-identifier"
                  type={mode === 'login' ? 'text' : 'email'}
                  required
                  autoComplete="email"
                  value={mode === 'login' ? identifier : email}
                  onChange={(e) =>
                    mode === 'login' ? setIdentifier(e.target.value) : setEmail(e.target.value)
                  }
                  placeholder={mode === 'login' ? 'you@example.com or username' : 'you@example.com'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019] focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="auth-password" className="text-xs font-bold text-slate-700">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? 6 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019] focus:bg-white"
                />
              </div>

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FC8019] py-3 text-sm font-extrabold text-white shadow-md shadow-orange-500/20 transition hover:bg-[#E86D0A] disabled:opacity-50 cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>

              <p className="text-center text-xs text-slate-500">
                {mode === 'login' ? 'New to Twiggy? ' : 'Already have an account? '}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'signup' : 'login');
                    setError('');
                  }}
                  className="font-bold text-[#FC8019] hover:underline cursor-pointer"
                >
                  {mode === 'login' ? 'Create account' : 'Sign in'}
                </button>
              </p>
            </form>
          ) : !otpSent ? (
            <form onSubmit={handleSendOtp} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="auth-phone" className="text-xs font-bold text-slate-700">
                  Mobile Number
                </label>
                <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 focus-within:border-[#FC8019] focus-within:bg-white">
                  <span className="border-r border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-700">
                    +91
                  </span>
                  <input
                    id="auth-phone"
                    type="tel"
                    required
                    maxLength={10}
                    inputMode="numeric"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    className="w-full bg-transparent px-3 py-2.5 text-sm font-semibold tracking-wide outline-none tabular-nums"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FC8019] py-3 text-sm font-extrabold text-white shadow-md shadow-orange-500/20 transition hover:bg-[#E86D0A] disabled:opacity-50 cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Send OTP
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Sent to <strong className="text-slate-900">+91 {phone}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setDemoOtp(null);
                    setOtpInput('');
                    setError('');
                  }}
                  className="font-bold text-[#FC8019] hover:underline cursor-pointer"
                >
                  Change
                </button>
              </div>

              {demoOtp && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />
                    <span>
                      Demo OTP: <strong className="font-extrabold tracking-widest tabular-nums">{demoOtp}</strong>{' '}
                      <span className="font-normal text-emerald-700">(no SMS sent)</span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpInput(demoOtp)}
                    className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#16A34A] border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                  >
                    Fill
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="auth-otp" className="text-xs font-bold text-slate-700">
                  Enter 6-digit OTP
                </label>
                <input
                  id="auth-otp"
                  type="text"
                  required
                  maxLength={6}
                  inputMode="numeric"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-lg font-extrabold tracking-[0.45em] outline-none focus:border-[#FC8019] focus:bg-white tabular-nums"
                />
              </div>

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#16A34A] py-3 text-sm font-extrabold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Verify & Sign In
              </button>
            </form>
          )}

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 border-t border-slate-200/80" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              or
            </span>
            <div className="flex-1 border-t border-slate-200/80" />
          </div>

          {/* Google Sign-In Button */}
          {googleClientId && !googleWidgetFailed ? (
            <div className="space-y-1.5">
              <div
                ref={googleBtnRef}
                className="flex min-h-[42px] w-full items-center justify-center"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={loading || !googleConfigLoaded}
                onClick={() => {
                  setError('');
                  setGooglePickerOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2.5 rounded-full border border-slate-200 bg-white py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50 hover:border-slate-300 disabled:opacity-60 cursor-pointer"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Continue with Google
              </button>
              {googleWidgetFailed ? (
                <p className="text-center text-[10px] text-amber-700">
                  Google popup is blocked in this embedded frame. Use Demo Google, Email, or Mobile OTP.
                </p>
              ) : googleConfigLoaded && !googleClientId ? (
                <p className="text-center text-[10px] text-slate-400">
                  Demo Google picker active · Add GOOGLE_CLIENT_ID in Production env for live OAuth
                </p>
              ) : null}
            </div>
          )}

          {/* Subtle demo helper */}
          <div className="flex flex-col items-center gap-1.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleDemoAccount()}
              className="text-xs font-semibold text-slate-500 hover:text-[#FC8019] transition cursor-pointer"
            >
              Try demo account (demo@twiggy.app · ₹2,500 Wallet)
            </button>
            <p className="inline-flex items-center gap-1 text-[10px] text-slate-400">
              <ShieldCheck className="h-3 w-3 text-[#16A34A]" />
              New accounts start with ₹0 Twiggy Wallet · Top up anytime in Test Mode
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
