import React, { useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  LogOut,
  Plus,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  addUserSavedWallet,
  createSecurityAlertNotification,
  deleteUserSavedWallet,
  disableTwoFactor,
  enableTwoFactor,
  enrollTwoFactorSecret,
  logoutAllDevices,
  revokeUserSession,
  updateUserSavedWallet,
} from '../../services/nvidiaDb';
import type { CryptoMethod, UserSavedWallet } from '../../types';
import { formatDateTime } from '../../utils/format';
import { validateCryptoWalletAddress } from '../../utils/security';

const CRYPTO_METHODS: CryptoMethod[] = ['USDT BEP20', 'Bitcoin BTC', 'Litecoin LTC'];

export const SecuritySettingsSection: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    userSecurity,
    userSessions,
    localSessionId,
    markTwoFactorVerifiedLocal,
    logout,
    t,
  } = useApp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdErr, setPwdErr] = useState<string | null>(null);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);

  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [busy2fa, setBusy2fa] = useState(false);
  const [err2fa, setErr2fa] = useState<string | null>(null);
  const [msg2fa, setMsg2fa] = useState<string | null>(null);

  const [confirmLogoutAllOpen, setConfirmLogoutAllOpen] = useState(false);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);

  const hasPasswordProvider = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    setPwdErr(null);
    setPwdMsg(null);

    if (newPassword.length < 6) {
      setPwdErr(t.errors.passwordTooShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdErr(t.errors.passwordMismatch);
      return;
    }

    setSavingPwd(true);
    try {
      const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, cred);
      await updatePassword(firebaseUser, newPassword);
      await createSecurityAlertNotification(
        firebaseUser.uid,
        'Password Updated',
        'Your NVIDIA account password was changed successfully.'
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg(t.settings.securityPage.passwordUpdated);
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleSetup2fa = async () => {
    if (!firebaseUser) return;
    setErr2fa(null);
    setMsg2fa(null);
    setBusy2fa(true);
    try {
      const secret = await enrollTwoFactorSecret(firebaseUser.uid);
      setTotpSecret(secret);
    } catch (err) {
      setErr2fa(err instanceof Error ? err.message : 'Failed to initialize 2FA key.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleVerifyEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setErr2fa(null);
    setMsg2fa(null);
    setBusy2fa(true);
    try {
      await enableTwoFactor(firebaseUser.uid, totpCode);
      markTwoFactorVerifiedLocal();
      setTotpSecret(null);
      setTotpCode('');
      setMsg2fa('Two-Factor Authentication (2FA) is now active.');
    } catch (err) {
      setErr2fa(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleDisable2fa = async () => {
    if (!firebaseUser) return;
    setErr2fa(null);
    setMsg2fa(null);
    setBusy2fa(true);
    try {
      await disableTwoFactor(firebaseUser.uid);
      setMsg2fa('Two-Factor Authentication has been disabled.');
    } catch (err) {
      setErr2fa(err instanceof Error ? err.message : 'Unable to disable 2FA.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusySessionId(sessionId);
    try {
      await revokeUserSession(sessionId);
      if (sessionId === localSessionId) {
        await logout();
      }
    } finally {
      setBusySessionId(null);
    }
  };

  const handleLogoutAllDevices = async () => {
    if (!firebaseUser) return;
    setBusySessionId('all');
    try {
      await logoutAllDevices(firebaseUser.uid, userSessions);
      setConfirmLogoutAllOpen(false);
      await logout();
    } finally {
      setBusySessionId(null);
    }
  };

  const otpAuthUri =
    totpSecret && (userProfile?.email || firebaseUser?.email)
      ? `otpauth://totp/NVIDIA:${encodeURIComponent(userProfile?.email || firebaseUser?.email || 'member')}?secret=${totpSecret}&issuer=NVIDIA`
      : '';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.securityPage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.securityPage.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Change Password */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.settings.securityPage.changePassword}
            </h3>
          </div>

          {!hasPasswordProvider ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Your NVIDIA account authenticates via Google Sign-In. Password resets and recovery are managed directly through your Google Account security settings.
            </div>
          ) : (
            <form onSubmit={handlePasswordChange} className="space-y-3.5">
              {pwdErr && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdErr}</span>
                </div>
              )}
              {pwdMsg && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pwdMsg}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.securityPage.currentPassword}
                </label>
                <div className="relative">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle current password visibility"
                  >
                    {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.securityPage.newPassword}
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle new password visibility"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t.settings.securityPage.confirmNewPassword}
                </label>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle confirm password visibility"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPwd}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {savingPwd ? t.common.saving : t.settings.securityPage.updatePassword}
              </button>
            </form>
          )}
        </section>

        {/* Two-Factor Authentication + Last Login */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {t.settings.securityPage.twoFactorTitle}
                </h3>
              </div>
              <span
                className={`text-xs font-semibold ${
                  userSecurity?.twoFactorEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {userSecurity?.twoFactorEnabled ? 'Enabled (TOTP)' : 'Disabled'}
              </span>
            </div>

            {err2fa && (
              <div className="p-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs">
                {err2fa}
              </div>
            )}
            {msg2fa && (
              <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs">
                {msg2fa}
              </div>
            )}

            {userSecurity?.twoFactorEnabled ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Authenticator App 2FA is active. New browser sessions require a 6-digit TOTP verification code before accessing your NVIDIA wallet or investments.
                </p>
                <button
                  type="button"
                  disabled={busy2fa}
                  onClick={handleDisable2fa}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                >
                  {busy2fa ? t.common.loading : t.settings.securityPage.disable2fa}
                </button>
              </div>
            ) : totpSecret ? (
              <form onSubmit={handleVerifyEnable2fa} className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-2">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    1. Add this setup key to Google Authenticator, Authy, or 1Password:
                  </p>
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-700">
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 break-all">
                      {totpSecret}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(totpSecret);
                        setCopiedSecret(true);
                        window.setTimeout(() => setCopiedSecret(false), 1600);
                      }}
                      className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                    >
                      {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSecret ? t.common.copied : t.common.copy}</span>
                    </button>
                  </div>
                  {otpAuthUri && (
                    <p className="font-mono text-[10px] text-slate-500 break-all">
                      {otpAuthUri}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    2. Enter the 6-digit verification code from your authenticator app
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-sm tracking-widest"
                  />
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={busy2fa || totpCode.length !== 6}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    Verify &amp; Enable 2FA
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTotpSecret(null);
                      setTotpCode('');
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Add time-based one-time password (TOTP) 2FA verification to guard against unauthorized device logins.
                </p>
                <button
                  type="button"
                  disabled={busy2fa}
                  onClick={handleSetup2fa}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  {busy2fa ? t.common.loading : t.settings.securityPage.enable2fa}
                </button>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-500" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.settings.securityPage.lastLogin}
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
                <p className="text-slate-500 dark:text-slate-400">Device / Browser</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {userSecurity?.lastLoginDevice || 'Current Browser'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
                <p className="text-slate-500 dark:text-slate-400">Timestamp</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {userSecurity?.lastLoginAt ? formatDateTime(userSecurity.lastLoginAt) : 'Active Now'}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Active Devices & Login History */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.settings.securityPage.activeDevices} ({userSessions.length})
            </h3>
          </div>

          <button
            type="button"
            onClick={() => setConfirmLogoutAllOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.settings.securityPage.logoutAllDevices}</span>
          </button>
        </div>

        {userSessions.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No session records recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {userSessions.map((s) => {
              const isCurrent = s.id === localSessionId;
              return (
                <div key={s.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-emerald-500 shrink-0">
                      {s.os === 'Android' || s.os === 'iOS' ? (
                        <Smartphone className="w-4 h-4" />
                      ) : (
                        <Laptop className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {s.deviceName}
                        </span>
                        {isCurrent && (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            · Current Device
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-semibold capitalize ${
                            s.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          · {s.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Last active: {formatDateTime(s.lastActiveAt)} · First seen: {formatDateTime(s.createdAt)}
                      </p>
                    </div>
                  </div>

                  {s.status === 'active' && (
                    <button
                      type="button"
                      disabled={busySessionId === s.id}
                      onClick={() => handleRevokeSession(s.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      {busySessionId === s.id ? '...' : isCurrent ? 'Sign Out' : 'Revoke'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Confirm Logout All Devices Modal */}
      {confirmLogoutAllOpen && (
        <div
          onClick={() => setConfirmLogoutAllOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.settings.securityPage.logoutAllDevices}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t.settings.securityPage.logoutAllConfirm}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmLogoutAllOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={busySessionId === 'all'}
                onClick={handleLogoutAllDevices}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                {busySessionId === 'all' ? t.common.loading : t.common.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const WalletAddressesSettingsSection: React.FC = () => {
  const { firebaseUser, savedWallets, t } = useApp();

  const [currency, setCurrency] = useState<CryptoMethod>('USDT BEP20');
  const [label, setLabel] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [editingWallet, setEditingWallet] = useState<UserSavedWallet | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserSavedWallet | null>(null);

  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const resetForm = () => {
    setEditingWallet(null);
    setCurrency('USDT BEP20');
    setLabel('');
    setWalletAddress('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setSuccess(null);

    if (!validateCryptoWalletAddress(currency, walletAddress)) {
      setError(t.errors.invalidWalletAddress);
      return;
    }

    setSaving(true);
    try {
      if (editingWallet) {
        await updateUserSavedWallet({
          id: editingWallet.id,
          currency,
          label,
          walletAddress,
        });
        setSuccess(`${currency} wallet address updated.`);
      } else {
        await addUserSavedWallet({
          uid: firebaseUser.uid,
          currency,
          label,
          walletAddress,
        });
        setSuccess(`${currency} wallet address saved.`);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save wallet address.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (w: UserSavedWallet) => {
    await navigator.clipboard.writeText(w.walletAddress);
    setCopiedId(w.id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteUserSavedWallet(deleteTarget.id);
      if (editingWallet?.id === deleteTarget.id) resetForm();
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete wallet.');
    } finally {
      setSaving(false);
    }
  };

  const addressPlaceholder =
    currency === 'USDT BEP20'
      ? '0x... (42-char BEP20 address)'
      : currency === 'Bitcoin BTC'
      ? 'bc1... or 1... / 3...'
      : 'ltc1... or L... / M...';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.walletsPage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.walletsPage.subtitle}
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {editingWallet ? t.settings.walletsPage.editAddress : t.settings.walletsPage.addAddress}
            </h3>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.walletsPage.currency}
            </label>
            <div className="grid grid-cols-1 gap-2">
              {CRYPTO_METHODS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCurrency(item)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                    currency === item
                      ? 'border-emerald-500 bg-emerald-500/10 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.walletsPage.label}
            </label>
            <input
              type="text"
              maxLength={60}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., Binance Main Payout"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.walletsPage.address}
            </label>
            <input
              type="text"
              required
              value={walletAddress}
              onChange={(e) => setWalletAddress(e.target.value)}
              placeholder={addressPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-xs"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {saving ? t.common.saving : editingWallet ? t.common.saveChanges : t.settings.walletsPage.addAddress}
            </button>
            {editingWallet && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[42px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
            )}
          </div>
        </form>

        {/* Saved Wallets List */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <WalletIcon className="w-4 h-4 text-emerald-500" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Saved Payout Wallets ({savedWallets.length})
              </h3>
            </div>
          </div>

          {savedWallets.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <WalletIcon className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {t.settings.walletsPage.noWallets}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add USDT BEP20, BTC, or LTC payout addresses for 1-click withdrawal selection.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {savedWallets.map((w) => (
                <div key={w.id} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {w.currency}
                      </span>
                      {w.label && (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          · {w.label}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(w)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                      >
                        {copiedId === w.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === w.id ? t.common.copied : t.common.copy}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWallet(w);
                          setCurrency(w.currency);
                          setLabel(w.label || '');
                          setWalletAddress(w.walletAddress);
                          setError(null);
                          setSuccess(null);
                        }}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{t.common.edit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(w)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.common.delete}</span>
                      </button>
                    </div>
                  </div>

                  <p className="font-mono text-xs text-slate-600 dark:text-slate-300 break-all bg-slate-50 dark:bg-[#080E1A] p-2.5 rounded-xl">
                    {w.walletAddress}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirm Delete Wallet Modal */}
      {deleteTarget && (
        <div
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.settings.walletsPage.deleteConfirm}
            </h3>
            <p className="font-mono text-xs text-slate-600 dark:text-slate-300 break-all bg-slate-50 dark:bg-[#080E1A] p-3 rounded-xl">
              {deleteTarget.currency}: {deleteTarget.walletAddress}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
              >
                {saving ? t.common.loading : t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
