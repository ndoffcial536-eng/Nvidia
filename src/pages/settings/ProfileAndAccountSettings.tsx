import React, { useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  updateProfile,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { updateUserProfileDetails } from '../../services/nvidiaDb';
import { formatCurrency, formatShortDate } from '../../utils/format';
import {
  compressAvatarToDataUrl,
  validateEmailAddress,
  validatePhoneNumber,
  validateUsername,
} from '../../utils/security';

export const ProfileSettingsSection: React.FC = () => {
  const { firebaseUser, userProfile, t } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(userProfile?.fullName || '');
  const [username, setUsername] = useState(userProfile?.username || '');
  const [email, setEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [country, setCountry] = useState(userProfile?.country || '');
  const [avatarUrl, setAvatarUrl] = useState(userProfile?.avatarUrl || '');
  const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState('');

  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setFullName(userProfile.fullName);
      setUsername(userProfile.username || '');
      setEmail(userProfile.email || firebaseUser?.email || '');
      setPhone(userProfile.phone || '');
      setCountry(userProfile.country || '');
      setAvatarUrl(userProfile.avatarUrl || '');
    }
  }, [userProfile, firebaseUser?.email]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setAvatarUrl(compressed);
      if (!editing) setEditing(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process selected photo.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyUserId = async () => {
    if (!userProfile?.userId8) return;
    await navigator.clipboard.writeText(userProfile.userId8);
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userProfile) return;
    setError(null);
    setSuccess(null);

    const cleanName = fullName.trim();
    const cleanUser = username.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      setError(t.errors.invalidName);
      return;
    }
    if (cleanUser && !validateUsername(cleanUser)) {
      setError(t.errors.invalidUsername);
      return;
    }
    if (!validateEmailAddress(cleanEmail)) {
      setError(t.errors.invalidEmail);
      return;
    }
    if (cleanPhone && !validatePhoneNumber(cleanPhone)) {
      setError(t.errors.invalidPhone);
      return;
    }

    const emailChanged = cleanEmail !== (firebaseUser.email || userProfile.email).toLowerCase();
    const hasPasswordProvider = firebaseUser.providerData.some((p) => p.providerId === 'password');

    setSaving(true);
    try {
      let emailNotice = false;
      if (emailChanged) {
        if (hasPasswordProvider) {
          if (!currentPasswordForEmail) {
            throw new Error(t.errors.reauthRequired);
          }
          const cred = EmailAuthProvider.credential(firebaseUser.email || userProfile.email, currentPasswordForEmail);
          await reauthenticateWithCredential(firebaseUser, cred);
        }
        await verifyBeforeUpdateEmail(firebaseUser, cleanEmail);
        emailNotice = true;
      }

      await updateUserProfileDetails(firebaseUser.uid, {
        fullName: cleanName,
        username: cleanUser || null,
        phone: cleanPhone || null,
        country: country.trim() || null,
        email: cleanEmail,
        avatarUrl: avatarUrl || null,
      });

      await updateProfile(firebaseUser, {
        displayName: cleanName,
      });

      setCurrentPasswordForEmail('');
      setEditing(false);
      setSuccess(
        emailNotice
          ? `${t.settings.profilePage.savedOk} ${t.settings.profilePage.emailVerificationNotice}`
          : t.settings.profilePage.savedOk
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyCurrentEmail = async () => {
    if (!firebaseUser) return;
    setError(null);
    try {
      await sendEmailVerification(firebaseUser);
      setVerifySent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  const avatarSrc = avatarUrl || '/src/assets/images/investor_avatar_emblem_1796548345503.jpg';
  const emailModified = email.trim().toLowerCase() !== (firebaseUser?.email || userProfile?.email || '').toLowerCase();
  const hasPasswordProvider = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t.settings.profilePage.title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.settings.profilePage.subtitle}
          </p>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <Edit3 className="w-4 h-4" />
            <span>{t.settings.profilePage.editProfile}</span>
          </button>
        )}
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

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-6"
      >
        {/* Avatar & Locked ID Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-4">
            <div className="relative">
              <img
                src={avatarSrc}
                alt={fullName || 'NVIDIA Member'}
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-md"
                aria-label={t.settings.profilePage.changePhoto}
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                {userProfile?.fullName || '—'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                >
                  {avatarUrl ? t.settings.profilePage.changePhoto : t.settings.profilePage.uploadPhoto}
                </button>
                {avatarUrl && editing && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.common.delete}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.settings.profilePage.regDate}</p>
              <p className="font-medium text-slate-900 dark:text-white mt-0.5">
                {formatShortDate(userProfile?.createdAt)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">{t.settings.profilePage.status}</p>
              <p
                className={`font-semibold capitalize mt-0.5 ${
                  userProfile?.status === 'suspended'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {userProfile?.status === 'suspended' ? t.common.suspended : t.common.active}
              </p>
            </div>
          </div>
        </div>

        {/* Form Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.profilePage.fullName}
            </label>
            <input
              type="text"
              required
              disabled={!editing}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.profilePage.username}
            </label>
            <input
              type="text"
              disabled={!editing}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="nvidia_trader"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              <span>{t.settings.profilePage.userId}</span>
              <Lock className="w-3.5 h-3.5 text-slate-400" />
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={userProfile?.userId8 || '--------'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#060B14] text-emerald-600 dark:text-emerald-400 font-mono text-sm font-semibold cursor-not-allowed"
              />
              <button
                type="button"
                onClick={handleCopyUserId}
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                aria-label={t.common.copy}
              >
                {copiedId ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.settings.profilePage.email}
              </label>
              {firebaseUser?.emailVerified ? (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  {t.common.verified}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleVerifyCurrentEmail}
                  className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  {verifySent ? 'Verification Sent' : 'Verify Email'}
                </button>
              )}
            </div>
            <input
              type="email"
              required
              disabled={!editing}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.profilePage.phone}
            </label>
            <input
              type="tel"
              disabled={!editing}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+977 9800000000"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.profilePage.country}
            </label>
            <input
              type="text"
              disabled={!editing}
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Nepal / United States / Singapore"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        {editing && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Avatar Image URL (Optional — or use camera upload above)
              </label>
              <input
                type="text"
                value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder={avatarUrl.startsWith('data:') ? 'Uploaded compressed photo active' : 'https://...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            {emailModified && hasPasswordProvider && (
              <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                  <Mail className="w-4 h-4" />
                  <span>Confirm Current Password to Update Email</span>
                </div>
                <input
                  type="password"
                  required
                  value={currentPasswordForEmail}
                  onChange={(e) => setCurrentPasswordForEmail(e.target.value)}
                  placeholder="Enter your current password"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {saving ? t.common.saving : t.common.saveChanges}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  if (userProfile) {
                    setFullName(userProfile.fullName);
                    setUsername(userProfile.username || '');
                    setEmail(userProfile.email || firebaseUser?.email || '');
                    setPhone(userProfile.phone || '');
                    setCountry(userProfile.country || '');
                    setAvatarUrl(userProfile.avatarUrl || '');
                  }
                  setError(null);
                }}
                className="min-h-[42px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};

export const AccountInfoSettingsSection: React.FC = () => {
  const { userProfile, wallet, deposits, withdrawals, investments, transactions, hideBalances, t } = useApp();
  const [copiedKey, setCopiedKey] = useState<'id' | 'ref' | null>(null);

  const approvedDepositsTotal = deposits
    .filter((d) => d.status === 'approved' || d.status === 'COMPLETED')
    .reduce((sum, d) => sum + (d.verifiedAmount ?? d.amount), 0);
  const completedWithdrawalsTotal = withdrawals
    .filter((w) => w.status === 'completed')
    .reduce((sum, w) => sum + w.amount, 0);
  const creditedIncomeTotal = transactions
    .filter(
      (tx) =>
        tx.status === 'completed' &&
        (tx.type === 'Investment Profit' || tx.type === 'Referral Income' || tx.type === 'Weekly Reward')
    )
    .reduce((sum, tx) => sum + tx.amount, 0);
  const totalInvestmentsAmt = investments.reduce((sum, inv) => sum + inv.amount, 0);

  const totalDeposits = Math.max(wallet?.totalDeposited ?? 0, approvedDepositsTotal);
  const totalWithdrawals = Math.max(wallet?.totalWithdrawn ?? 0, completedWithdrawalsTotal);
  const totalEarnings = Math.max(
    (wallet?.totalInvestmentIncome ?? 0) + (wallet?.totalReferralEarnings ?? 0) + (wallet?.totalWeeklyRewards ?? 0),
    creditedIncomeTotal
  );
  const totalInvestments = Math.max(wallet?.totalInvested ?? 0, totalInvestmentsAmt);

  const handleCopy = async (key: 'id' | 'ref', value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.accountPage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.accountPage.subtitle}
        </p>
      </div>

      {/* Account Metadata */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserIcon className="w-4 h-4 text-emerald-500" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Identity &amp; Membership
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.userId}</p>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                {userProfile?.userId8 || '--------'}
              </p>
              {userProfile?.userId8 && (
                <button
                  type="button"
                  onClick={() => handleCopy('id', userProfile.userId8)}
                  className="text-slate-400 hover:text-emerald-500"
                  aria-label="Copy User ID"
                >
                  {copiedKey === 'id' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.username}</p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {userProfile?.username ? `@${userProfile.username}` : userProfile?.fullName || '—'}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.referralCode}</p>
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                {userProfile?.referralCode || '------'}
              </p>
              {userProfile?.referralCode && (
                <button
                  type="button"
                  onClick={() => handleCopy('ref', userProfile.referralCode)}
                  className="text-slate-400 hover:text-emerald-500"
                  aria-label="Copy Referral Code"
                >
                  {copiedKey === 'ref' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.regDate}</p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {formatShortDate(userProfile?.createdAt)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.status}</p>
            <p
              className={`text-sm font-semibold capitalize inline-flex items-center gap-1.5 ${
                userProfile?.status === 'suspended'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{userProfile?.status === 'suspended' ? t.common.suspended : t.common.active}</span>
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Account Tier</p>
            <p className="text-sm font-semibold capitalize text-slate-900 dark:text-white">
              {userProfile?.role === 'admin' ? 'Administrator' : 'Verified Member'}
            </p>
          </div>
        </div>
      </section>

      {/* Real Database Financial Totals */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <WalletIcon className="w-4 h-4 text-emerald-500" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Verified Financial Ledger Summary
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.totalDeposits}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatCurrency(totalDeposits, hideBalances)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.totalWithdrawals}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatCurrency(totalWithdrawals, hideBalances)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.totalEarnings}</p>
            <p className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
              {formatCurrency(totalEarnings, hideBalances)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.totalInvestments}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatCurrency(totalInvestments, hideBalances)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.depositWallet}</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {formatCurrency(wallet?.depositBalance ?? 0, hideBalances)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.accountPage.earnWallet}</p>
            <p className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
              {formatCurrency(wallet?.earnBalance ?? 0, hideBalances)}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
