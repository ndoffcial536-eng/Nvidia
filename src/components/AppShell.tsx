import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Headphones,
  Home,
  LogOut,
  Moon,
  ReceiptText,
  Settings,
  Shield,
  Sun,
  TrendingUp,
  Trophy,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppPage } from '../types';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { NvidiaLogo } from './NvidiaLogo';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentPage,
    navigate,
    userProfile,
    unreadNotifications,
    unreadSupportCount,
    theme,
    toggleTheme,
    isAdmin,
    t,
  } = useApp();

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const primaryMobileTabs: Array<{
    id: AppPage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: t.nav.mobileHome, icon: Home },
    { id: 'invest', label: t.nav.mobileInvest, icon: TrendingUp },
    { id: 'wallet', label: t.nav.mobileWallet, icon: Wallet },
    { id: 'rank', label: t.nav.mobileRank, icon: Trophy },
    { id: 'settings', label: t.nav.mobileSettings, icon: Settings },
  ];

  const sidebarLinks: Array<{
    id: AppPage;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'invest', label: t.nav.invest, icon: TrendingUp },
    { id: 'wallet', label: t.nav.wallet, icon: Wallet },
    { id: 'rank', label: t.nav.rank, icon: Trophy },
    { id: 'deposit', label: t.nav.deposit, icon: ArrowDownLeft },
    { id: 'withdraw', label: t.nav.withdraw, icon: ArrowUpRight },
    { id: 'refer', label: t.nav.refer, icon: Users },
    { id: 'transactions', label: t.nav.transactions, icon: ReceiptText },
    { id: 'profile', label: t.nav.profile, icon: User },
    { id: 'support', label: t.nav.support, icon: Headphones, badge: unreadSupportCount },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const pageLabel =
    currentPage === 'refer'
      ? t.nav.refer
      : currentPage === 'settings'
      ? t.nav.settings
      : currentPage === 'support'
      ? t.nav.support
      : currentPage === 'notifications'
      ? t.nav.notifications
      : currentPage === 'admin'
      ? t.nav.admin
      : t.nav[currentPage as keyof typeof t.nav] || currentPage;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060911] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A101D] z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button type="button" onClick={() => navigate('home')} className="focus:outline-none">
            <NvidiaLogo />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {sidebarLinks.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap mt-3 ${
                currentPage === 'admin'
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>{t.nav.admin}</span>
            </button>
          )}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="min-w-0">
            <p className="font-semibold text-slate-900 dark:text-white truncate">
              {userProfile?.fullName || 'NVIDIA Member'}
            </p>
            <p className="font-mono mt-0.5">ID {userProfile?.userId8 || '--------'}</p>
          </div>
          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
            aria-label={t.common.logout}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/90 dark:bg-[#0A101D]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <button type="button" onClick={() => navigate('home')} className="focus:outline-none">
                <NvidiaLogo />
              </button>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-900 dark:text-white capitalize">
                {pageLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs">ID {userProfile?.userId8 || '--------'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark or light theme"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label={t.nav.settings}
              className={`relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                currentPage === 'settings' || currentPage === 'support'
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 hover:border-emerald-500/40'
              }`}
            >
              <Settings className="w-4 h-4" />
              {unreadSupportCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[9px] font-bold flex items-center justify-center">
                  {unreadSupportCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('notifications')}
              aria-label={t.nav.notifications}
              className="relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label={t.nav.profile}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-[#0D1526]"
            >
              <img
                src={userProfile?.avatarUrl || '/src/assets/images/investor_avatar_emblem_1796548345503.jpg'}
                alt="Profile"
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-cover"
              />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#0A101D]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {primaryMobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = currentPage === tab.id || (tab.id === 'settings' && currentPage === 'support');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      <LogoutConfirmModal open={logoutModalOpen} onClose={() => setLogoutModalOpen(false)} />
    </div>
  );
};
