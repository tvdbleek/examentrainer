'use client';

import {
  CheckCircle2,
  Cloud,
  CloudOff,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import React, { useState } from 'react';

import { useAiChatContext } from '@/components/AiContextProvider';
import { formatFirebaseAuthError, useAuth } from '@/components/AuthProvider';
import { getCompletedQuestionIds } from '@/lib/progressStorage';
import { cn } from '@/lib/utils';

type AuthMode = 'login' | 'register';

export function AccountModal() {
  const {
    user,
    syncStatus,
    syncError,
    lastSyncedAt,
    isAccountModalOpen,
    closeAccountModal,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    signOutUser,
    syncNow,
  } = useAuth();
  const { settings } = useAiChatContext();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [clearKeysOnSignOut, setClearKeysOnSignOut] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!isAccountModalOpen) return null;

  const savedKeyCount = Object.values(settings.keys).filter(
    (k) => k.trim().length > 0
  ).length;
  const completedCount = getCompletedQuestionIds().size;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!email.trim() || !password) {
      setFormError('Vul je e-mailadres en wachtwoord in.');
      return;
    }

    if (mode === 'register') {
      if (password.length < 6) {
        setFormError('Je wachtwoord moet minimaal 6 tekens lang zijn.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('De wachtwoorden komen niet overeen.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password);
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setFormError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setFormError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await signOutUser(clearKeysOnSignOut);
      setClearKeysOnSignOut(false);
    } catch (err) {
      setFormError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Account en cloudsynchronisatie"
      data-testid="account-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {user ? 'Jouw Examentrainer-account' : 'Inloggen of account maken'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Bewaar API-sleutels &amp; voortgang veilig op al je apparaten
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAccountModal}
            aria-label="Sluit accountvenster"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {user ? (
            <>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">
                      Ingelogd als
                    </p>
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {user.email ?? user.displayName ?? 'Gebruiker'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold',
                      syncStatus === 'synced'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : syncStatus === 'error'
                          ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    )}
                  >
                    {syncStatus === 'syncing' ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Synchroniseren...
                      </>
                    ) : syncStatus === 'synced' ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        Gesynchroniseerd
                      </>
                    ) : syncStatus === 'error' ? (
                      <>
                        <CloudOff className="h-3 w-3" />
                        Sync-fout
                      </>
                    ) : (
                      'Gereed'
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2">
                    <span className="text-[var(--text-secondary)] block">
                      Opgeslagen API-sleutels
                    </span>
                    <span className="mt-0.5 inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      {savedKeyCount} / 3 providers
                    </span>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2">
                    <span className="text-[var(--text-secondary)] block">
                      Voltooide vragen
                    </span>
                    <span className="mt-0.5 inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {completedCount}
                    </span>
                  </div>
                </div>

                {lastSyncedAt && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Laatst gesynchroniseerd:{' '}
                    {new Date(lastSyncedAt).toLocaleTimeString('nl-NL', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                )}
              </div>

              {syncError && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                  {syncError}
                </div>
              )}

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-secondary)] flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                <span>
                  Je API-sleutels en voortgang worden automatisch opgeslagen in je
                  persoonlijke Firestore-kluis. Alleen jouw ingelogde account heeft
                  toegang.
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearKeysOnSignOut}
                  onChange={(e) => setClearKeysOnSignOut(e.target.checked)}
                  className="rounded border-[var(--border-color)]"
                />
                API-sleutels ook uit deze browser wissen bij uitloggen (handig op
                een gedeelde computer)
              </label>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  disabled={syncStatus === 'syncing'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn(
                      'h-3.5 w-3.5',
                      syncStatus === 'syncing' && 'animate-spin'
                    )}
                  />
                  Nu synchroniseren
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Uitloggen
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Mode switcher */}
              <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-page)] p-1 border border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFormError(null);
                  }}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition',
                    mode === 'login'
                      ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Inloggen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setFormError(null);
                  }}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition',
                    mode === 'register'
                      ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Account maken
                </button>
              </div>

              {/* Google Sign-In */}
              <button
                type="button"
                onClick={() => void handleGoogleLogin()}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                Doorgaan met Google
              </button>

              <div className="relative flex items-center justify-center text-[11px] text-[var(--text-secondary)]">
                <span className="h-px flex-1 bg-[var(--border-color)]" />
                <span className="px-3">of met e-mailadres</span>
                <span className="h-px flex-1 bg-[var(--border-color)]" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="account-email"
                    className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    E-mailadres
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      id="account-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="naam@voorbeeld.nl"
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="account-password"
                    className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Wachtwoord
                  </label>
                  <input
                    id="account-password"
                    type="password"
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimaal 6 tekens"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="account-confirm-password"
                      className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Herhaal wachtwoord
                    </label>
                    <input
                      id="account-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Herhaal je wachtwoord"
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  >
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {mode === 'login' ? 'Inloggen' : 'Account aanmaken'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
