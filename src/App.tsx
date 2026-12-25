import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/OfflineBanner';
import { SWUpdateToast } from './components/SWUpdateToast';
import { ToastProvider } from './components/Toast';
import AppShell from './components/AppShell';
import PublicSite from './pages/PublicSite';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PatientsPage from './pages/PatientsPage';
import OpdQueuePage from './pages/OpdQueuePage';
import ConsultationPage from './pages/ConsultationPage';
import PrescriptionsViewPage from './pages/PrescriptionsViewPage';
import FollowUpsPage from './pages/FollowUpsPage';
import RegisterPage from './pages/RegisterPage';
import PharmacyPage from './pages/PharmacyPage';
import FinancePage from './pages/FinancePage';
import SettingsPage from './pages/SettingsPage';
import { UserRole } from './types/clinic';

function ProtectedStaff({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, authReady } = useAuth();
  if (!authReady) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <p className="text-sm text-muted">Loading workspace...</p>
      </div>
    );
  }
  if (!firebaseUser || !profile || profile.status !== 'active') {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RoleGuard({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { canAccess } = useAuth();
  if (!canAccess(roles)) {
    return (
      <div className="bg-surface border border-border-hairline rounded-xl p-10 text-center">
        <h2 className="text-lg font-semibold text-ink">Access Restricted</h2>
        <p className="text-sm text-muted mt-1.5">
          Your assigned role does not have permission to open this module.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <OfflineBanner />
            <SWUpdateToast />
            <Routes>
              <Route path="/" element={<PublicSite />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/login/doctor" element={<LoginPage portal="doctor" />} />
              <Route path="/login/staff" element={<LoginPage portal="staff" />} />

              <Route
                path="/app"
                element={
                  <ProtectedStaff>
                    <AppShell />
                  </ProtectedStaff>
                }
              >
                <Route index element={<Navigate to="/app/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route
                  path="queue"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <OpdQueuePage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="patients"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <PatientsPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="consult"
                  element={
                    <RoleGuard roles={['doctor']}>
                      <ConsultationPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="prescriptions"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <PrescriptionsViewPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="follow-ups"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <FollowUpsPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="register"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <RegisterPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="pharmacy"
                  element={
                    <RoleGuard roles={['doctor', 'staff']}>
                      <PharmacyPage />
                    </RoleGuard>
                  }
                />
                <Route
                  path="finance"
                  element={
                    <RoleGuard roles={['doctor']}>
                      <FinancePage />
                    </RoleGuard>
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
