import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  KeyRound,
  LogIn,
  Mail,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';
import { LoginPortal, useAuth } from '../contexts/AuthContext';
import { ROLE_LABELS } from '../types/clinic';
import { btnPrimary, btnSecondary, FormField, inputClass } from '../components/ui';

export default function LoginPage({ portal }: { portal?: LoginPortal }) {
  const {
    firebaseUser,
    profile,
    authReady,
    authError,
    publicClinic,
    signInWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    signOut,
    clearAuthError,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isDoctorPortal = portal === 'doctor';

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    if (!email.trim() || !password) {
      setLocalError('Enter both email address and password.');
      return;
    }
    setBusy(true);
    try {
      const prof = await signInWithEmail(email, password, portal);
      if (prof.status === 'active') {
        navigate('/app/dashboard', { replace: true });
      }
    } catch {
      // authError rendered inline
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    if (!email.trim()) {
      setLocalError('Enter your registered email address first.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setResetSent(true);
    } catch {
      // authError rendered inline
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    clearAuthError();
    setBusy(true);
    try {
      const prof = await signInWithGoogle(portal);
      if (prof.status === 'active') {
        navigate('/app/dashboard', { replace: true });
      }
    } catch {
      // authError rendered inline
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <p className="text-sm text-muted">Checking session...</p>
      </div>
    );
  }

  // Already signed-in states
  const renderSessionState = () => {
    if (firebaseUser && profile?.status === 'pending') {
      return (
        <div className="mt-6 pt-6 border-t border-border-hairline space-y-4">
          <div className="flex items-start gap-3 text-sm">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-ink">Account awaiting approval</p>
              <p className="text-xs text-muted mt-1 leading-relaxed">
                Signed in as <span className="text-ink font-medium">{profile.email}</span> ({ROLE_LABELS[profile.role]}). Ask the Doctor to activate your role in Settings &rarr; Users &amp; Roles.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => signOut()} className={btnSecondary + ' w-full'}>
            Sign Out
          </button>
        </div>
      );
    }
    if (firebaseUser && profile?.status === 'inactive') {
      return (
        <div className="mt-6 pt-6 border-t border-border-hairline space-y-4">
          <p className="text-sm text-red-600 dark:text-red-400">
            This account is deactivated. Contact the Doctor / Clinic Administrator.
          </p>
          <button type="button" onClick={() => signOut()} className={btnSecondary + ' w-full'}>
            Sign Out
          </button>
        </div>
      );
    }
    if (firebaseUser && profile?.status === 'active') {
      return (
        <div className="mt-6 pt-6 border-t border-border-hairline space-y-3">
          <p className="text-sm text-ink">
            Signed in as <span className="font-semibold">{profile.displayName}</span>
            <span className="text-muted"> &middot; {ROLE_LABELS[profile.role]}</span>
          </p>
          <button type="button" onClick={() => navigate('/app/dashboard')} className={btnPrimary + ' w-full'}>
            Continue to Dashboard
          </button>
          <button type="button" onClick={() => signOut()} className={btnSecondary + ' w-full'}>
            Sign Out
          </button>
        </div>
      );
    }
    return null;
  };

  const sessionBlock = renderSessionState();

  // Portal chooser when visiting /login directly
  if (!portal) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col justify-between p-6">
        <div className="max-w-2xl w-full mx-auto">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-deep mb-8">
            <ArrowLeft className="w-4 h-4" />
            Back to clinic website
          </Link>

          <div className="mb-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-deep">
              {publicClinic.clinicName}
            </h1>
            <p className="text-sm text-muted mt-1.5">
              Choose your authorised sign-in portal to continue.
            </p>
          </div>

          {sessionBlock ? (
            <div className="bg-surface border border-border-hairline rounded-xl p-7">{sessionBlock}</div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-5">
              <Link
                to="/login/doctor"
                className="group bg-surface border border-border-hairline hover:border-deep rounded-xl p-7 flex flex-col justify-between gap-6 transition-colors"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-deep text-white flex items-center justify-center mb-5">
                    <Stethoscope className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-deep">DOCTOR LOGIN</h2>
                  <p className="text-sm text-muted mt-2 leading-relaxed">
                    Full access to consultations, private notes, prescriptions, payments, reports, and staff management.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-deep group-hover:translate-x-0.5 transition-transform">
                  Open Doctor Portal
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>

              <Link
                to="/login/staff"
                className="group bg-surface border border-border-hairline hover:border-primary rounded-xl p-7 flex flex-col justify-between gap-6 transition-colors"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-primary text-white flex items-center justify-center mb-5">
                    <Users className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-primary">STAFF LOGIN</h2>
                  <p className="text-sm text-muted mt-2 leading-relaxed">
                    Operational access for OPD queue tokens, patient registration, follow-ups, pharmacy stock, and viewing prescriptions.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                  Open Staff Portal
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-muted mt-8">
          Protected by Firebase Authentication &amp; database-enforced role security rules.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-between p-6">
      <div className="max-w-md w-full mx-auto">
        <div className="flex items-center justify-between gap-4 mb-8">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-deep">
            <ArrowLeft className="w-4 h-4" />
            Clinic Website
          </Link>
          <Link
            to={isDoctorPortal ? '/login/staff' : '/login/doctor'}
            className="text-xs font-medium text-primary hover:underline"
          >
            Switch to {isDoctorPortal ? 'Staff Login' : 'Doctor Login'}
          </Link>
        </div>

        <div className="bg-surface border border-border-hairline rounded-xl p-7 sm:p-8">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center mb-5 ${
              isDoctorPortal ? 'bg-deep text-white' : 'bg-primary text-white'
            }`}
          >
            {isDoctorPortal ? <Stethoscope className="w-6 h-6" /> : <Users className="w-6 h-6" />}
          </div>
          <p className={`text-xs font-semibold uppercase tracking-wide ${isDoctorPortal ? 'text-deep' : 'text-primary'}`}>
            {publicClinic.clinicName}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink mt-1">
            {isDoctorPortal ? 'Doctor Login' : 'Staff Login'}
          </h1>
          <p className="text-sm text-muted mt-1.5">
            {isDoctorPortal
              ? 'Authorised sign-in for consultations, prescriptions, payments, and clinic administration.'
              : 'Authorised sign-in for OPD tokens, patient registration, follow-ups, pharmacy, and prescription viewing.'}
          </p>

          {sessionBlock ? (
            sessionBlock
          ) : resetMode ? (
            <form onSubmit={handlePasswordReset} className="mt-6 pt-6 border-t border-border-hairline space-y-4">
              {resetSent ? (
                <div className="bg-soft rounded-lg p-4 text-xs text-deep leading-relaxed">
                  Password reset instructions have been sent to <strong>{email}</strong> if an account exists for that email.
                </div>
              ) : (
                <FormField label="Registered Email Address" required>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@clinic.com"
                    className={inputClass}
                  />
                </FormField>
              )}

              {(localError || authError) && (
                <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">{localError || authError}</p>
              )}

              {!resetSent && (
                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                    isDoctorPortal ? 'bg-deep hover:opacity-95' : 'bg-primary hover:bg-primary-hover'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  {busy ? 'Sending...' : 'Send Reset Link'}
                </button>
              )}
              <button
                type="button"
                onClick={() => { setResetMode(false); setResetSent(false); setLocalError(null); clearAuthError(); }}
                className={btnSecondary + ' w-full'}
              >
                Back to Sign In
              </button>
            </form>
          ) : (
            <div className="mt-6 pt-6 border-t border-border-hairline space-y-4">
              <form onSubmit={handleEmailSignIn} className="space-y-4">
                <FormField label="Email Address" required>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isDoctorPortal ? 'doctor@clinic.com' : 'staff@clinic.com'}
                    className={inputClass}
                  />
                </FormField>
                <FormField label="Password" required>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={inputClass}
                  />
                </FormField>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => { setResetMode(true); setLocalError(null); clearAuthError(); }}
                    className="text-xs font-medium text-primary hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                {(localError || authError) && (
                  <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">{localError || authError}</p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                    isDoctorPortal ? 'bg-deep hover:opacity-95' : 'bg-primary hover:bg-primary-hover'
                  }`}
                >
                  <Mail className="w-4 h-4" />
                  {busy ? 'Signing in...' : isDoctorPortal ? 'Sign in as Doctor' : 'Sign in as Staff'}
                </button>
              </form>

              {isDoctorPortal && (
                <>
                  <div className="relative py-1">
                    <div className="border-t border-border-hairline" />
                    <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-surface px-2.5 text-[11px] text-muted">
                      or continue with
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    className={btnSecondary + ' w-full py-2.5'}
                  >
                    <LogIn className="w-4 h-4" />
                    Sign in with Google
                  </button>
                </>
              )}

              <div className="flex items-start gap-2 pt-2 text-[11px] text-muted leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  {isDoctorPortal
                    ? 'Private consultations, clinical notes, and payments are locked strictly to Doctor accounts by Firestore security rules.'
                    : 'No public signup is allowed. Staff accounts are created and managed by the Doctor inside Settings → Users & Roles.'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-muted mt-8">
        Protected by Firebase Authentication &amp; role-based Firestore security rules.
      </p>
    </div>
  );
}
