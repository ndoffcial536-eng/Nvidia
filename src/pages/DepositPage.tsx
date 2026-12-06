import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getDepositMethodNetwork,
  getDepositStatusLabel,
  getEffectiveDepositSettings,
  isDepositCompletedStatus,
  isDepositFailedStatus,
  normalizeDepositTxHash,
  submitDepositRequest,
} from '../services/nvidiaDb';
import type { CryptoMethod } from '../types';
import { compressImageToDataUrl, formatCurrency, formatDateTime } from '../utils/format';
import {
  BitcoinLogo,
  CryptoMethodLogo,
  CryptoQrCode,
  EWalletLogo,
  LitecoinLogo,
  UsdtBep20Logo,
} from '../components/CryptoBrandIcons';
import { DepositHistoryPage } from './DepositHistoryPage';

type DepositView = 'hub' | 'usdt' | 'btc' | 'ltc' | 'history';

interface CoinMeta {
  view: 'usdt' | 'btc' | 'ltc';
  method: CryptoMethod;
  title: string;
  symbol: string;
  networkTitle: string;
  txHint: string;
  warningText: string;
  steps: string[];
}

const COIN_META: Record<'usdt' | 'btc' | 'ltc', CoinMeta> = {
  usdt: {
    view: 'usdt',
    method: 'USDT BEP20',
    title: 'USDT BEP20 Deposit',
    symbol: 'USDT',
    networkTitle: 'BNB Smart Chain (BEP20)',
    txHint: '0x followed by 64 hexadecimal characters (e.g. 0x9a4f...)',
    warningText:
      'Only send USDT via BNB Smart Chain (BEP20) to this address. Sending any other asset or network may result in permanent loss.',
    steps: [
      'Copy the NVIDIA USDT BEP20 receiving address or scan the QR code above.',
      'Send USDT from your wallet strictly over the BNB Smart Chain (BEP20) network.',
      'Wait for the transaction hash (TXID) and save a screenshot of your completed transfer.',
      'Enter the USD amount, paste the TXID, upload the screenshot, and submit for Admin verification.',
    ],
  },
  btc: {
    view: 'btc',
    method: 'Bitcoin BTC',
    title: 'Bitcoin Deposit',
    symbol: 'BTC',
    networkTitle: 'Bitcoin Mainnet (BTC Network)',
    txHint: '64 hexadecimal characters (without 0x prefix)',
    warningText:
      'Only send Bitcoin (BTC) via the Bitcoin Mainnet network to this address. Sending any other asset or network may result in permanent loss.',
    steps: [
      'Copy the NVIDIA Bitcoin (BTC) deposit address or scan the QR code above.',
      'Transfer BTC strictly on the Bitcoin Mainnet network (do not use wrapped BTC or BEP20).',
      'Copy your 64-character Bitcoin TXID and capture a confirmation screenshot.',
      'Submit the deposit form below. Your Deposit Wallet updates once verified.',
    ],
  },
  ltc: {
    view: 'ltc',
    method: 'Litecoin LTC',
    title: 'Litecoin Deposit',
    symbol: 'LTC',
    networkTitle: 'Litecoin Mainnet (LTC Network)',
    txHint: '64 hexadecimal characters (without 0x prefix)',
    warningText:
      'Only send Litecoin (LTC) via the Litecoin Mainnet network to this address. Sending any other asset or network may result in permanent loss.',
    steps: [
      'Copy the NVIDIA Litecoin (LTC) deposit address or scan the QR code above.',
      'Transfer LTC strictly over the Litecoin Mainnet network.',
      'Copy your 64-character Litecoin TXID and capture a payment screenshot.',
      'Submit the amount, TXID, and screenshot below for Admin verification.',
    ],
  },
};

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

export const DepositPage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    appConfig,
    wallet,
    deposits,
    marketTickers,
    navigate,
    hideBalances,
  } = useApp();

  const [view, setView] = useState<DepositView>('hub');
  const [historyCryptoFilter, setHistoryCryptoFilter] = useState<'ALL' | CryptoMethod>('ALL');
  const [comingSoonNotice, setComingSoonNotice] = useState<string | null>(null);

  // Form state for coin deposit view
  const [amount, setAmount] = useState('');
  const [paymentTxId, setPaymentTxId] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [rawUploadDataUrl, setRawUploadDataUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const settings = useMemo(() => getEffectiveDepositSettings(appConfig), [appConfig]);

  const resetCoinForm = () => {
    setAmount('');
    setPaymentTxId('');
    setScreenshotData('');
    setRawUploadDataUrl('');
    setScreenshotName('');
    setError(null);
    setSuccess(null);
    setCopied(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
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
      <DepositHistoryPage
        onBack={() => setView('hub')}
        initialFilterCrypto={historyCryptoFilter}
      />
    );
  }

  // =========================================================================
  // VIEW: INDIVIDUAL CRYPTO DEPOSIT PAGE
  // =========================================================================
  if (view === 'usdt' || view === 'btc' || view === 'ltc') {
    const meta = COIN_META[view];
    const methodCfg =
      view === 'usdt'
        ? settings.usdtBep20
        : view === 'btc'
        ? settings.bitcoin
        : settings.litecoin;
    const depositAddress = methodCfg.address;
    const minDeposit = methodCfg.minDeposit;
    const requiredConfirmations = methodCfg.requiredConfirmations;
    const maxMb = settings.maxScreenshotSizeMb;

    const spotTicker =
      view === 'usdt'
        ? null
        : marketTickers.find((t) => t.symbol === (view === 'btc' ? 'BTC' : 'LTC')) || null;

    const parsedUsd = Number.parseFloat(amount);
    const estCrypto =
      spotTicker && spotTicker.price > 0 && Number.isFinite(parsedUsd) && parsedUsd > 0
        ? parsedUsd / spotTicker.price
        : null;

    const coinDeposits = deposits.filter((d) => d.method === meta.method).slice(0, 6);

    const handleCopyAddress = async () => {
      await navigator.clipboard.writeText(depositAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setError(null);
      setSuccess(null);

      if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        setError('Unsupported image format. Please select a JPG, PNG, or WEBP screenshot.');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      const maxBytes = maxMb * 1024 * 1024;
      if (file.size > maxBytes) {
        setError(`Screenshot exceeds the ${maxMb} MB maximum file size limit.`);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      try {
        const [rawUrl, compressed] = await Promise.all([
          readFileAsDataUrl(file),
          compressImageToDataUrl(file, 550_000),
        ]);
        setRawUploadDataUrl(rawUrl);
        setScreenshotData(compressed);
        setScreenshotName(file.name);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to process screenshot image.');
      }
    };

    const handleRemoveScreenshot = () => {
      setScreenshotData('');
      setRawUploadDataUrl('');
      setScreenshotName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!firebaseUser) return;
      setError(null);
      setSuccess(null);

      if (!methodCfg.enabled) {
        setError(`${meta.method} deposits are currently disabled by platform administration.`);
        return;
      }

      if (!Number.isFinite(parsedUsd) || parsedUsd < minDeposit) {
        setError(`Minimum ${meta.method} deposit amount is ${formatCurrency(minDeposit)}.`);
        return;
      }

      try {
        normalizeDepositTxHash(meta.method, paymentTxId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid transaction hash.');
        return;
      }

      if (!screenshotData) {
        setError('Please upload a payment confirmation screenshot before submitting.');
        return;
      }

      setSubmitting(true);
      try {
        await submitDepositRequest({
          uid: firebaseUser.uid,
          userId8: userProfile?.userId8 ?? null,
          username: userProfile?.fullName ?? null,
          amount: parsedUsd,
          method: meta.method,
          depositAddress,
          paymentTxId,
          screenshotData,
          rawUploadDataUrl,
          maxScreenshotSizeMb: maxMb,
        });
        setAmount('');
        setPaymentTxId('');
        setScreenshotData('');
        setRawUploadDataUrl('');
        setScreenshotName('');
        if (fileInputRef.current) fileInputRef.current.value = '';
        setSuccess(
          'Your deposit request has been submitted successfully. Please wait for Admin verification.'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to submit deposit request.');
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <div className="space-y-5">
        {/* Coin Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('hub')}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
              aria-label="Back to Deposit Methods"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <CryptoMethodLogo method={meta.method} className="w-10 h-10 shrink-0" />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {meta.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
                Network: <span className="font-semibold text-slate-800 dark:text-white">{meta.networkTitle}</span>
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
              {meta.method} deposits are currently disabled in platform configuration. Submissions are paused.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: QR, Address, Form */}
          <div className="lg:col-span-7 space-y-5">
            {/* Receiving Address + QR Card */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <CryptoQrCode value={depositAddress} label={meta.symbol} size={160} />

                <div className="flex-1 w-full space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                      Official Receiving Address
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-[#00D68F]">
                      Min {formatCurrency(minDeposit)}
                    </span>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] p-3.5">
                    <code className="font-mono text-xs sm:text-sm text-slate-900 dark:text-white break-all leading-relaxed">
                      {depositAddress}
                    </code>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] text-white dark:text-[#080D18] text-xs sm:text-sm font-bold hover:opacity-95 transition-opacity"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Address Copied to Clipboard' : 'Copy Deposit Address'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-[#19283D]/70 border border-slate-200/70 dark:border-[#26364B] px-3 py-2">
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Min Deposit</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(minDeposit)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-[#19283D]/70 border border-slate-200/70 dark:border-[#26364B] px-3 py-2">
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Confirmations</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {requiredConfirmations} Blocks
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Deposit Submission Form */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Submit Payment Proof
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  All deposits are audited against live blockchain records before crediting your wallet.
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
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Deposit Amount (USD Equivalent)
                    </label>
                    {spotTicker && (
                      <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        1 {meta.symbol} ≈ {formatCurrency(spotTicker.price)}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min={minDeposit}
                    required
                    disabled={!methodCfg.enabled || submitting}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`Minimum $${minDeposit.toFixed(2)}`}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
                  />
                  {estCrypto !== null && (
                    <p className="font-mono text-[11px] text-emerald-600 dark:text-[#00D68F] mt-1">
                      Estimated transfer: ≈ {estCrypto.toFixed(6)} {meta.symbol}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Transaction Hash (TXID)
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!methodCfg.enabled || submitting}
                    value={paymentTxId}
                    onChange={(e) => setPaymentTxId(e.target.value)}
                    placeholder={meta.txHint}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] font-mono text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Payment Confirmation Screenshot
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      JPG, PNG, WEBP · Max {maxMb} MB
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    onChange={handleFileSelect}
                    disabled={!methodCfg.enabled || submitting}
                    className="hidden"
                    id={`deposit-screenshot-${view}`}
                  />

                  {!screenshotData ? (
                    <label
                      htmlFor={`deposit-screenshot-${view}`}
                      className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] hover:border-[#00D68F]/70 cursor-pointer transition-colors"
                    >
                      <Upload className="w-6 h-6 text-[#00D68F]" />
                      <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-white">
                        Choose Screenshot from Gallery or Files
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Supported: JPG, PNG, WEBP up to {maxMb} MB
                      </span>
                    </label>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] p-3.5 space-y-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={screenshotData}
                          alt="Payment confirmation preview"
                          className="w-20 h-20 rounded-xl object-cover border border-slate-200 dark:border-[#26364B] shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-[#00D68F]">
                            <ImageIcon className="w-4 h-4 shrink-0" />
                            <span>Screenshot Attached</span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-[#94A3B8] truncate">
                            {screenshotName || 'payment-proof.jpg'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-semibold text-slate-700 dark:text-white hover:border-[#00D68F]/50"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#00D68F]" />
                          <span>Replace</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveScreenshot}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!methodCfg.enabled || submitting}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 dark:bg-[#00D68F] hover:opacity-95 disabled:opacity-50 text-white dark:text-[#080D18] text-sm font-bold transition-opacity"
                >
                  {submitting ? 'Uploading Proof & Submitting...' : 'Submit Deposit Request'}
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Instructions & Coin Deposit History */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 space-y-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00D68F]" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Step-by-Step Deposit Instructions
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
                  Recent {meta.method} Deposits
                </h3>
                <button
                  type="button"
                  onClick={() => openHistory(meta.method)}
                  className="text-xs font-semibold text-emerald-600 dark:text-[#00D68F] hover:underline"
                >
                  View All
                </button>
              </div>

              {coinDeposits.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <Clock className="w-7 h-7 text-slate-400 dark:text-[#94A3B8] mx-auto" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    No {meta.method} deposits submitted yet
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {coinDeposits.map((dep) => {
                    const completed = isDepositCompletedStatus(dep.status);
                    const failed = isDepositFailedStatus(dep.status);
                    const label = getDepositStatusLabel(dep.status);
                    return (
                      <div
                        key={dep.id}
                        className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-800 dark:text-white">
                            {dep.depositCode || dep.id.slice(0, 10).toUpperCase()}
                          </span>
                          <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(completed && dep.verifiedAmount != null ? dep.verifiedAmount : dep.amount, hideBalances)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-500 dark:text-[#94A3B8]">
                            {formatDateTime(dep.createdAt)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              completed
                                ? 'text-emerald-600 dark:text-[#00D68F]'
                                : failed
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-[#FBBF24]'
                            }`}
                          >
                            {completed && <CheckCircle2 className="w-3 h-3" />}
                            {failed && <XCircle className="w-3 h-3" />}
                            {!completed && !failed && <Clock className="w-3 h-3" />}
                            <span>{label}</span>
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                          TXID: {dep.paymentTxId}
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
  // VIEW: PREMIUM DEPOSIT HOMEPAGE (EXACTLY 4 CARDS IN 2×2 GRID)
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
              Deposit
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              Select a supported deposit network to fund your NVIDIA Deposit Wallet.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openHistory('ALL')}
          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-semibold text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
          aria-label="Deposit History"
        >
          <History className="w-4 h-4 text-[#00D68F]" />
          <span className="hidden sm:inline">Deposit History</span>
        </button>
      </div>

      {/* Real Wallet Balance Summary */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Available Deposit Wallet Balance
            </p>
            <p className="font-mono text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(wallet?.depositBalance ?? 0, hideBalances)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-right">
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] px-4 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Deposited</p>
              <p className="font-mono text-sm font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalDeposited ?? 0, hideBalances)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] px-4 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Requests</p>
              <p className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {deposits.length}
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

      {/* EXACTLY FOUR DEPOSIT CARDS (2x2 GRID) */}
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
              Min {formatCurrency(settings.usdtBep20.minDeposit)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-[#00D68F]">
              <span>Deposit USDT</span>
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
              Min {formatCurrency(settings.bitcoin.minDeposit)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#F7931A]">
              <span>Deposit BTC</span>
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
              Min {formatCurrency(settings.litecoin.minDeposit)}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-[#A6B4C8]">
              <span>Deposit LTC</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* CARD 4: E-WALLET (DISABLED / COMING SOON) */}
        <button
          type="button"
          onClick={() =>
            setComingSoonNotice(
              'e-Wallet is Coming Soon. Digital wallet deposits and withdrawals remain disabled until genuine wallet integration is configured and verified.'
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

      {/* Recent Deposit Activity Preview */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Recent Deposit Requests
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Real-time status from your NVIDIA database ledger.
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

        {deposits.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <Clock className="w-7 h-7 text-slate-400 dark:text-[#94A3B8] mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No deposit requests yet
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Choose USDT BEP20, Bitcoin, or Litecoin above to make your first deposit.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#26364B]">
            {deposits.slice(0, 5).map((dep) => {
              const completed = isDepositCompletedStatus(dep.status);
              const failed = isDepositFailedStatus(dep.status);
              const label = getDepositStatusLabel(dep.status);
              return (
                <div key={dep.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CryptoMethodLogo method={dep.method} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {dep.method}{' '}
                        <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                          · {dep.depositCode || dep.id.slice(0, 10).toUpperCase()}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                        {formatDateTime(dep.createdAt)} · {dep.network || getDepositMethodNetwork(dep.method)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(completed && dep.verifiedAmount != null ? dep.verifiedAmount : dep.amount, hideBalances)}
                    </p>
                    <p
                      className={`text-[11px] font-semibold ${
                        completed
                          ? 'text-emerald-600 dark:text-[#00D68F]'
                          : failed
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
