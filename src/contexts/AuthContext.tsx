import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AccentTheme,
  BOOTSTRAPPED_ADMIN_EMAIL,
  ClinicSettings,
  DEFAULT_CLINIC_SETTINGS,
  DEFAULT_PUBLIC_CLINIC,
  PublicClinicProfile,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types/clinic';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from '../lib/firebase';
import { fetchClinicSettings, fetchPublicClinic } from '../lib/clinicApi';

export type LoginPortal = 'doctor' | 'staff';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  publicClinic: PublicClinicProfile;
  settings: ClinicSettings;
  connectionOk: boolean;
  connectionDetail: string | null;
  lastSyncAt: Date | null;
  themeMode: ThemeMode;
  accentTheme: AccentTheme;
  signInWithEmail: (email: string, password: string, expectedPortal?: LoginPortal) => Promise<UserProfile>;
  signInWithGoogle: (expectedPortal?: LoginPortal) => Promise<UserProfile>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  signOut: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setAccentTheme: (accent: AccentTheme) => Promise<void>;
  updateOwnDisplayName: (name: string) => Promise<void>;
  refreshClinicConfig: () => Promise<void>;
  canAccess: (roles: UserRole[]) => boolean;
  isOwnerAdmin: boolean;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_THEME_KEY = 'hbr_theme_mode';
const LOCAL_ACCENT_KEY = 'hbr_accent_theme';

function applyThemeToDom(mode: ThemeMode, accent: AccentTheme) {
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-accent', accent);
}

function isDoctorProfile(p: UserProfile): boolean {
  return p.status === 'active' && (p.role === 'owner_admin' || p.role === 'doctor');
}

function mapAuthErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Contact the Doctor if you need your account created or reset.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled by the clinic administrator.';
    case 'auth/too-many-requests':
      return 'Too many failed sign-in attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password).';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [publicClinic, setPublicClinic] = useState<PublicClinicProfile>(DEFAULT_PUBLIC_CLINIC);
  const [settings, setSettings] = useState<ClinicSettings>(DEFAULT_CLINIC_SETTINGS);
  const [connectionOk, setConnectionOk] = useState(true);
  const [connectionDetail, setConnectionDetail] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);

  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(LOCAL_THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [accentTheme, setAccentThemeState] = useState<AccentTheme>(() => {
    const saved = localStorage.getItem(LOCAL_ACCENT_KEY);
    return saved === 'cobalt' || saved === 'slate' ? saved : 'sky';
  });

  useEffect(() => {
    applyThemeToDom(themeMode, accentTheme);
    localStorage.setItem(LOCAL_THEME_KEY, themeMode);
    localStorage.setItem(LOCAL_ACCENT_KEY, accentTheme);
  }, [themeMode, accentTheme]);

  const refreshClinicConfig = useCallback(async () => {
    const [conn, pub] = await Promise.all([testConnection(), fetchPublicClinic()]);
    setConnectionOk(conn.ok);
    setConnectionDetail(conn.detail || null);
    setPublicClinic(pub);
    if (auth.currentUser) {
      const st = await fetchClinicSettings();
      setSettings(st);
    }
    setLastSyncAt(new Date());
  }, []);

  useEffect(() => {
    testConnection().then((res) => {
      setConnectionOk(res.ok);
      setConnectionDetail(res.detail || null);
    });
    fetchPublicClinic().then((pub) => setPublicClinic(pub));
  }, []);

  const ensureUserProfile = useCallback(async (user: User): Promise<UserProfile> => {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const isAdminEmail =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      if (isAdminEmail && (data.role !== 'owner_admin' || data.status !== 'active')) {
        await updateDoc(userRef, {
          role: 'owner_admin',
          status: 'active',
          updatedAt: serverTimestamp(),
        });
        return { ...data, role: 'owner_admin', status: 'active' };
      }
      return data;
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: (user.displayName || user.email?.split('@')[0] || 'Clinic Staff').slice(0, 100),
      role: isAdminEmail ? 'owner_admin' : 'pending',
      status: isAdminEmail ? 'active' : 'pending',
      themeMode,
      accentTheme,
    };

    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isAdminEmail) {
      await setDoc(doc(db, 'staff_directory', user.uid), {
        uid: user.uid,
        displayName: newProfile.displayName,
        role: 'owner_admin',
        active: true,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    return newProfile;
  }, [accentTheme, themeMode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const prof = await ensureUserProfile(user);
          setProfile(prof);
          setThemeModeState(prof.themeMode || 'light');
          setAccentThemeState(prof.accentTheme || 'sky');
          if (prof.status === 'active') {
            const st = await fetchClinicSettings();
            setSettings(st);
          }
          setLastSyncAt(new Date());
        } catch (err) {
          console.error('Profile sync error:', err);
          setAuthError('Unable to load staff profile. Verify Firebase Auth & Firestore rules.');
          setProfile(null);
        }
      } else {
        setProfile(null);
        setSettings(DEFAULT_CLINIC_SETTINGS);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [ensureUserProfile]);

  const validatePortalAccess = useCallback(async (prof: UserProfile, expectedPortal?: LoginPortal) => {
    if (prof.status === 'inactive') {
      await firebaseSignOut(auth);
      setProfile(null);
      throw new Error('This account has been deactivated by the Doctor. Contact clinic administration.');
    }
    if (prof.status === 'pending') {
      return prof;
    }
    if (expectedPortal === 'doctor' && !isDoctorProfile(prof)) {
      await firebaseSignOut(auth);
      setProfile(null);
      throw new Error('This account does not have Doctor privileges. Please use the Staff Login portal.');
    }
    if (expectedPortal === 'staff' && isDoctorProfile(prof)) {
      await firebaseSignOut(auth);
      setProfile(null);
      throw new Error('Doctor accounts must sign in through the Doctor Login portal.');
    }
    return prof;
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string, expectedPortal?: LoginPortal): Promise<UserProfile> => {
      setAuthError(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const prof = await ensureUserProfile(cred.user);
        const validated = await validatePortalAccess(prof, expectedPortal);
        setProfile(validated);
        return validated;
      } catch (err) {
        const msg =
          err instanceof Error && !('code' in (err as object))
            ? err.message
            : mapAuthErrorMessage(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [ensureUserProfile, validatePortalAccess]
  );

  const signInWithGoogle = useCallback(
    async (expectedPortal?: LoginPortal): Promise<UserProfile> => {
      setAuthError(null);
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const prof = await ensureUserProfile(cred.user);
        const validated = await validatePortalAccess(prof, expectedPortal);
        setProfile(validated);
        return validated;
      } catch (err) {
        const msg =
          err instanceof Error && !('code' in (err as object))
            ? err.message
            : mapAuthErrorMessage(err);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [ensureUserProfile, validatePortalAccess]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = mapAuthErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setAuthError(null);
  }, []);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    if (firebaseUser && profile) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          themeMode: mode,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, themeMode: mode } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  }, [firebaseUser, profile]);

  const setAccentTheme = useCallback(async (accent: AccentTheme) => {
    setAccentThemeState(accent);
    if (firebaseUser && profile) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          accentTheme: accent,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, accentTheme: accent } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  }, [firebaseUser, profile]);

  const updateOwnDisplayName = useCallback(async (name: string) => {
    const clean = name.trim().slice(0, 100);
    if (!firebaseUser || !clean) return;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        displayName: clean,
        updatedAt: serverTimestamp(),
      });
      // Keep staff_directory in sync when allowed
      await updateDoc(doc(db, 'staff_directory', firebaseUser.uid), {
        displayName: clean,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      setProfile((prev) => (prev ? { ...prev, displayName: clean } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  }, [firebaseUser]);

  const isOwnerAdmin = Boolean(profile && isDoctorProfile(profile));

  const canAccess = useCallback(
    (roles: UserRole[]) => {
      if (!profile || profile.status !== 'active') return false;
      if (profile.role === 'owner_admin' || profile.role === 'doctor') return true;
      if (roles.includes('staff')) {
        return ['staff', 'receptionist', 'pharmacy_staff', 'finance_staff'].includes(profile.role);
      }
      return roles.includes(profile.role);
    },
    [profile]
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        authError,
        publicClinic,
        settings,
        connectionOk,
        connectionDetail,
        lastSyncAt,
        themeMode,
        accentTheme,
        signInWithEmail,
        signInWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        signOut,
        setThemeMode,
        setAccentTheme,
        updateOwnDisplayName,
        refreshClinicConfig,
        canAccess,
        isOwnerAdmin,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
