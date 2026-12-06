import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  Share2,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IncomeChart } from '../components/IncomeChart';
import { formatCryptoPrice, formatCurrency, formatDateTime, formatShortDate, getCurrentWeekWindow, toDate } from '../utils/format';

const INCOME_TYPES = new Set(['Investment Profit', 'Referral Income', 'Weekly Reward']);

export const HomePage: React.FC = () => {
  const {
    userProfile,
    wallet,
    investments,
    transactions,
    referrals,
    rankings,
    publicProfiles,
    marketTickers,
    marketLoading,
    marketError,
    refreshMarket,
    hideBalances,
    toggleHideBalances,
    navigate,
    appConfig,
    t,
  } = useApp();

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const depositBalance = wallet?.depositBalance ?? 0;
  const earnBalance = wallet?.earnBalance ?? 0;
  const activeInvestment = wallet?.activeInvestment ?? 0;
  const completedInvestment = wallet?.completedInvestment ?? 0;
  const totalInvestmentIncome = wallet?.totalInvestmentIncome ?? 0;
  const totalReferralEarnings = wallet?.totalReferralEarnings ?? 0;
  const totalWeeklyRewards = wallet?.totalWeeklyRewards ?? 0;

  // Non-overlapping total account balance
  const totalAccountBalance = depositBalance + earnBalance + activeInvestment;
  const totalProfit = totalInvestmentIncome + totalReferralEarnings + totalWeeklyRewards;

  const incomeStats = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400_000;
    const weekAgo = startOfToday - 6 * 86400_000;
    const monthAgo = startOfToday - 29 * 86400_000;

    let today = 0;
    let yesterday = 0;
    let weekly = 0;
    let monthly = 0;
    let lifetime = 0;

    for (const tx of transactions) {
      if (tx.status !== 'completed' || !INCOME_TYPES.has(tx.type)) continue;
      lifetime += tx.amount;
      const d = toDate(tx.createdAt)?.getTime();
      if (!d) continue;
      if (d >= startOfToday) today += tx.amount;
      else if (d >= startOfYesterday && d < startOfToday) yesterday += tx.amount;
      if (d >= weekAgo) weekly += tx.amount;
      if (d >= monthAgo) monthly += tx.amount;
    }

    return { today, yesterday, weekly, monthly, lifetime };
  }, [transactions]);

  const referralLink = userProfile
    ? `${window.location.origin}/?ref=${userProfile.referralCode}`
    : '';
  const activeReferralsCount = referrals.filter((r) => r.status === 'active').length;
  const { weekId } = getCurrentWeekWindow();

  const handleCopyCode = async () => {
    if (!userProfile) return;
    await navigator.clipboard.writeText(userProfile.referralCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyLink = async () => {
    if (!referralLink) return;
    await navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleShare = async () => {
    if (!referralLink || !userProfile) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join NVIDIA Crypto Investment',
          text: `Use my NVIDIA referral code ${userProfile.referralCode}`,
          url: referralLink,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  return (
    <div className="space-y-6">
      {/* Welcome Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {t.home.welcome}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              {userProfile?.fullName || 'Investor'}
            </h1>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              ID {userProfile?.userId8 || '--------'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleHideBalances}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-500/40 transition-colors"
        >
          {hideBalances ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          <span>{hideBalances ? t.home.showBalances : t.home.hideBalances}</span>
        </button>
      </div>

      {/* Dominant Focal Anchor: Total Assets Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.home.totalAccountBalance}
            </p>
            <p className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(totalAccountBalance, hideBalances)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.home.balanceBreakdown}
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-5 pt-2 lg:pt-0 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-6">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.depositBalance}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatCurrency(depositBalance, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.earnBalance}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                {formatCurrency(earnBalance, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.activeInvestment}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatCurrency(activeInvestment, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.totalProfit}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                {formatCurrency(totalProfit, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.todaysIncome}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatCurrency(incomeStats.today, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.home.completedInv}</p>
              <p className="font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatCurrency(completedInvestment, hideBalances)}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate('deposit')}
            className="min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
            <span>{t.home.quickDeposit}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('withdraw')}
            className="min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/50 text-slate-900 dark:text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ArrowUpRight className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{t.home.quickWithdraw}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('invest')}
            className="min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/50 text-slate-900 dark:text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <TrendingUp className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{t.home.quickInvest}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('refer')}
            className="min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/50 text-slate-900 dark:text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Users className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{t.home.quickRefer}</span>
          </button>
        </div>
      </section>

      {/* Income Analytics + Live Crypto Market */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Income Analytics */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.home.incomeAnalytics}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Verified credited earnings
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Today</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(incomeStats.today, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Yesterday</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(incomeStats.yesterday, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Weekly</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(incomeStats.weekly, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Monthly</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(incomeStats.monthly, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Lifetime</p>
              <p className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {formatCurrency(incomeStats.lifetime, hideBalances)}
              </p>
            </div>
          </div>

          <IncomeChart transactions={transactions} hideBalances={hideBalances} />
        </section>

        {/* Live Crypto Market */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.home.cryptoMarket}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live spot rates · {marketTickers[0]?.source || 'Public Market Feed'}
              </p>
            </div>
            <button
              type="button"
              onClick={refreshMarket}
              disabled={marketLoading}
              aria-label="Refresh crypto prices"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500/50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${marketLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {marketError ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
                Market feed unavailable
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{marketError}</p>
            </div>
          ) : marketTickers.length === 0 ? (
            <div className="space-y-3 py-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {marketTickers.map((t) => {
                const up = t.change24h >= 0;
                return (
                  <div key={t.pair} className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.pair}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t.name}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCryptoPrice(t.price)}
                      </p>
                      <p
                        className={`font-mono text-xs font-medium tabular-nums ${
                          up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {up ? '+' : ''}
                        {t.change24h.toFixed(2)}%
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Investment Overview + Referral Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.home.investmentOverview}
            </h2>
            <button
              type="button"
              onClick={() => navigate('invest')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              <span>{t.home.managePlans}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Invested</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalInvested ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Active Inv.</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(activeInvestment, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Completed Inv.</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(completedInvestment, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Inv. Income</p>
              <p className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {formatCurrency(totalInvestmentIncome, hideBalances)}
              </p>
            </div>
          </div>

          {investments.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-slate-600 dark:text-slate-300">No active investment positions</p>
              <button
                type="button"
                onClick={() => navigate('invest')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                Explore Spot &amp; Futures Plans
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {investments.slice(0, 4).map((inv) => (
                <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {inv.planName} · <span className="font-mono text-xs text-slate-500">{inv.investmentCode}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Matures {formatShortDate(inv.maturityDate)} · Status: <span className="capitalize">{inv.status}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(inv.amount, hideBalances)}
                    </p>
                    <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                      Credited: {formatCurrency(inv.actualCreditedIncome, hideBalances)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Referral Overview */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.home.referralOverview}
            </h2>
            <button
              type="button"
              onClick={() => navigate('refer')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              View Network
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">My Referral Code</p>
                <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  {userProfile?.referralCode || '------'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Referrals</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {referrals.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Active</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {activeReferralsCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Earned</p>
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCurrency(totalReferralEarnings, hideBalances)}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Weekly Leaderboard + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weekly Leaderboard */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.home.weeklyLeaderboard}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Period {weekId} · 1st ${appConfig?.rank1Reward ?? 5} · 2nd ${appConfig?.rank2Reward ?? 3} · 3rd ${appConfig?.rank3Reward ?? 2}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('rank')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              {t.home.fullRanks}
            </button>
          </div>

          {rankings.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Trophy className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No ranked weekly activity recorded yet for {weekId}.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {rankings.slice(0, 5).map((r) => {
                const profile = publicProfiles[r.uid];
                return (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs font-bold w-6 text-emerald-600 dark:text-emerald-400 shrink-0">
                        #{r.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {profile?.fullName || 'NVIDIA Member'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          ID {profile?.userId8 || '--------'}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(r.eligibleAmount, hideBalances)}
                      </p>
                      <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                        Reward: ${r.rewardAmount.toFixed(2)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Transactions (Latest 10) */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {t.home.recentTransactions}
            </h2>
            <button
              type="button"
              onClick={() => navigate('transactions')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              {t.home.viewAll}
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm text-slate-600 dark:text-slate-300">No transaction records yet</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Deposits, investments, profits, referral income, and withdrawals will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">ID &amp; Type</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {transactions.slice(0, 10).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-900 dark:text-white">{tx.type}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{tx.txCode}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td className="py-2.5 pr-3 text-xs font-medium capitalize">
                        <span
                          className={
                            tx.status === 'completed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : tx.status === 'rejected'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatCurrency(tx.amount, hideBalances)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
