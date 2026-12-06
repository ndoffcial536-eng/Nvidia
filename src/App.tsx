/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import { AlertCircle, KeyRound, ShieldCheck } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { DepositPage } from './pages/DepositPage';
import { WithdrawPage } from './pages/WithdrawPage';
import { InvestPage } from './pages/InvestPage';
import { WalletPage } from './pages/WalletPage';
import { ReferPage } from './pages/ReferPage';
import { RankPage } from './pages/RankPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { AdminPage } from './pages/AdminPage';
import { NvidiaLogo } from './components/NvidiaLogo';

const TwoFactorGate: React.FC = () => {
  const { userProfile, verifyTwoFactorSession, logout } = useApp();
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifying(true);
    try {
      const ok = await verifyTwoFactorSession(code);
      if (!ok) {
        setError('Invalid 6-digit authenticator verification code. Please try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#060911]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 sm:p-8 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <NvidiaLogo />
          <ShieldCheck className="w-6 h-6 text-emerald-500" />
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Two-Factor Verification Required
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter the 6-digit code from your authenticator app for{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {userProfile?.email}
            </span>
            .
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              6-Digit Authenticator Code
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-base tracking-[0.35em]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            {verifying ? 'Verifying...' : 'Verify & Continue'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
          <button
            type="button"
            onClick={logout}
            className="text-xs font-medium text-slate-500 hover:text-rose-500"
          >
            Sign Out and Switch Account
          </button>
        </div>
      </div>
    </div>
  );
};

const MainRouter: React.FC = () => {
  const { authReady, firebaseUser, profileLoading, needsOnboarding, twoFactorRequired, currentPage } = useApp();

  if (!authReady || (firebaseUser && profileLoading)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-[#060911]">
        <NvidiaLogo />
        <div className="w-6 h-6 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthPage />;
  }

  if (needsOnboarding) {
    return <AuthPage onboardingOnly />;
  }

  if (twoFactorRequired) {
    return <TwoFactorGate />;
  }

  return (
    <AppShell>
      {currentPage === 'home' && <HomePage />}
      {currentPage === 'deposit' && <DepositPage />}
      {currentPage === 'withdraw' && <WithdrawPage />}
      {currentPage === 'invest' && <InvestPage />}
      {currentPage === 'wallet' && <WalletPage />}
      {currentPage === 'refer' && <ReferPage />}
      {currentPage === 'rank' && <RankPage />}
      {currentPage === 'profile' && <ProfilePage />}
      {(currentPage === 'settings' || currentPage === 'support') && <SettingsPage />}
      {currentPage === 'notifications' && <NotificationsPage />}
      {currentPage === 'transactions' && <TransactionsPage />}
      {currentPage === 'admin' && <AdminPage />}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
