import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  History,
  Lock,
  ShieldCheck,
  Wallet as WalletIcon,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getEffectiveWithdrawalSettings,
  getWithdrawalNetwork,
  getWithdrawalStatusLabel,
  isPlatformDepositAddress,
  isWithdrawalCompletedStatus,
  isWithdrawalFailedOrRejectedStatus,
  isWithdrawalPendingStatus,
  submitWithdrawalRequest,
} from '../services/nvidiaDb';
import type { CryptoMethod } from '../types';
import { formatCurrency, formatDateTime, generateSafeId } from '../utils/format';
import { validateCryptoWalletAddress } from '../utils/security';
import {
  BitcoinLogo,
  CryptoMethodLogo,
  EWalletLogo,
  LitecoinLogo,
  UsdtBep20Logo,
} from '../components/CryptoBrandIcons';
import { WithdrawalHistoryPage } from './WithdrawalHistoryPage';

type WithdrawView = 'hub' | 'usdt' | 'btc' | 'ltc' | 'history';

interface CoinMeta {
  view: 'usdt' | 'btc' | 'ltc';
  method: CryptoMethod;
  title: string;
  symbol: string;
  networkTitle: string;
  addressPlaceholder: string;
  addressHint: string;
  warningText: string;
  steps: string[];
}

const COIN_META: Record<'usdt' | 'btc' | 'ltc', CoinMeta> = {
  usdt: {
    view: 'usdt',
    method: 'USDT BEP20',
    title: 'USDT BEP20 Withdrawal',
    symbol: 'USDT',
    networkTitle: 'BNB Smart Chain (BEP20)',
    addressPlaceholder: '0x...',
    addressHint: 'Must be a valid BEP20 address starting with 0x followed by 40 hex characters.',
    warningText:
      'Enter only your personal BNB Smart Chain (BEP20) receiving wallet address. Do NOT enter a platform deposit address or a non-BEP20 network address.',
    steps: [
      'Confirm your available Earn Wallet balance and withdrawal limits below.',
      'Enter the USD withdrawal amount (fees are transparently calculated before submission).',
      'Paste and confirm your personal USDT BEP20 (BNB Smart Chain) receiving wallet address.',
      'Submit your request. Your balance is reserved immediately and no screenshot upload is required.',
    ],
  },
  btc: {
    view: 'btc',
    method: 'Bitcoin BTC',
    title: 'Bitcoin Withdrawal',
    symbol: 'BTC',
    networkTitle: 'Bitcoin Mainnet (BTC Network)',
    addressPlaceholder: 'bc1... or 1... or 3...',
    addressHint: 'Accepts valid Bitcoin Legacy (1...), P2SH (3...), or Native SegWit (bc1...) addresses.',
    warningText:
      'Only enter a genuine Bitcoin Mainnet (BTC Network) wallet address. Never enter a BEP20 address or platform deposit address.',
    steps: [
      'Verify your Earn Wallet balance meets the Bitcoin minimum withdrawal threshold.',
      'Specify your withdrawal amount and review the Bitcoin network fee breakdown.',
      'Enter and re-confirm your Bitcoin Mainnet receiving address.',
      'Submit for Admin review and on-chain payout verification.',
    ],
  },
  ltc: {
    view: 'ltc',
    method: 'Litecoin LTC',
    title: 'Litecoin Withdrawal',
    symbol: 'LTC',
    networkTitle: 'Litecoin Mainnet (LTC Network)',
    addressPlaceholder: 'ltc1... or L... or M...',
    addressHint: 'Accepts valid Litecoin Mainnet (L..., M..., or ltc1...) addresses.',
    warningText:
      'Only enter a genuine Litecoin Mainnet (LTC Network) wallet address. Never enter a platform deposit address.',
    steps: [
      'Check your available Earn Wallet balance and Litecoin withdrawal limits.',
      'Enter the withdrawal amount to inspect fees and estimated received total.',
      'Provide and confirm your personal Litecoin (LTC) receiving wallet address.',
      'Submit directly — no payment screenshot or proof attachment is needed.',
    ],
  },
};

export const WithdrawPage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    wallet,
    appConfig,
    withdrawals,
    savedWallets,
    navigate,
    navigateToSettings,
    hideBalances,
  } = useApp();

  const [view, setView] = useState<WithdrawView>('hub');
  const [historyCryptoFilter, setHistoryCryptoFilter] = useState<'ALL' | CryptoMethod>('ALL');
  const [comingSoonNotice, setComingSoonNotice] = useState<string | null>(null);

  // Coin form state
  const [amount, setAmount] = useState('');
  const [walletAddress, setWalletAddress] = useState('');
  const [confirmAddress, setConfirmAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(generateSafeId('wdr'));
  const inFlightRef = useRef<boolean>(false);

  const settings = useMemo(() => getEffectiveWithdrawalSettings(appConfig), [appConfig]);
  const earnBalance = wallet?.earnBalance ?? 0;
  const totalWithdrawn = wallet?.totalWithdrawn ?? 0;

  const { pendingTotal, pendingCount } = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (const w of withdrawals) {
      if (isWithdrawalPendingStatus(w.status)) {
        sum += w.totalDeduction ?? w.amount;
        count += 1;
      }
    }
    return { pendingTotal: Number(sum.toFixed(2)), pendingCount: count };
  }, [withdrawals]);

  const resetCoinForm = () => {
    setAmount('');
    setWalletAddress('');
    setConfirmAddress('');
    setError(null);
    setSuccess(null);
    idempotencyKeyRef.current = generateSafeId('wdr');
  };

  const openCoinPage = (target: 'usdt' | 'btc' | 'ltc') => {
    resetCoinForm();
    setComingSoonNotice(null);
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openHistory = (filter: 'ALL' | CryptoMethod = 'ALL') => {
    setHistoryCryptoFilter(filter);
    setView('history');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (view === 'history') {
    return (
      <WithdrawalHistoryPage
        onBack={() => setView('hub')}
        initialFilterCrypto={historyCryptoFilter}
      />
    );
  }

  // =========================================================================
  // VIEW: SEPARATE FULL-SCREEN FORM FOR USDT BEP20 / BITCOIN / LITECOIN
  // =========================================================================
  if (view === 'usdt' || view === 'btc' || view === 'ltc') {
    const meta = COIN_META[view];
    const methodCfg =
      view === 'usdt'
        ? settings.usdtBep20
        : view === 'btc'
        ? settings.bitcoin
        : settings.litecoin;

    const minWdr = methodCfg.minWithdrawal;
    const maxWdr = methodCfg.maxWithdrawal;
    const networkFee = methodCfg.networkFee;
    const serviceFee = methodCfg.serviceFee;

    const parsedAmount = Number.parseFloat(amount);
    const validPositive = Number.isFinite(parsedAmount) && parsedAmount > 0;
    const totalDeduction = validPositive ? Number(parsedAmount.toFixed(2)) : 0;
    const expectedReceived = validPositive
      ? Number((totalDeduction - networkFee - serviceFee).toFixed(2))
      : 0;

    const cleanAddr = walletAddress.trim();
    const cleanConfirm = confirmAddress.trim();
    const isAddrValid = cleanAddr.length > 0 && validateCryptoWalletAddress(meta.method, cleanAddr);
    const isPlatformAddr = cleanAddr.length > 0 && isPlatformDepositAddress(cleanAddr, appConfig);
    const addressesMatch = cleanAddr.length > 0 && cleanAddr === cleanConfirm;

    const matchingSavedWallets = savedWallets.filter(
      (sw) => sw.currency === meta.method && !isPlatformDepositAddress(sw.walletAddress, appConfig)
    );
    const coinWithdrawals = withdrawals.filter((w) => w.method === meta.method).slice(0, 6);

    const maxAllowedForUser = Math.min(earnBalance, maxWdr);

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!firebaseUser || inFlightRef.current) return;

      setError(null);
      setSuccess(null);

      if (!methodCfg.enabled) {
        setError(`${meta.method} withdrawals are currently disabled by platform administration.`);
        return;
      }

      if (!Number.isFinite(parsedAmount) || parsedAmount < minWdr) {
        setError(`Minimum ${meta.method} withdrawal amount is ${formatCurrency(minWdr)}.`);
        return;
      }

      if (parsedAmount > maxWdr) {
        setError(`Maximum ${meta.method} withdrawal amount per request is ${formatCurrency(maxWdr)}.`);
        return;
      }

      if (totalDeduction > earnBalance) {
        setError('Insufficient available Earn Wallet balance for this withdrawal.');
        return;
      }

      if (expectedReceived <= 0) {
        setError(
          `Withdrawal amount must exceed combined network and service fees (${formatCurrency(networkFee + serviceFee)}).`
        );
        return;
      }

      if (!cleanAddr) {
        setError('Please enter your receiving wallet address.');
        return;
      }

      if (isPlatformAddr) {
        setError('Platform deposit addresses cannot be used as a withdrawal receiving address.');
        return;
      }

      if (!isAddrValid) {
        setError(`Invalid ${meta.method} (${meta.networkTitle}) receiving wallet address format.`);
        return;
      }

      if (!addressesMatch) {
        setError('Receiving wallet address and confirmation address do not match.');
        return;
      }

      inFlightRef.current = true;
      setSubmitting(true);
      try {
        const res = await submitWithdrawalRequest({
          uid: firebaseUser.uid,
          userId8: userProfile?.userId8 ?? null,
          username: userProfile?.fullName ?? null,
          amount: totalDeduction,
          method: meta.method,
          walletAddress: cleanAddr,
          confirmAddress: cleanConfirm,
          idempotencyKey: idempotencyKeyRef.current,
        });

        setAmount('');
        setWalletAddress('');
        setConfirmAddress('');
        idempotencyKeyRef.current = generateSafeId('wdr');
        setSuccess(
          `Withdrawal request ${res.withdrawalCode} submitted. ${formatCurrency(totalDeduction)} has been reserved from your Earn Wallet and is now PENDING REVIEW.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to submit withdrawal request.');
      } finally {
        inFlightRef.current = false;
        setSubmitting(false);
      }
    };

    return (
      <div className="space-y-5">
        {/* Coin Form Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('hub')}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
              aria-label="Back to Withdrawal Methods"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <CryptoMethodLogo method={meta.method} className="w-10 h-10 shrink-0" />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {meta.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
                Network:{' '}
                <span className="font-semibold text-slate-800 dark:text-white">{meta.networkTitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openHistory(meta.method)}
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-semibold text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
          >
            <History className="w-4 h-4 text-[#00D68F]" />
            <span>History</span>
          </button>
        </div>

        {/* Network Warning Banner */}
        <div className="rounded-2xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-[#FBBF24] shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200 leading-relaxed">
            {meta.warningText}
          </p>
        </div>

        {!methodCfg.enabled && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>
              {meta.method} withdrawals are currently disabled in platform configuration. Submissions are paused.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Balance Strip & Withdrawal Form */}
          <div className="lg:col-span-7 space-y-5">
            {/* Available Balance & Limits Strip */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 dark:bg-[#19283D]/70 border border-slate-200/70 dark:border-[#26364B] px-3.5 py-2.5">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                    Available Earn Balance
                  </span>
                  <span className="font-mono text-base font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                    {formatCurrency(earnBalance, hideBalances)}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#19283D]/70 border border-slate-200/70 dark:border-[#26364B] px-3.5 py-2.5">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                    Minimum Withdrawal
                  </span>
                  <span className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(minWdr)}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#19283D]/70 border border-slate-200/70 dark:border-[#26364B] px-3.5 py-2.5">
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                    Maximum Withdrawal
                  </span>
                  <span className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(maxWdr)}
                  </span>
                </div>
              </div>
            </section>

            {/* Form Card */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Request {meta.method} Payout
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  No screenshot upload required. Funds are reserved cleanly from your Earn Wallet upon submission.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs sm:text-sm">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#00D68F]/10 border border-[#00D68F]/35 text-emerald-700 dark:text-[#00D68F] text-xs sm:text-sm font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{success}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Withdrawal Amount */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Withdrawal Amount (USD)
                    </label>
                    <button
                      type="button"
                      disabled={!methodCfg.enabled || submitting || maxAllowedForUser <= 0}
                      onClick={() =>
                        setAmount(maxAllowedForUser > 0 ? maxAllowedForUser.toFixed(2) : '')
                      }
                      className="text-xs font-semibold text-emerald-600 dark:text-[#00D68F] hover:underline disabled:opacity-50"
                    >
                      Use Max ({formatCurrency(maxAllowedForUser, hideBalances)})
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min={minWdr}
                    max={maxWdr}
                    required
                    disabled={!methodCfg.enabled || submitting}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`Min ${formatCurrency(minWdr)} · Max ${formatCurrency(maxWdr)}`}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
                  />
                </div>

                {/* Receiving Wallet Address */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Receiving {meta.method} Wallet Address
                    </label>
                    <button
                      type="button"
                      onClick={() => navigateToSettings('wallets')}
                      className="text-xs font-semibold text-emerald-600 dark:text-[#00D68F] hover:underline"
                    >
                      Manage Saved Wallets
                    </button>
                  </div>

                  {matchingSavedWallets.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {matchingSavedWallets.map((sw) => (
                        <button
                          key={sw.id}
                          type="button"
                          onClick={() => {
                            setWalletAddress(sw.walletAddress);
                            setConfirmAddress(sw.walletAddress);
                          }}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                            cleanAddr === sw.walletAddress
                              ? 'border-[#00D68F] bg-[#00D68F]/10 text-emerald-700 dark:text-[#00D68F]'
                              : 'border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-600 dark:text-slate-300 hover:border-[#00D68F]/40'
                          }`}
                        >
                          {sw.label ? `${sw.label} · ` : ''}
                          <span className="font-mono">
                            {sw.walletAddress.slice(0, 8)}...{sw.walletAddress.slice(-6)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    required
                    disabled={!methodCfg.enabled || submitting}
                    value={walletAddress}
                    onChange={(e) => setWalletAddress(e.target.value)}
                    placeholder={`${meta.addressPlaceholder} (${meta.networkTitle})`}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] font-mono text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">{meta.addressHint}</p>

                  {isPlatformAddr && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      This is a platform deposit address. Enter your personal external wallet address instead.
                    </p>
                  )}
                  {!isPlatformAddr && cleanAddr.length > 0 && !isAddrValid && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      Address format does not match {meta.method} ({meta.networkTitle}).
                    </p>
                  )}
                </div>

                {/* Confirm Receiving Address */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Confirm Receiving Wallet Address
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!methodCfg.enabled || submitting}
                    value={confirmAddress}
                    onChange={(e) => setConfirmAddress(e.target.value)}
                    placeholder="Re-enter your receiving wallet address"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] font-mono text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
                  />
                  {cleanConfirm.length > 0 && !addressesMatch && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">
                      Confirmation address does not match the receiving wallet address above.
                    </p>
                  )}
                  {cleanConfirm.length > 0 && addressesMatch && isAddrValid && !isPlatformAddr && (
                    <p className="text-xs font-medium text-emerald-600 dark:text-[#00D68F] mt-1">
                      Receiving address confirmed and valid for {meta.networkTitle}.
                    </p>
                  )}
                </div>

                {/* Fee & Total Summary Card */}
                <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/80 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Withdrawal Amount</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(totalDeduction, hideBalances)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Network Fee ({meta.networkTitle})</span>
                    <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                      {formatCurrency(networkFee)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Service Fee</span>
                    <span className="font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                      {formatCurrency(serviceFee)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 dark:border-[#26364B] flex items-center justify-between">
                    <span className="font-semibold text-slate-800 dark:text-white">Total Wallet Deduction</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(totalDeduction, hideBalances)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-700 dark:text-[#00D68F]">
                      Estimated Received Amount
                    </span>
                    <span className="font-mono text-sm font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                      {formatCurrency(Math.max(0, expectedReceived), hideBalances)}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!methodCfg.enabled || submitting || earnBalance < minWdr}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 dark:bg-[#00D68F] hover:opacity-95 disabled:opacity-50 text-white dark:text-[#080D18] text-sm font-bold transition-opacity"
                >
                  {submitting ? 'Validating & Reserving Funds...' : 'Submit Withdrawal Request'}
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Instructions & Coin History */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 space-y-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00D68F]" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Step-by-Step Withdrawal Guide
                </h3>
              </div>
              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                {meta.steps.map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-lg bg-[#00D68F]/15 text-emerald-700 dark:text-[#00D68F] font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Recent {meta.method} Withdrawals
                </h3>
                <button
                  type="button"
                  onClick={() => openHistory(meta.method)}
                  className="text-xs font-semibold text-emerald-600 dark:text-[#00D68F] hover:underline"
                >
                  View All
                </button>
              </div>

              {coinWithdrawals.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <Clock className="w-7 h-7 text-slate-400 dark:text-[#94A3B8] mx-auto" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    No {meta.method} withdrawals submitted yet
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {coinWithdrawals.map((wdr) => {
                    const completed = isWithdrawalCompletedStatus(wdr.status);
                    const failedOrRejected = isWithdrawalFailedOrRejectedStatus(wdr.status);
                    const label = getWithdrawalStatusLabel(wdr.status);
                    return (
                      <div
                        key={wdr.id}
                        className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-800 dark:text-white">
                            {wdr.withdrawalCode || wdr.id.slice(0, 10).toUpperCase()}
                          </span>
                          <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(wdr.totalDeduction ?? wdr.amount, hideBalances)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-500 dark:text-[#94A3B8]">
                            {formatDateTime(wdr.createdAt)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              completed
                                ? 'text-emerald-600 dark:text-[#00D68F]'
                                : failedOrRejected
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-[#FBBF24]'
                            }`}
                          >
                            {completed && <CheckCircle2 className="w-3 h-3" />}
                            {failedOrRejected && <XCircle className="w-3 h-3" />}
                            {!completed && !failedOrRejected && <Clock className="w-3 h-3" />}
                            <span>{label}</span>
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                          To: {wdr.walletAddress}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW: PREMIUM WITHDRAWAL HOMEPAGE (EXACTLY 4 CARDS IN 2×2 GRID)
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Withdraw
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              Select a payout network to withdraw earnings from your NVIDIA Earn Wallet.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openHistory('ALL')}
          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-semibold text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
          aria-label="Withdrawal History"
        >
          <History className="w-4 h-4 text-[#00D68F]" />
          <span className="hidden sm:inline">Withdrawal History</span>
        </button>
      </div>

      {/* Real Database Balance Summary */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              <WalletIcon className="w-3.5 h-3.5 text-[#00D68F]" />
              <span>Available Balance</span>
            </div>
            <p className="font-mono text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(earnBalance, hideBalances)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-right">
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] px-4 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Pending Withdrawals {pendingCount > 0 ? `(${pendingCount})` : ''}
              </p>
              <p className="font-mono text-sm font-bold text-amber-600 dark:text-[#FBBF24] tabular-nums mt-0.5">
                {formatCurrency(pendingTotal, hideBalances)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] px-4 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Withdrawn</p>
              <p className="font-mono text-sm font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {formatCurrency(totalWithdrawn, hideBalances)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {comingSoonNotice && (
        <div className="rounded-2xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 p-4 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-600 dark:text-[#FBBF24] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
              {comingSoonNotice}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComingSoonNotice(null)}
            className="text-xs font-semibold text-amber-700 dark:text-[#FBBF24] shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* EXACTLY FOUR WITHDRAWAL CARDS (2x2 GRID) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* CARD 1: USDT BEP20 */}
        <button
          type="button"
          onClick={() => openCoinPage('usdt')}
          className="group text-left rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] hover:border-[#00D68F]/70 p-5 sm:p-6 transition-all space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <UsdtBep20Logo className="w-12 h-12 shrink-0" />
            <span
              className={`font-mono text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-lg border ${
                settings.usdtBep20.enabled
                  ? 'border-[#00D68F]/35 bg-[#00D68F]/10 text-emerald-700 dark:text-[#00D68F]'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {settings.usdtBep20.enabled ? 'AVAILABLE' : 'DISABLED'}
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-[#00D68F] transition-colors">
              USDT BEP20
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              BNB Smart Chain
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#26364B] text-xs">
            <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
              Min {formatCurrency(settings.usdtBep20.minWithdrawal)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-[#00D68F]">
              <span>Withdraw USDT</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* CARD 2: BITCOIN */}
        <button
          type="button"
          onClick={() => openCoinPage('btc')}
          className="group text-left rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] hover:border-[#F7931A]/70 p-5 sm:p-6 transition-all space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <BitcoinLogo className="w-12 h-12 shrink-0" />
            <span
              className={`font-mono text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-lg border ${
                settings.bitcoin.enabled
                  ? 'border-[#F7931A]/40 bg-[#F7931A]/10 text-[#F7931A]'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {settings.bitcoin.enabled ? 'AVAILABLE' : 'DISABLED'}
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-[#F7931A] transition-colors">
              Bitcoin
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              BTC Network
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#26364B] text-xs">
            <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
              Min {formatCurrency(settings.bitcoin.minWithdrawal)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#F7931A]">
              <span>Withdraw BTC</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* CARD 3: LITECOIN */}
        <button
          type="button"
          onClick={() => openCoinPage('ltc')}
          className="group text-left rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] hover:border-[#A6B4C8]/70 p-5 sm:p-6 transition-all space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <LitecoinLogo className="w-12 h-12 shrink-0" />
            <span
              className={`font-mono text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-lg border ${
                settings.litecoin.enabled
                  ? 'border-[#A6B4C8]/40 bg-[#A6B4C8]/15 text-slate-700 dark:text-[#A6B4C8]'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
              }`}
            >
              {settings.litecoin.enabled ? 'AVAILABLE' : 'DISABLED'}
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-slate-700 dark:group-hover:text-[#A6B4C8] transition-colors">
              Litecoin
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              LTC Network
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#26364B] text-xs">
            <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
              Min {formatCurrency(settings.litecoin.minWithdrawal)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-[#A6B4C8]">
              <span>Withdraw LTC</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* CARD 4: E-WALLET (DISABLED / COMING SOON) */}
        <button
          type="button"
          onClick={() =>
            setComingSoonNotice(
              'e-Wallet is Coming Soon. Digital wallet withdrawals remain disabled until genuine external digital wallet integration is configured and verified.'
            )
          }
          className="text-left rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50/80 dark:bg-[#111D30]/60 opacity-80 p-5 sm:p-6 transition-opacity hover:opacity-95 space-y-5 cursor-not-allowed"
        >
          <div className="flex items-start justify-between gap-3">
            <EWalletLogo className="w-12 h-12 shrink-0 grayscale-[20%]" />
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-lg border border-[#FBBF24]/40 bg-[#FBBF24]/10 text-amber-700 dark:text-[#FBBF24]">
              <Lock className="w-3 h-3" />
              <span>COMING SOON</span>
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-bold text-slate-700 dark:text-white/80">
                e-Wallet
              </h2>
              <Lock className="w-4 h-4 text-[#FBBF24]" />
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              Digital Wallet
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-200/70 dark:border-[#26364B] text-xs">
            <span className="text-slate-500 dark:text-[#94A3B8]">
              Integration Pending
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-[#FBBF24]">
              <Lock className="w-3.5 h-3.5" />
              <span>Coming Soon</span>
            </span>
          </div>
        </button>
      </div>

      {/* Recent Withdrawal Activity Preview */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Recent Withdrawal Requests
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Live payout status from your NVIDIA database ledger.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openHistory('ALL')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-xs font-semibold text-emerald-600 dark:text-[#00D68F]"
          >
            <History className="w-3.5 h-3.5" />
            <span>Open History</span>
          </button>
        </div>

        {withdrawals.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <Clock className="w-7 h-7 text-slate-400 dark:text-[#94A3B8] mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No withdrawal requests yet
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Choose USDT BEP20, Bitcoin, or Litecoin above to request a payout from your Earn Wallet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#26364B]">
            {withdrawals.slice(0, 5).map((wdr) => {
              const completed = isWithdrawalCompletedStatus(wdr.status);
              const failedOrRejected = isWithdrawalFailedOrRejectedStatus(wdr.status);
              const label = getWithdrawalStatusLabel(wdr.status);
              return (
                <div key={wdr.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CryptoMethodLogo method={wdr.method} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {wdr.method}{' '}
                        <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                          · {wdr.withdrawalCode || wdr.id.slice(0, 10).toUpperCase()}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                        {formatDateTime(wdr.createdAt)} · {wdr.network || getWithdrawalNetwork(wdr.method)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(wdr.totalDeduction ?? wdr.amount, hideBalances)}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        completed
                          ? 'text-emerald-600 dark:text-[#00D68F]'
                          : failedOrRejected
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-[#FBBF24]'
                      }`}
                    >
                      {label}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
