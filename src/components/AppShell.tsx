import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  ClipboardList,
  FileText,
  Globe,
  Keyboard,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  MailWarning,
  Menu,
  Moon,
  Pill,
  RefreshCw,
  Settings,
  Stethoscope,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AccentTheme, ROLE_LABELS, UserRole } from '../types/clinic';
import { Modal } from './ui';
import { PWAInstallButton } from './PWAInstallButton';
import { useToast } from './Toast';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  shortcut?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['doctor', 'staff'], shortcut: 'G D' },
  { to: '/app/queue', label: 'OPD Queue', icon: ListOrdered, roles: ['doctor', 'staff'], shortcut: 'G Q' },
  { to: '/app/patients', label: 'Patients', icon: Users, roles: ['doctor', 'staff'], shortcut: 'G P' },
  { to: '/app/consult', label: 'Consult', icon: Stethoscope, roles: ['doctor'], shortcut: 'G C' },
  { to: '/app/prescriptions', label: 'Prescriptions', icon: FileText, roles: ['doctor', 'staff'] },
  { to: '/app/follow-ups', label: 'Follow-Ups', icon: CalendarClock, roles: ['doctor', 'staff'], shortcut: 'G F' },
  { to: '/app/register', label: 'Register', icon: ClipboardList, roles: ['doctor', 'staff'] },
  { to: '/app/pharmacy', label: 'Pharmacy', icon: Pill, roles: ['doctor', 'staff'] },
  { to: '/app/finance', label: 'Payments', icon: Wallet, roles: ['doctor'] },
  { to: '/app/settings', label: 'Settings', icon: Settings, roles: ['doctor', 'staff'] },
];

export default function AppShell() {
  const {
    firebaseUser,
    profile,
    publicClinic,
    themeMode,
    accentTheme,
    lastSyncAt,
    setThemeMode,
    setAccentTheme,
    refreshClinicConfig,
    resendVerificationEmail,
    signOut,
    canAccess,
  } = useAuth();
  const isDoctor = canAccess(['doctor']);
  const showVerifyNotice = Boolean(
    firebaseUser &&
      !firebaseUser.emailVerified &&
      firebaseUser.providerData.some((p) => p.providerId === 'password')
  );
  const { notify } = useToast();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const accountRef = useRef<HTMLDivElement>(null);
  const pendingKeyRef = useRef<string | null>(null);

  const visibleNav = NAV_ITEMS.filter((item) => canAccess(item.roles));

  // Close account menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Keyboard shortcuts (never trigger inside input/textarea/select)
  useEffect(() => {
    let timer: number | undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'g') {
        pendingKeyRef.current = 'g';
        window.clearTimeout(timer);
        timer = window.setTimeout(() => { pendingKeyRef.current = null; }, 1000);
        return;
      }
      if (pendingKeyRef.current === 'g') {
        pendingKeyRef.current = null;
        const map: Record<string, string> = {
          d: '/app/dashboard',
          q: '/app/queue',
          p: '/app/patients',
          f: '/app/follow-ups',
        };
        if (isDoctor) map.c = '/app/consult';
        if (map[key]) {
          e.preventDefault();
          navigate(map[key]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [navigate, isDoctor]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      await refreshClinicConfig();
      setRefreshTick((t) => t + 1);
      notify('Data refreshed from Firestore.', 'success');
    } catch {
      notify('Refresh failed. Check network or permissions.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const accentOptions: { id: AccentTheme; label: string; swatch: string }[] = [
    { id: 'sky', label: 'Sky Blue', swatch: '#4B9FD8' },
    { id: 'cobalt', label: 'Cobalt', swatch: '#2D6FB8' },
    { id: 'slate', label: 'Slate Blue', swatch: '#3F7FA6' },
  ];

  const mobileTabs = visibleNav.slice(0, 4);

  return (
    <div className="min-h-screen bg-canvas text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 bg-surface border-r border-border-hairline fixed inset-y-0 left-0 z-30 no-print">
        <div className="h-16 px-5 flex items-center border-b border-border-hairline">
          <Link to="/app/dashboard" className="font-display font-bold text-lg tracking-tight text-deep truncate">
            {publicClinic.clinicName || 'DR. Bilal Rao'}
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-soft text-deep'
                      : 'text-muted hover:text-ink hover:bg-surface-subtle'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border-hairline space-y-1">
          <PWAInstallButton className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-deep bg-soft hover:bg-border-hairline/70 transition-colors cursor-pointer mb-1" />
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Refreshing...' : 'Sync Now'}</span>
          </button>
          <Link
            to="/"
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted hover:text-ink hover:bg-surface-subtle transition-colors"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>Public Site</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-muted hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div className="fixed inset-0 bg-slate-950/40" onClick={() => setDrawerOpen(false)} />
          <div className="relative w-64 max-w-[82vw] bg-surface border-r border-border-hairline flex flex-col h-full">
            <div className="h-14 px-5 flex items-center justify-between border-b border-border-hairline">
              <span className="font-display font-bold text-deep">{publicClinic.clinicName}</span>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close drawer" className="p-1.5 rounded-lg text-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive ? 'bg-soft text-deep' : 'text-muted hover:text-ink hover:bg-surface-subtle'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-3 border-t border-border-hairline space-y-1">
              <PWAInstallButton className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-deep bg-soft mb-1" />
              <button type="button" onClick={() => { setDrawerOpen(false); handleSyncNow(); }} className="w-full flex items-center gap-3 px-3 py-2 text-sm text-muted">
                <RefreshCw className="w-4 h-4" /> Sync Now
              </button>
              <Link to="/" onClick={() => setDrawerOpen(false)} className="w-full flex items-center gap-3 px-3 py-2 text-sm text-muted">
                <Globe className="w-4 h-4" /> Public Site
              </Link>
              <button type="button" onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 text-sm text-red-600 dark:text-red-400">
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 h-14 bg-surface/95 backdrop-blur border-b border-border-hairline px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-ink hover:bg-soft cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display font-semibold text-sm text-deep truncate lg:hidden">
              {publicClinic.clinicName}
            </span>
            {lastSyncAt && (
              <span className="hidden sm:inline text-xs text-muted tabular-nums">
                Synced {lastSyncAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle light or dark mode"
              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-soft transition-colors cursor-pointer"
            >
              {themeMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative" ref={accountRef}>
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-soft transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-full bg-primary text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {(profile?.displayName || 'U').slice(0, 1).toUpperCase()}
                </div>
                <span className="hidden sm:inline text-sm font-medium text-ink max-w-[140px] truncate">
                  {profile?.displayName || 'Staff'}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-surface border border-border-hairline rounded-xl p-2 shadow-sm z-40">
                  <div className="px-3 py-2 border-b border-border-hairline mb-1">
                    <p className="text-sm font-semibold text-ink truncate">{profile?.displayName}</p>
                    <p className="text-xs text-muted truncate">{profile?.email}</p>
                    <p className="text-xs text-primary font-medium mt-1">
                      {profile ? ROLE_LABELS[profile.role] : ''}
                    </p>
                  </div>

                  <div className="px-3 py-2 border-b border-border-hairline mb-1">
                    <p className="text-xs font-medium text-muted mb-2">Theme Accent</p>
                    <div className="flex items-center gap-2">
                      {accentOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAccentTheme(opt.id)}
                          aria-label={opt.label}
                          className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium border transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                            accentTheme === opt.id
                              ? 'border-primary bg-soft text-deep'
                              : 'border-border-hairline text-muted hover:text-ink'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.swatch }} />
                          <span>{opt.label.split(' ')[0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => { setAccountOpen(false); setShortcutsOpen(true); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-ink hover:bg-soft cursor-pointer"
                  >
                    <Keyboard className="w-4 h-4 text-muted" />
                    Keyboard Shortcuts
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAccountOpen(false); navigate('/app/settings'); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-ink hover:bg-soft cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-muted" />
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAccountOpen(false); handleSignOut(); }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-red-600 dark:text-red-400 hover:bg-soft cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {showVerifyNotice && (
            <div className="mb-5 bg-soft border border-primary/30 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs no-print">
              <div className="flex items-center gap-2 text-deep">
                <MailWarning className="w-4 h-4 shrink-0" />
                <span>Please verify your email address ({firebaseUser?.email}) to complete account security.</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await resendVerificationEmail();
                    notify('Verification email sent. Check your inbox.', 'success');
                  } catch {
                    notify('Could not send verification email right now.', 'error');
                  }
                }}
                className="font-semibold text-primary hover:underline cursor-pointer shrink-0 self-start sm:self-auto"
              >
                Resend Verification
              </button>
            </div>
          )}
          <Outlet context={{ refreshTick }} />
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (safe-area aware) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 min-h-14 pb-[env(safe-area-inset-bottom)] bg-surface border-t border-border-hairline flex items-center justify-around px-1 no-print">
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 text-[11px] font-medium min-w-[56px] ${
                  isActive ? 'text-primary' : 'text-muted'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[64px]">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 text-[11px] font-medium text-muted min-w-[56px] cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard Shortcuts" subtitle="Shortcuts pause automatically while typing in inputs.">
        <div className="divide-y divide-border-hairline text-sm">
          {visibleNav.filter((i) => i.shortcut).map((item) => (
            <div key={item.to} className="py-2.5 flex items-center justify-between">
              <span className="text-ink">{item.label}</span>
              <kbd className="px-2 py-0.5 text-xs font-mono bg-soft text-deep rounded border border-border-hairline">
                {item.shortcut}
              </kbd>
            </div>
          ))}
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-ink">Open this shortcut guide</span>
            <kbd className="px-2 py-0.5 text-xs font-mono bg-soft text-deep rounded border border-border-hairline">?</kbd>
          </div>
        </div>
      </Modal>
    </div>
  );
}
