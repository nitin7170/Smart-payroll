import type { AppTab } from '../types/models';

interface CapacitorAppPlugin {
  addListener?: (
    eventName: 'backButton',
    listenerFunc: (data: { canGoBack?: boolean }) => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: CapacitorAppPlugin;
  };
}

/**
 * Safely registers the Android hardware Back button handler when packaged via Capacitor.
 * On web browsers, this is a clean no-op with zero external runtime dependency.
 */
export function registerAndroidBackButton(
  getCurrentTab: () => AppTab,
  navigateBack: (tab: AppTab) => void
): () => void {
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  const appPlugin = cap?.Plugins?.App;
  if (!appPlugin || typeof appPlugin.addListener !== 'function') {
    return () => {};
  }

  const SECONDARY_TABS: AppTab[] = [
    'leaves',
    'advances',
    'daily_work',
    'overtime',
    'expenses',
    'safety',
    'documents',
    'announcements',
    'reports',
    'admins',
    'settings',
  ];

  let removeFn: (() => void) | null = null;
  const listenerResult = appPlugin.addListener('backButton', () => {
    const current = getCurrentTab();
    if (SECONDARY_TABS.includes(current)) {
      navigateBack('more');
    } else if (current !== 'dashboard') {
      navigateBack('dashboard');
    } else if (window.history.length > 1) {
      window.history.back();
    }
  });

  if (listenerResult && typeof (listenerResult as Promise<{ remove: () => Promise<void> }>).then === 'function') {
    void (listenerResult as Promise<{ remove: () => Promise<void> }>).then((handle) => {
      removeFn = () => {
        void handle.remove();
      };
    });
  } else if (listenerResult && 'remove' in listenerResult) {
    removeFn = () => listenerResult.remove();
  }

  return () => {
    if (removeFn) removeFn();
  };
}
