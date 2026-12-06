import React from 'react';
import { ArrowLeft, Bell, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { markAllNotificationsRead, markNotificationRead } from '../services/nvidiaDb';
import { formatDateTime } from '../utils/format';

export const NotificationsPage: React.FC = () => {
  const { visibleNotifications, unreadNotifications, navigate, navigateToSettings, t } = useApp();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-300"
            aria-label={t.common.backToHome}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {t.notifications.title}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {unreadNotifications} {t.notifications.unreadSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigateToSettings('notifications')}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/50"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t.nav.settings}</span>
          </button>

          {unreadNotifications > 0 && (
            <button
              type="button"
              onClick={() => markAllNotificationsRead(visibleNotifications)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/50"
            >
              <CheckCheck className="w-4 h-4 text-emerald-500" />
              <span>{t.notifications.markAllRead}</span>
            </button>
          )}
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] divide-y divide-slate-100 dark:divide-slate-800">
        {visibleNotifications.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t.notifications.emptyTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.notifications.emptyDesc}
            </p>
          </div>
        ) : (
          visibleNotifications.map((n) => (
            <div
              key={n.id}
              onClick={() => !n.read && markNotificationRead(n.id)}
              className={`p-5 flex items-start justify-between gap-4 cursor-pointer transition-colors ${
                !n.read ? 'bg-emerald-500/5' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono uppercase text-emerald-600 dark:text-emerald-400">
                    {n.category}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDateTime(n.createdAt)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.message}</p>
              </div>
              {!n.read && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                  {t.notifications.unreadBadge}
                </span>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
};
