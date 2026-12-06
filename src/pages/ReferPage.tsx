import React, { useState } from 'react';
import { ArrowLeft, Check, Copy, Share2, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDateTime } from '../utils/format';

export const ReferPage: React.FC = () => {
  const { userProfile, wallet, referrals, publicProfiles, appConfig, navigate, hideBalances } = useApp();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const referralCode = userProfile?.referralCode || '';
  const referralLink = referralCode ? `${window.location.origin}/?ref=${referralCode}` : '';
  const activeCount = referrals.filter((r) => r.status === 'active').length;
  const bonusPercent = appConfig?.referralBonusPercent ?? 5;

  const copyCode = async () => {
    if (!referralCode) return;
    await navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyLink = async () => {
    if (!referralLink) return;
    await navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const shareInvite = async () => {
    if (!referralLink) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'NVIDIA Crypto Investment',
          text: `Register on NVIDIA with my referral code ${referralCode}`,
          url: referralLink,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await copyLink();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 hover:border-emerald-500/40"
          aria-label="Back to Home"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Refer &amp; Earn
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Earn {bonusPercent}% referral income on your invited users&apos; verified qualifying deposits.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-5">
          <div className="space-y-3">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Your Unique Referral Code
            </p>
            <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A]">
              <span className="font-mono text-2xl font-bold tracking-wider text-emerald-600 dark:text-emerald-400">
                {referralCode || '------'}
              </span>
              <button
                type="button"
                onClick={copyCode}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Referral Registration Link
            </p>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
              {referralLink}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={copyLink}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={shareInvite}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Invite</span>
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#080E1A] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              Link clicks are never counted as referrals. A referral is recorded only after a new user completes registration with your verified code, and rewards are credited once per verified qualifying deposit.
            </span>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-3 gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Referrals</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {referrals.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Referrals</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {activeCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Referral Income</p>
              <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                {formatCurrency(wallet?.totalReferralEarnings ?? 0, hideBalances)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Registered Referrals
            </h2>
            {referrals.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-600 dark:text-slate-300">No referrals registered yet</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Share your code or link to invite friends to NVIDIA.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {referrals.map((ref) => {
                  const prof = publicProfiles[ref.referredUid];
                  return (
                    <div key={ref.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {prof?.fullName || 'NVIDIA Member'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          ID {prof?.userId8 || '--------'} · Joined {formatDateTime(ref.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatCurrency(ref.totalRewardEarned, hideBalances)}
                        </p>
                        <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
                          {ref.status}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
