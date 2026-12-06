import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Globe,
  Headphones,
  Info,
  Lock,
  LogOut,
  Palette,
  ShieldCheck,
  User as UserIcon,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import { useApp } from '../context/AppContext';
import type { SettingsSection } from '../types';
import { AccountInfoSettingsSection, ProfileSettingsSection } from './settings/ProfileAndAccountSettings';
import {
  AppearanceSettingsSection,
  LanguageSettingsSection,
  NotificationsSettingsSection,
} from './settings/PreferencesSettings';
import { SecuritySettingsSection, WalletAddressesSettingsSection } from './settings/SecurityAndWalletsSettings';
import {
  AboutNvidiaSection,
  CustomerSupportSection,
  PrivacySettingsSection,
} from './settings/SupportAndLegalSettings';

export const SettingsPage: React.FC = () => {
  const {
    userProfile,
    savedWallets,
    userSecurity,
    unreadSupportCount,
    themeMode,
    language,
    settingsSection,
    setSettingsSection,
    navigate,
    t,
  } = useApp();

  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  const hubItems: Array<{
    id: Exclude<SettingsSection, 'hub'> | 'logout';
    title: string;
    desc: string;
    hint?: string;
    icon: React.ComponentType<{ className?: string }>;
    danger?: boolean;
  }> = [
    {
      id: 'profile',
      title: t.settings.sections.profile.title,
      desc: t.settings.sections.profile.desc,
      hint: userProfile?.fullName || undefined,
      icon: UserIcon,
    },
    {
      id: 'account',
      title: t.settings.sections.account.title,
      desc: t.settings.sections.account.desc,
      hint: userProfile?.userId8 ? `ID ${userProfile.userId8}` : undefined,
      icon: UserCheck,
    },
    {
      id: 'security',
      title: t.settings.sections.security.title,
      desc: t.settings.sections.security.desc,
      hint: userSecurity?.twoFactorEnabled ? '2FA Active' : '2FA Off',
      icon: Lock,
    },
    {
      id: 'wallets',
      title: t.settings.sections.wallets.title,
      desc: t.settings.sections.wallets.desc,
      hint: `${savedWallets.length} saved`,
      icon: Wallet,
    },
    {
      id: 'notifications',
      title: t.settings.sections.notifications.title,
      desc: t.settings.sections.notifications.desc,
      icon: Bell,
    },
    {
      id: 'language',
      title: t.settings.sections.language.title,
      desc: t.settings.sections.language.desc,
      hint: language === 'ne' ? 'नेपाली' : 'English',
      icon: Globe,
    },
    {
      id: 'appearance',
      title: t.settings.sections.appearance.title,
      desc: t.settings.sections.appearance.desc,
      hint: themeMode === 'system' ? 'System' : themeMode === 'dark' ? 'Dark' : 'Light',
      icon: Palette,
    },
    {
      id: 'support',
      title: t.settings.sections.support.title,
      desc: t.settings.sections.support.desc,
      hint: unreadSupportCount > 0 ? `${unreadSupportCount} unread` : undefined,
      icon: Headphones,
    },
    {
      id: 'privacy',
      title: t.settings.sections.privacy.title,
      desc: t.settings.sections.privacy.desc,
      icon: ShieldCheck,
    },
    {
      id: 'about',
      title: t.settings.sections.about.title,
      desc: t.settings.sections.about.desc,
      hint: 'v1.4.0',
      icon: Info,
    },
    {
      id: 'logout',
      title: t.settings.sections.logout.title,
      desc: t.settings.sections.logout.desc,
      icon: LogOut,
      danger: true,
    },
  ];

  return (
    <div className="space-y-6">
      {settingsSection === 'hub' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 hover:border-emerald-500/40"
                aria-label={t.common.backToHome}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {t.settings.title}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.settings.subtitle}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {hubItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'logout') {
                      setLogoutModalOpen(true);
                    } else {
                      setSettingsSection(item.id);
                    }
                  }}
                  className={`text-left rounded-2xl border p-4 sm:p-5 flex items-center justify-between gap-4 transition-colors ${
                    item.danger
                      ? 'border-rose-500/25 bg-rose-500/5 hover:bg-rose-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] hover:border-emerald-500/40'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        item.danger
                          ? 'bg-rose-500/10 text-rose-500'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`font-display text-base font-semibold truncate ${
                          item.danger ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.hint && (
                      <span className="text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400">
                        {item.hint}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSettingsSection('hub')}
              className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.common.backToSettings}</span>
            </button>
          </div>

          {settingsSection === 'profile' && <ProfileSettingsSection />}
          {settingsSection === 'account' && <AccountInfoSettingsSection />}
          {settingsSection === 'security' && <SecuritySettingsSection />}
          {settingsSection === 'wallets' && <WalletAddressesSettingsSection />}
          {settingsSection === 'notifications' && <NotificationsSettingsSection />}
          {settingsSection === 'language' && <LanguageSettingsSection />}
          {settingsSection === 'appearance' && <AppearanceSettingsSection />}
          {settingsSection === 'support' && <CustomerSupportSection />}
          {settingsSection === 'privacy' && <PrivacySettingsSection />}
          {settingsSection === 'about' && <AboutNvidiaSection />}
        </div>
      )}

      <LogoutConfirmModal open={logoutModalOpen} onClose={() => setLogoutModalOpen(false)} />
    </div>
  );
};
