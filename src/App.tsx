import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { AttendanceView } from './components/AttendanceView';
import { PayrollView } from './components/PayrollView';
import { AdvancesView } from './components/AdvancesView';
import { ReportsView } from './components/ReportsView';
import { AdminsView } from './components/AdminsView';
import { SettingsView } from './components/SettingsView';

const AppContent: React.FC = () => {
  const { authReady, currentUserProfile, activeTab } = useApp();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAFAFB] flex flex-col items-center justify-center p-6 text-zinc-900">
        <div className="w-12 h-12 rounded-2xl bg-white border border-zinc-200 flex items-center justify-center shadow-xs">
          <img src="/icon.svg" alt="Jain Attendance & Payroll" className="w-8 h-8 rounded-lg" />
        </div>
        <h1 className="mt-4 font-display font-bold text-base tracking-tight text-zinc-950">
          Jain Attendance &amp; Payroll
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Preparing workspace &amp; cloud synchronization...
        </p>
      </div>
    );
  }

  if (!currentUserProfile) {
    return <AuthScreen />;
  }

  const renderActiveView = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'employees':
        return <EmployeesView />;
      case 'attendance':
        return <AttendanceView />;
      case 'payroll':
        return <PayrollView />;
      case 'advances':
        return <AdvancesView />;
      case 'reports':
        return <ReportsView />;
      case 'admins':
        return <AdminsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return <Layout>{renderActiveView()}</Layout>;
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
