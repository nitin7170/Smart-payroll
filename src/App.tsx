import React, { useEffect, useRef } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { EmployeesView } from './components/EmployeesView';
import { AttendanceView } from './components/AttendanceView';
import { PayrollView } from './components/PayrollView';
import { MoreHubView } from './components/MoreHubView';
import { LeavesView } from './components/LeavesView';
import { AdvancesView } from './components/AdvancesView';
import { DailyWorkView } from './components/DailyWorkView';
import { OvertimeView } from './components/OvertimeView';
import { ExpensesView } from './components/ExpensesView';
import { SafetyView } from './components/SafetyView';
import { DocumentsView } from './components/DocumentsView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { ReportsView } from './components/ReportsView';
import { AdminsView } from './components/AdminsView';
import { SettingsView } from './components/SettingsView';
import { registerAndroidBackButton } from './utils/androidBridge';

const AppContent: React.FC = () => {
  const { authReady, currentUserProfile, activeTab, navigateTo } = useApp();
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    return registerAndroidBackButton(
      () => activeTabRef.current,
      (target) => navigateTo(target)
    );
  }, [navigateTo]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAFAFB] flex flex-col items-center justify-center p-6 text-zinc-900">
        <div className="w-12 h-12 rounded-2xl bg-white border border-zinc-200 flex items-center justify-center shadow-xs">
          <img src="/icon.svg" alt="Jain Gases Agency" className="w-8 h-8 rounded-lg" />
        </div>
        <h1 className="mt-4 font-display font-bold text-base tracking-tight text-zinc-950">
          Jain Gases Agency
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Employee &amp; Business Management System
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
      case 'more':
        return <MoreHubView />;
      case 'leaves':
        return <LeavesView />;
      case 'advances':
        return <AdvancesView />;
      case 'daily_work':
        return <DailyWorkView />;
      case 'overtime':
        return <OvertimeView />;
      case 'expenses':
        return <ExpensesView />;
      case 'safety':
        return <SafetyView />;
      case 'documents':
        return <DocumentsView />;
      case 'announcements':
        return <AnnouncementsView />;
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
