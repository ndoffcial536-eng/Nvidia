import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Globe, Monitor, Moon, Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { updateUserPreferences } from '../../services/nvidiaDb';
import {
  DEFAULT_NOTIFICATION_CATEGORIES,
  type LanguageCode,
  type NotificationCategoryPrefs,
  type ThemeMode,
} from '../../types';

const NOTIFICATION_CATEGORY_KEYS: Array<keyof NotificationCategoryPrefs> = [
  'depositSuccessful',
  'depositPending',
  'depositRejected',
  'withdrawalSuccessful',
  'withdrawalPending',
  'withdrawalRejected',
  'investmentUpdates',
  'dailyEarnings',
  'referralRewards',
  'rankingUpdates',
  'adminAnnouncements',
  'securityAlerts',
  'promotionalNotifications',
];

export const NotificationsSettingsSection: React.FC = () => {
  const { firebaseUser, preferences, t } = useApp();
  const [masterEnabled, setMasterEnabled] = useState<boolean>(preferences?.notificationsEnabled ?? true);
  const [categories, setCategories] = useState<NotificationCategoryPrefs>({
    ...DEFAULT_NOTIFICATION_CATEGORIES,
    ...(preferences?.notificationCategories || {}),
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (preferences) {
      setMasterEnabled(preferences.notificationsEnabled);
      setCategories({
        ...DEFAULT_NOTIFICATION_CATEGORIES,
        ...(preferences.notificationCategories || {}),
      });
    }
  }, [preferences]);

  const toggleKey = (key: keyof NotificationCategoryPrefs) => {
    setCategories((prev) => ({ ...prev, [key]: !prev[key] }));
    setSavedMsg(null);
  };

  const setAll = (enabled: boolean) => {
    const next = { ...categories };
    for (const k of NOTIFICATION_CATEGORY_KEYS) {
      next[k] = enabled;
    }
    setMasterEnabled(enabled);
    setCategories(next);
    setSavedMsg(null);
  };

  const handleRestoreDefaults = () => {
    setMasterEnabled(true);
    setCategories({ ...DEFAULT_NOTIFICATION_CATEGORIES });
    setSavedMsg(null);
  };

  const handleSave = async () => {
    if (!firebaseUser) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateUserPreferences(firebaseUser.uid, {
        notificationsEnabled: masterEnabled,
        notificationCategories: categories,
      });
      setSavedMsg('Notification preferences saved to database.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t.settings.notificationsPage.title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.settings.notificationsPage.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAll(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
          >
            {t.common.enableAll}
          </button>
          <button
            type="button"
            onClick={() => setAll(false)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-rose-500/40"
          >
            {t.common.disableAll}
          </button>
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {t.common.restoreDefaults}
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{savedMsg}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] divide-y divide-slate-100 dark:divide-slate-800">
        {/* Master Switch */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Master Notification Delivery
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Allow NVIDIA to deliver in-app real-time alerts to your notification center.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={masterEnabled}
            onClick={() => setMasterEnabled((v) => !v)}
            className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
              masterEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                masterEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* 13 Notification Category Switches */}
        {NOTIFICATION_CATEGORY_KEYS.map((key) => {
          const active = categories[key];
          return (
            <div key={key} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.settings.notificationsPage.categories[key]}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={active}
                disabled={!masterEnabled}
                onClick={() => toggleKey(key)}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 disabled:opacity-40 ${
                  active && masterEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform ${
                    active && masterEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
        >
          {saving ? t.common.saving : t.common.savePreferences}
        </button>
      </div>
    </div>
  );
};

export const LanguageSettingsSection: React.FC = () => {
  const { language, setLanguage, t } = useApp();
  const [saved, setSaved] = useState(false);

  const handleSelect = async (lang: LanguageCode) => {
    setSaved(false);
    await setLanguage(lang);
    setSaved(true);
  };

  const options: Array<{ code: LanguageCode; title: string; native: string; desc: string }> = [
    {
      code: 'en',
      title: 'English',
      native: 'English (US / International)',
      desc: 'Complete interface, notifications, financial statements, and support in English.',
    },
    {
      code: 'ne',
      title: 'नेपाली',
      native: 'Nepali (नेपाली भाषा)',
      desc: 'नेविगेसन, सेटिङ्स, सूचनाहरू र सहायता प्रणाली पूर्ण नेपाली भाषामा।',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.languagePage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.languagePage.subtitle}
        </p>
      </div>

      {saved && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.settings.languagePage.saved}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {options.map((opt) => {
          const active = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => handleSelect(opt.code)}
              className={`text-left rounded-2xl border p-5 sm:p-6 space-y-2 transition-colors ${
                active
                  ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] hover:border-emerald-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Globe className={`w-5 h-5 ${active ? 'text-emerald-500' : 'text-slate-400'}`} />
                  <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {opt.title}
                  </span>
                </div>
                {active && (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{opt.native}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{opt.desc}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const AppearanceSettingsSection: React.FC = () => {
  const { themeMode, resolvedTheme, setThemeMode, t } = useApp();

  const modes: Array<{
    mode: ThemeMode;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    previewBg: string;
    previewCard: string;
  }> = [
    {
      mode: 'dark',
      title: t.settings.appearancePage.dark,
      desc: t.settings.appearancePage.darkDesc,
      icon: Moon,
      previewBg: 'bg-[#060911]',
      previewCard: 'bg-[#0D1526] border-slate-800',
    },
    {
      mode: 'light',
      title: t.settings.appearancePage.light,
      desc: t.settings.appearancePage.lightDesc,
      icon: Sun,
      previewBg: 'bg-slate-100',
      previewCard: 'bg-white border-slate-200',
    },
    {
      mode: 'system',
      title: t.settings.appearancePage.system,
      desc: t.settings.appearancePage.systemDesc,
      icon: Monitor,
      previewBg: 'bg-gradient-to-r from-[#060911] to-slate-100',
      previewCard: 'bg-emerald-500/20 border-emerald-500/40',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t.settings.appearancePage.title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.settings.appearancePage.subtitle}
          </p>
        </div>

        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          {t.settings.appearancePage.activeNow}:{' '}
          <span className="font-semibold capitalize text-emerald-600 dark:text-emerald-400">
            {resolvedTheme}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {modes.map((item) => {
          const Icon = item.icon;
          const active = themeMode === item.mode;
          return (
            <button
              key={item.mode}
              type="button"
              onClick={() => setThemeMode(item.mode)}
              className={`text-left rounded-2xl border p-5 space-y-4 transition-all ${
                active
                  ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] hover:border-emerald-500/40'
              }`}
            >
              <div className={`h-20 rounded-xl p-3 border border-slate-200/50 dark:border-slate-700/50 ${item.previewBg}`}>
                <div className={`h-full rounded-lg border p-2 flex flex-col justify-between ${item.previewCard}`}>
                  <div className="w-12 h-2 rounded bg-emerald-500" />
                  <div className="w-20 h-2 rounded bg-slate-400/50" />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 ${active ? 'text-emerald-500' : 'text-slate-400'}`} />
                    <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </span>
                  </div>
                  {active && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Selected
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
