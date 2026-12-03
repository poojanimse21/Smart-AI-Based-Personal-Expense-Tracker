/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { TransactionDrawer } from './components/TransactionDrawer';
import { apiRequest, getUserToken, setUserToken } from './lib/api';
import { AdminPortalView } from './views/AdminPortalView';
import { AIInsightsView } from './views/AIInsightsView';
import { AuthView } from './views/AuthView';
import { BudgetsView } from './views/BudgetsView';
import { DashboardView } from './views/DashboardView';
import { ProfilePrivacyView } from './views/ProfilePrivacyView';
import { ReportsView } from './views/ReportsView';
import { TransactionsView } from './views/TransactionsView';
import type {
  CategoryItem,
  DashboardPayload,
  ScreenKey,
  TransactionRecord,
  UserProfile,
} from './types';

export default function App() {
  const [screen, setScreen] = useState<ScreenKey>('dashboard');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [signedOut, setSignedOut] = useState(false);

  const [period, setPeriod] = useState('2026-12');
  const [dashboardData, setDashboardData] = useState<DashboardPayload | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [categories, setCategories] = useState<CategoryItem[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [txRefreshSignal, setTxRefreshSignal] = useState(0);
  const [quickFocusSignal, setQuickFocusSignal] = useState(0);

  const loadWorkspaceData = useCallback(async (activePeriod: string) => {
    if (!getUserToken()) return;
    setDashboardLoading(true);
    try {
      const [dashRes, catRes] = await Promise.all([
        apiRequest<DashboardPayload>(`/api/dashboard?period=${activePeriod}`),
        apiRequest<{ categories: CategoryItem[] }>('/api/categories'),
      ]);
      setDashboardData(dashRes);
      setCategories(catRes.categories);
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  // Initialize sample workspace session on initial boot unless explicitly signed out
  useEffect(() => {
    if (user || signedOut || screen === 'admin' || screen === 'auth') {
      setBooting(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo', {
          method: 'POST',
          authMode: 'none',
        });
        if (!cancelled) {
          setUserToken(res.token);
          setUser(res.user);
        }
      } catch {
        if (!cancelled) {
          setScreen('auth');
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, signedOut, screen]);

  useEffect(() => {
    if (user && screen !== 'admin' && screen !== 'auth') {
      loadWorkspaceData(period);
    }
  }, [user, period, screen, loadWorkspaceData]);

  const handleRefreshAll = async () => {
    await loadWorkspaceData(period);
    setTxRefreshSignal((n) => n + 1);
  };

  const handleSignOut = async () => {
    try {
      if (getUserToken()) {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore
    }
    setUserToken(null);
    setUser(null);
    setDashboardData(null);
    setSignedOut(true);
    setScreen('auth');
  };

  if (screen === 'admin') {
    return (
      <AdminPortalView
        onExitAdmin={() => {
          setScreen(user ? 'dashboard' : 'auth');
        }}
      />
    );
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9F9FA] text-[#4A4455] text-[14px]">
        Loading RupeeLedger AI workspace...
      </div>
    );
  }

  if (!user || screen === 'auth') {
    return (
      <AuthView
        onAuthenticated={(authedUser) => {
          setSignedOut(false);
          setUser(authedUser);
          setScreen('dashboard');
        }}
        onOpenAdmin={() => setScreen('admin')}
      />
    );
  }

  const mobileTitles: Record<ScreenKey, string> = {
    dashboard: 'RupeeLedger',
    transactions: 'Transactions',
    budgets: 'Budgets',
    'ai-insights': 'AI Insights',
    reports: 'Reports',
    profile: 'Profile & Privacy',
    auth: 'Sign In',
    admin: 'Admin Portal',
  };

  const handleMobilePrimary =
    screen === 'dashboard'
      ? () => setQuickFocusSignal((n) => n + 1)
      : screen === 'transactions'
        ? () => {
            setEditingTx(null);
            setDrawerOpen(true);
          }
        : undefined;

  return (
    <>
      <AppShell
        activeScreen={screen}
        onNavigate={(next) => setScreen(next)}
        user={user}
        mobileTitle={mobileTitles[screen]}
        onMobilePrimaryAction={handleMobilePrimary}
        mobilePrimaryLabel={screen === 'transactions' ? 'New' : 'Add'}
      >
        {screen === 'dashboard' && (
          <DashboardView
            period={period}
            onPeriodChange={setPeriod}
            data={dashboardData}
            loading={dashboardLoading}
            categories={categories}
            onRefresh={handleRefreshAll}
            onNavigate={setScreen}
            onOpenEditTx={(tx) => {
              setEditingTx(tx);
              setDrawerOpen(true);
            }}
            quickFocusSignal={quickFocusSignal}
          />
        )}

        {screen === 'transactions' && (
          <TransactionsView
            categories={categories}
            onOpenNewTx={() => {
              setEditingTx(null);
              setDrawerOpen(true);
            }}
            onOpenEditTx={(tx) => {
              setEditingTx(tx);
              setDrawerOpen(true);
            }}
            refreshSignal={txRefreshSignal}
            onMutated={handleRefreshAll}
          />
        )}

        {screen === 'budgets' && (
          <BudgetsView period={period} categories={categories} onMutated={handleRefreshAll} />
        )}

        {screen === 'ai-insights' && (
          <AIInsightsView period={period} onMutated={handleRefreshAll} />
        )}

        {screen === 'reports' && <ReportsView userName={user.displayName} />}

        {screen === 'profile' && (
          <ProfilePrivacyView
            user={user}
            onUserUpdated={(updated) => setUser(updated)}
            onSignOut={handleSignOut}
          />
        )}
      </AppShell>

      <TransactionDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingTx(null);
        }}
        categories={categories}
        editingTx={editingTx}
        onSaved={handleRefreshAll}
      />
    </>
  );
}
