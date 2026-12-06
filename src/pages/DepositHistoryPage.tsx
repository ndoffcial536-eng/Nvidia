import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileSearch,
  Image as ImageIcon,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getDepositMethodNetwork,
  getDepositStatusLabel,
  isDepositCompletedStatus,
  isDepositFailedStatus,
  isDepositPendingStatus,
} from '../services/nvidiaDb';
import type { CryptoMethod, DepositRequest } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { CryptoMethodLogo, DepositScreenshotPreview } from '../components/CryptoBrandIcons';

interface DepositHistoryPageProps {
  onBack: () => void;
  initialFilterCrypto?: 'ALL' | CryptoMethod;
}

export const DepositHistoryPage: React.FC<DepositHistoryPageProps> = ({
  onBack,
  initialFilterCrypto = 'ALL',
}) => {
  const { deposits, hideBalances } = useApp();
  const [search, setSearch] = useState('');
  const [cryptoFilter, setCryptoFilter] = useState<'ALL' | CryptoMethod>(initialFilterCrypto);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [detailDeposit, setDetailDeposit] = useState<DepositRequest | null>(null);
  const [screenshotDeposit, setScreenshotDeposit] = useState<DepositRequest | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deposits.filter((dep) => {
      if (cryptoFilter !== 'ALL' && dep.method !== cryptoFilter) return false;
      if (statusFilter === 'PENDING' && !isDepositPendingStatus(dep.status)) return false;
      if (statusFilter === 'COMPLETED' && !isDepositCompletedStatus(dep.status)) return false;
      if (statusFilter === 'FAILED' && !isDepositFailedStatus(dep.status)) return false;
      if (q) {
        const depCode = (dep.depositCode || dep.id).toLowerCase();
        const tx = dep.paymentTxId.toLowerCase();
        if (!depCode.includes(q) && !tx.includes(q) && !dep.id.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [deposits, cryptoFilter, statusFilter, search]);

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-700 dark:text-white hover:border-[#00D68F]/50 transition-colors"
            aria-label="Back to Deposit"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Deposit History
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              Track verification progress, blockchain confirmations, and credited deposit totals.
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-mono text-slate-600 dark:text-[#94A3B8]">
          {filtered.length} of {deposits.length} records
        </div>
      </div>

      {/* Filters */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-6">
            <Search className="w-4 h-4 text-slate-400 dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Deposit ID or TXID..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={cryptoFilter}
              onChange={(e) => setCryptoFilter(e.target.value as 'ALL' | CryptoMethod)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
            >
              <option value="ALL">All Cryptocurrencies</option>
              <option value="USDT BEP20">USDT BEP20</option>
              <option value="Bitcoin BTC">Bitcoin (BTC)</option>
              <option value="Litecoin LTC">Litecoin (LTC)</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED')}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending / Confirming</option>
              <option value="COMPLETED">Completed</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>
        </div>

        {/* List */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2.5">
            <FileSearch className="w-9 h-9 text-slate-400 dark:text-[#94A3B8] mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              No deposit records found
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-sm mx-auto">
              Submitted crypto deposits will appear here with real-time verification status and TXID details.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((dep) => {
              const completed = isDepositCompletedStatus(dep.status);
              const failed = isDepositFailedStatus(dep.status);
              const label = getDepositStatusLabel(dep.status);
              const network = dep.network || getDepositMethodNetwork(dep.method);
              const hasShot = Boolean(dep.screenshotRef || dep.screenshotData);
              const confCount = dep.confirmations ?? 0;
              const reqConf = dep.requiredConfirmations ?? (dep.method === 'USDT BEP20' ? 12 : dep.method === 'Bitcoin BTC' ? 2 : 6);
              const displayUsd = completed && dep.verifiedAmount != null ? dep.verifiedAmount : dep.amount;

              return (
                <div
                  key={dep.id}
                  className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CryptoMethodLogo method={dep.method} className="w-10 h-10 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {dep.depositCode || dep.id.slice(0, 12).toUpperCase()}
                          </span>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {dep.method}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            · {network}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                          Submitted {formatDateTime(dep.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(displayUsd, hideBalances)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-0.5 ${
                          completed
                            ? 'text-emerald-600 dark:text-[#00D68F]'
                            : failed
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-[#FBBF24]'
                        }`}
                      >
                        {completed && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {failed && <XCircle className="w-3.5 h-3.5" />}
                        {!completed && !failed && <Clock className="w-3.5 h-3.5" />}
                        <span>{label}</span>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-[#26364B] text-xs">
                    <div className="sm:col-span-2 flex items-center gap-2 min-w-0">
                      <span className="text-slate-500 dark:text-[#94A3B8] shrink-0">TXID:</span>
                      <code className="font-mono text-slate-800 dark:text-slate-200 truncate">
                        {dep.paymentTxId}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(dep.id, dep.paymentTxId)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] text-[11px] font-medium text-emerald-600 dark:text-[#00D68F]"
                      >
                        {copiedId === dep.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === dep.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="flex items-center sm:justify-end gap-2 text-slate-600 dark:text-[#94A3B8] font-mono tabular-nums">
                      <span>
                        Confirmations: {confCount}/{reqConf}
                      </span>
                    </div>
                  </div>

                  {failed && dep.rejectionReason && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      Reason: {dep.rejectionReason}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                      <ImageIcon className="w-3.5 h-3.5 text-[#00D68F]" />
                      <span>{hasShot ? 'Payment Screenshot Attached' : 'No Screenshot'}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {hasShot && (
                        <button
                          type="button"
                          onClick={() => setScreenshotDeposit(dep)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-medium text-slate-700 dark:text-white hover:border-[#00D68F]/50"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#00D68F]" />
                          <span>Screenshot</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailDeposit(dep)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] text-white dark:text-[#080D18] text-xs font-semibold hover:opacity-90"
                      >
                        <span>View Details</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Deposit Details Modal */}
      {detailDeposit && (
        <div
          onClick={() => setDetailDeposit(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CryptoMethodLogo method={detailDeposit.method} className="w-9 h-9" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {detailDeposit.depositCode || detailDeposit.id}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {detailDeposit.method} · {detailDeposit.network || getDepositMethodNetwork(detailDeposit.method)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailDeposit(null)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-500 dark:text-[#94A3B8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isDepositCompletedStatus(detailDeposit.status) && (
              <div className="rounded-xl border border-[#00D68F]/30 bg-[#00D68F]/10 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-700 dark:text-[#00D68F]">
                  COMPLETED — CREDITED TO DEPOSIT WALLET
                </p>
                <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailDeposit.verifiedAmount ?? detailDeposit.amount, hideBalances)}
                </p>
                {detailDeposit.verifiedCryptoAmount != null && detailDeposit.verifiedCryptoSymbol && (
                  <p className="font-mono text-xs text-slate-600 dark:text-[#94A3B8]">
                    Verified On-Chain: {detailDeposit.verifiedCryptoAmount} {detailDeposit.verifiedCryptoSymbol}
                  </p>
                )}
                <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                  Completed Date: {formatDateTime(detailDeposit.completedAt || detailDeposit.approvedAt || detailDeposit.updatedAt)}
                </p>
              </div>
            )}

            {isDepositFailedStatus(detailDeposit.status) && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {getDepositStatusLabel(detailDeposit.status)}
                </p>
                <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                  Rejection Reason: {detailDeposit.rejectionReason || 'Declined during verification.'}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                  Rejection Date: {formatDateTime(detailDeposit.rejectedAt || detailDeposit.updatedAt)}
                </p>
              </div>
            )}

            {isDepositPendingStatus(detailDeposit.status) && (
              <div className="rounded-xl border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-4 space-y-1">
                <p className="text-xs font-semibold text-amber-700 dark:text-[#FBBF24]">
                  {getDepositStatusLabel(detailDeposit.status)}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  Admin verification in progress. Your wallet will be credited after blockchain verification and admin approval.
                </p>
              </div>
            )}

            <div className="space-y-2.5 text-xs border-t border-slate-200 dark:border-[#26364B] pt-3">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Submitted Amount</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailDeposit.amount, hideBalances)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Submission Date</span>
                <span className="text-slate-900 dark:text-white">{formatDateTime(detailDeposit.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Confirmations</span>
                <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {detailDeposit.confirmations ?? 0} / {detailDeposit.requiredConfirmations ?? 12}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-slate-500 dark:text-[#94A3B8] block">Receiving Address</span>
                <code className="block p-2 rounded-lg bg-slate-50 dark:bg-[#19283D] font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                  {detailDeposit.depositAddress}
                </code>
              </div>
              <div className="space-y-1">
                <span className="text-slate-500 dark:text-[#94A3B8] block">Transaction Hash (TXID)</span>
                <code className="block p-2 rounded-lg bg-slate-50 dark:bg-[#19283D] font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                  {detailDeposit.paymentTxId}
                </code>
              </div>
            </div>

            {(detailDeposit.screenshotRef || detailDeposit.screenshotData) && (
              <button
                type="button"
                onClick={() => {
                  const target = detailDeposit;
                  setDetailDeposit(null);
                  setScreenshotDeposit(target);
                }}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-xs font-semibold text-slate-800 dark:text-white hover:border-[#00D68F]/50"
              >
                <Eye className="w-4 h-4 text-[#00D68F]" />
                <span>View Uploaded Payment Screenshot</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Screenshot Preview Modal */}
      {screenshotDeposit && (
        <div
          onClick={() => setScreenshotDeposit(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Payment Screenshot · {screenshotDeposit.depositCode || screenshotDeposit.id}
              </span>
              <button
                type="button"
                onClick={() => setScreenshotDeposit(null)}
                className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-[#26364B] text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Close
              </button>
            </div>
            <DepositScreenshotPreview deposit={screenshotDeposit} />
          </div>
        </div>
      )}
    </div>
  );
};
