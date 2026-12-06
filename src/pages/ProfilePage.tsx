import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronRight,
  Globe,
  Headphones,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Settings,
  Shield,
  Sun,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import { useApp } from '../context/AppContext';
import { updateUserPreferences, updateUserProfileDetails } from '../services/nvidiaDb';
import type { LanguageCode } from '../types';
import { formatShortDate } from '../utils/format';

export const ProfilePage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    preferences,
    themeMode,
    setThemeMode,
    language,
    setLanguage,
    isAdmin,
    navigate,
    navigateToSettings,
    t,
  } = useApp();

  const [fullName, setFullName] = useState(userProfile?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState(userProfile?.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [verifySent, setVerifySent] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName);
      setAvatarUrl(userProfile.avatarUrl || '');
    }
  }, [userProfile]);

  const hasPasswordProvider = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setProfileErr(null);
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      await updateUserProfileDetails(firebaseUser.uid, {
        fullName,
        avatarUrl: avatarUrl || null,
      });
      await updateProfile(firebaseUser, { displayName: fullName.trim() });
      setProfileMsg(t.settings.profilePage.savedOk);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    setPwdErr(null);
    setPwdMsg(null);

    if (newPassword.length < 6) {
      setPwdErr(t.errors.passwordTooShort);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdErr(t.errors.passwordMismatch);
      return;
    }

    setSavingPwd(true);
    try {
      const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, cred);
      await updatePassword(firebaseUser, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwdMsg(t.settings.securityPage.passwordUpdated);
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleNotificationsToggle = async () => {
    if (!firebaseUser || !preferences) return;
    await updateUserPreferences(firebaseUser.uid, {
      notificationsEnabled: !preferences.notificationsEnabled,
    });
  };

  const handleSendVerification = async () => {
    if (!firebaseUser) return;
    await sendEmailVerification(firebaseUser);
    setVerifySent(true);
  };

  const avatarSrc =
    userProfile?.avatarUrl || '/src/assets/images/investor_avatar_emblem_1796548345503.jpg';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {t.nav.profile} &amp; {t.nav.settings}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.settings.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 text-xs font-semibold transition-colors"
          >
            <Settings className="w-4 h-4 text-emerald-500" />
            <span>{t.common.openSettings}</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <Shield className="w-4 h-4" />
              <span>{t.nav.admin}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setLogoutModalOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.common.signOut}</span>
          </button>
        </div>
      </div>

      {/* Identity Overview Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <img
            src={avatarSrc}
            alt={userProfile?.fullName || 'Investor avatar'}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Display Name</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {userProfile?.fullName || '—'}
              </p>
              {userProfile?.username && (
                <p className="text-xs text-slate-500 dark:text-slate-400">@{userProfile.username}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">8-Digit User ID</p>
              <p className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {userProfile?.userId8 || '--------'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Referral Code</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {userProfile?.referralCode || '------'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Account Status</p>
              <p className="font-semibold capitalize text-emerald-600 dark:text-emerald-400 mt-0.5">
                {userProfile?.status || 'active'}
              </p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Email &amp; Phone</p>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <span className="text-sm text-slate-800 dark:text-slate-200">
                  {userProfile?.email || firebaseUser?.email}
                </span>
                {firebaseUser?.emailVerified ? (
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    · {t.common.verified}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleSendVerification}
                    className="text-xs text-amber-600 dark:text-amber-400 font-medium hover:underline"
                  >
                    {verifySent ? '· Verification Email Sent' : '· Verify Email'}
                  </button>
                )}
              </div>
              {userProfile?.phone && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{userProfile.phone}</p>
              )}
            </div>
            <div className="col-span-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Registered &amp; Region</p>
              <p className="text-sm text-slate-800 dark:text-slate-200 mt-0.5">
                {formatShortDate(userProfile?.createdAt)}
                {userProfile?.country ? ` · ${userProfile.country}` : ''}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Settings Shortcuts */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { sec: 'profile' as const, label: t.settings.sections.profile.title, icon: UserIcon },
          { sec: 'wallets' as const, label: t.settings.sections.wallets.title, icon: Wallet },
          { sec: 'security' as const, label: t.settings.sections.security.title, icon: Lock },
          { sec: 'support' as const, label: t.settings.sections.support.title, icon: Headphones },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.sec}
              type="button"
              onClick={() => navigateToSettings(item.sec)}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4 flex items-center justify-between gap-2 hover:border-emerald-500/40 transition-colors text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {item.label}
                </span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Edit Profile */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-emerald-500" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.settings.profilePage.editProfile}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigateToSettings('profile')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Full Editor →
            </button>
          </div>

          {profileErr && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{profileErr}</span>
            </div>
          )}
          {profileMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{profileMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.settings.profilePage.fullName}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Profile Picture URL (Optional)
              </label>
              <input
                type="text"
                value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder={avatarUrl.startsWith('data:') ? 'Uploaded photo active (manage in Full Editor)' : 'https://...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
            >
              {savingProfile ? t.common.saving : t.common.saveChanges}
            </button>
          </form>
        </section>

        {/* Preferences + Password */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Theme, Language &amp; Notifications
            </h2>

            <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                {themeMode === 'system' ? (
                  <Monitor className="w-4 h-4 text-emerald-500" />
                ) : themeMode === 'dark' ? (
                  <Moon className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Global Theme</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Saved across your account</p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                {(['dark', 'light', 'system'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setThemeMode(mode)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                      themeMode === mode
                        ? 'bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-emerald-500" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    {t.settings.sections.language.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    English / नेपाली
                  </p>
                </div>
              </div>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs font-medium"
              >
                <option value="en">English</option>
                <option value="ne">नेपाली</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 py-2">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-emerald-500" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    {t.settings.sections.notifications.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Configure 13 alert categories in Settings
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleNotificationsToggle}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  preferences?.notificationsEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {preferences?.notificationsEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-500" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {t.settings.securityPage.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigateToSettings('security')}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                2FA &amp; Devices →
              </button>
            </div>

            {!hasPasswordProvider ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your account uses Google Sign-In authentication. Password management is handled securely through your Google Account.
              </p>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-3">
                {pwdErr && (
                  <div className="p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                    {pwdErr}
                  </div>
                )}
                {pwdMsg && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs">
                    {pwdMsg}
                  </div>
                )}
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t.settings.securityPage.currentPassword}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.settings.securityPage.newPassword}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                />
                <input
                  type="password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder={t.settings.securityPage.confirmNewPassword}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                />
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  {savingPwd ? t.common.saving : t.settings.securityPage.updatePassword}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>

      <LogoutConfirmModal open={logoutModalOpen} onClose={() => setLogoutModalOpen(false)} />
    </div>
  );
};
