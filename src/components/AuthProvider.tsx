'use client';

import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { getAiSettings, getDefaultAiSettings, saveAiSettings } from '@/lib/aiStorage';
import {
  AI_SETTINGS_SYNC_EVENT,
  pushAiSettingsToCloud,
  pushAnnotationsToCloud,
  pushProgressToCloud,
  syncAccountOnSignIn,
} from '@/lib/cloudSync';
import { getFirebaseAuth } from '@/lib/firebase';
import {
  getAllHighlightsMap,
  getAllProgress,
  getBookmarksMap,
  getMockExamAttempts,
} from '@/lib/progressStorage';
import { AiSettingsState } from '@/types/aiChat';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
  isAccountModalOpen: boolean;
  openAccountModal: () => void;
  closeAccountModal: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: (clearLocalKeys?: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  notifySettingsChanged: (nextSettings: AiSettingsState) => void;
  notifyProgressChanged: () => void;
  notifyAnnotationsChanged: () => void;
}

const NOOP = () => {};
const ASYNC_NOOP = async () => {};

const FALLBACK_AUTH_CONTEXT: AuthContextValue = {
  user: null,
  authLoading: false,
  syncStatus: 'idle',
  syncError: null,
  lastSyncedAt: null,
  isAccountModalOpen: false,
  openAccountModal: NOOP,
  closeAccountModal: NOOP,
  signInWithEmail: ASYNC_NOOP,
  signUpWithEmail: ASYNC_NOOP,
  signInWithGoogle: ASYNC_NOOP,
  signOutUser: ASYNC_NOOP,
  syncNow: ASYNC_NOOP,
  notifySettingsChanged: NOOP,
  notifyProgressChanged: NOOP,
  notifyAnnotationsChanged: NOOP,
};

const AuthContext = createContext<AuthContextValue>(FALLBACK_AUTH_CONTEXT);

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Ongeldig e-mailadres.';
    case 'auth/user-disabled':
      return 'Dit account is uitgeschakeld.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Onjuist e-mailadres of wachtwoord.';
    case 'auth/email-already-in-use':
      return 'Er bestaat al een account met dit e-mailadres.';
    case 'auth/weak-password':
      return 'Kies een sterker wachtwoord (minimaal 6 tekens).';
    case 'auth/popup-closed-by-user':
      return 'Inloggen met Google is geannuleerd.';
    case 'auth/unauthorized-domain':
      return 'Dit domein is nog niet geautoriseerd in Firebase Authentication.';
    case 'auth/too-many-requests':
      return 'Te veel pogingen. Wacht even en probeer het opnieuw.';
    case 'auth/network-request-failed':
      return 'Netwerkfout. Controleer je internetverbinding.';
    default:
      return err instanceof Error
        ? err.message
        : 'Inloggen of synchroniseren is mislukt.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState<boolean>(false);

  const userRef = useRef<User | null>(null);
  const progressSyncTimerRef = useRef<number | null>(null);
  const annotationsSyncTimerRef = useRef<number | null>(null);

  const runInitialSync = useCallback(async (uid: string) => {
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await syncAccountOnSignIn(uid);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncStatus('error');
      setSyncError(
        err instanceof Error
          ? `Synchronisatie mislukt: ${err.message}`
          : 'Synchronisatie met je account is mislukt.'
      );
    }
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      userRef.current = firebaseUser;
      setUser(firebaseUser);
      setAuthLoading(false);
      if (firebaseUser) {
        void runInitialSync(firebaseUser.uid);
      } else {
        setSyncStatus('idle');
        setSyncError(null);
      }
    });

    return () => {
      unsubscribe();
      if (progressSyncTimerRef.current !== null) {
        window.clearTimeout(progressSyncTimerRef.current);
      }
      if (annotationsSyncTimerRef.current !== null) {
        window.clearTimeout(annotationsSyncTimerRef.current);
      }
    };
  }, [runInitialSync]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) throw new Error('Firebase is niet beschikbaar in deze omgeving.');
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) throw new Error('Firebase is niet beschikbaar in deze omgeving.');
    await createUserWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) throw new Error('Firebase is niet beschikbaar in deze omgeving.');
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }, []);

  const signOutUser = useCallback(async (clearLocalKeys = false) => {
    const auth = getFirebaseAuth();
    if (auth) {
      await signOut(auth);
    }
    if (clearLocalKeys) {
      const defaults = getDefaultAiSettings();
      saveAiSettings(defaults);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(AI_SETTINGS_SYNC_EVENT, { detail: defaults })
        );
      }
    }
  }, []);

  const syncNow = useCallback(async () => {
    const current = userRef.current;
    if (!current) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await Promise.all([
        pushAiSettingsToCloud(current.uid, getAiSettings()),
        pushProgressToCloud(
          current.uid,
          getAllProgress(),
          getMockExamAttempts()
        ),
        pushAnnotationsToCloud(
          current.uid,
          getAllHighlightsMap(),
          getBookmarksMap()
        ),
      ]);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncStatus('error');
      setSyncError(
        err instanceof Error ? err.message : 'Synchronisatie mislukt.'
      );
    }
  }, []);

  const notifySettingsChanged = useCallback((nextSettings: AiSettingsState) => {
    const current = userRef.current;
    if (!current) return;
    setSyncStatus('syncing');
    void pushAiSettingsToCloud(current.uid, nextSettings)
      .then(() => {
        setSyncStatus('synced');
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      })
      .catch((err) => {
        setSyncStatus('error');
        setSyncError(
          err instanceof Error
            ? `Kon API-sleutels niet synchroniseren: ${err.message}`
            : 'Kon API-sleutels niet synchroniseren.'
        );
      });
  }, []);

  const notifyProgressChanged = useCallback(() => {
    const current = userRef.current;
    if (!current) return;
    if (progressSyncTimerRef.current !== null) {
      window.clearTimeout(progressSyncTimerRef.current);
    }
    progressSyncTimerRef.current = window.setTimeout(() => {
      const activeUser = userRef.current;
      if (!activeUser) return;
      setSyncStatus('syncing');
      void pushProgressToCloud(
        activeUser.uid,
        getAllProgress(),
        getMockExamAttempts()
      )
        .then(() => {
          setSyncStatus('synced');
          setSyncError(null);
          setLastSyncedAt(new Date().toISOString());
        })
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error
              ? `Kon voortgang niet synchroniseren: ${err.message}`
              : 'Kon voortgang niet synchroniseren.'
          );
        });
    }, 800);
  }, []);

  const notifyAnnotationsChanged = useCallback(() => {
    const current = userRef.current;
    if (!current) return;
    if (annotationsSyncTimerRef.current !== null) {
      window.clearTimeout(annotationsSyncTimerRef.current);
    }
    annotationsSyncTimerRef.current = window.setTimeout(() => {
      const activeUser = userRef.current;
      if (!activeUser) return;
      setSyncStatus('syncing');
      void pushAnnotationsToCloud(
        activeUser.uid,
        getAllHighlightsMap(),
        getBookmarksMap()
      )
        .then(() => {
          setSyncStatus('synced');
          setSyncError(null);
          setLastSyncedAt(new Date().toISOString());
        })
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(
            err instanceof Error
              ? `Kon markeringen niet synchroniseren: ${err.message}`
              : 'Kon markeringen niet synchroniseren.'
          );
        });
    }, 800);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authLoading,
      syncStatus,
      syncError,
      lastSyncedAt,
      isAccountModalOpen,
      openAccountModal: () => setIsAccountModalOpen(true),
      closeAccountModal: () => setIsAccountModalOpen(false),
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOutUser,
      syncNow,
      notifySettingsChanged,
      notifyProgressChanged,
      notifyAnnotationsChanged,
    }),
    [
      user,
      authLoading,
      syncStatus,
      syncError,
      lastSyncedAt,
      isAccountModalOpen,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOutUser,
      syncNow,
      notifySettingsChanged,
      notifyProgressChanged,
      notifyAnnotationsChanged,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
