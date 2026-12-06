import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileSearch,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  getWithdrawalNetwork,
  getWithdrawalStatusLabel,
  isWithdrawalCompletedStatus,
  isWithdrawalFailedOrRejectedStatus,
} from '../services/nvidiaDb';
import type { CryptoMethod, WithdrawalRequest } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { CryptoMethodLogo } from '../components/CryptoBrandIcons';

export type WithdrawalHistoryStatusFilter =
  | 'ALL'
  | 'PENDING REVIEW'
  | 'APPROVED'
  | 'PROCESSING'
  | 'BROADCASTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'REJECTED';

interface WithdrawalHistoryPageProps {
  onBack: () => void;
  initialFilterCrypto?: 'ALL' | CryptoMethod;
}

export const WithdrawalHistoryPage: React.FC<WithdrawalHistoryPageProps> = ({
  onBack,
  initialFilterCrypto = 'ALL',
}) => {
  const { withdrawals, hideBalances } = useApp();
  const [search, setSearch] = useState('');
  const [cryptoFilter, setCryptoFilter] = useState<'ALL' | CryptoMethod>(initialFilterCrypto);
  const [statusFilter, setStatusFilter] = useState<WithdrawalHistoryStatusFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [detailWdr, setDetailWdr] = useState<WithdrawalRequest | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((wdr) => {
      if (cryptoFilter !== 'ALL' && wdr.method !== cryptoFilter) return false;
      const normalizedStatus = getWithdrawalStatusLabel(wdr.status);
      if (statusFilter !== 'ALL' && normalizedStatus !== statusFilter) return false;

      if (q) {
        const wCode = (wdr.withdrawalCode || wdr.id).toLowerCase();
        const addr = wdr.walletAddress.toLowerCase();
        const tx = (wdr.payoutTxRef || '').toLowerCase();
        if (!wCode.includes(q) && !wdr.id.toLowerCase().includes(q) && !addr.includes(q) && !tx.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [withdrawals, cryptoFilter, statusFilter, search]);

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(key);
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
            aria-label="Back to Withdraw"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Withdrawal History
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8]">
              Track payout review status, blockchain transaction hashes, fees, and refunded requests.
            </p>
          </div>
        </div>

        <div className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-mono text-slate-600 dark:text-[#94A3B8]">
          {filtered.length} of {withdrawals.length} records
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
              placeholder="Search by Withdrawal ID, address, or TX hash..."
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
              onChange={(e) => setStatusFilter(e.target.value as WithdrawalHistoryStatusFilter)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#00D68F]/40"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING REVIEW">PENDING REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="BROADCASTED">BROADCASTED</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="FAILED">FAILED</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </div>
        </div>

        {/* Records */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2.5">
            <FileSearch className="w-9 h-9 text-slate-400 dark:text-[#94A3B8] mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              No withdrawal records found
            </p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] max-w-sm mx-auto">
              Submitted withdrawal requests appear here with real-time review status, fees, and on-chain payout details.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((wdr) => {
              const completed = isWithdrawalCompletedStatus(wdr.status);
              const failedOrRejected = isWithdrawalFailedOrRejectedStatus(wdr.status);
              const label = getWithdrawalStatusLabel(wdr.status);
              const network = wdr.network || getWithdrawalNetwork(wdr.method);
              const networkFee = wdr.networkFee ?? 0;
              const serviceFee = wdr.serviceFee ?? 0;
              const totalDeduction = wdr.totalDeduction ?? wdr.amount;
              const expectedReceived =
                wdr.expectedReceivedAmount ?? Math.max(0, Number((totalDeduction - networkFee - serviceFee).toFixed(2)));
              const finalDate = completed
                ? wdr.completedAt || wdr.updatedAt
                : failedOrRejected
                ? wdr.rejectedAt || wdr.updatedAt
                : wdr.approvedAt || wdr.broadcastedAt;

              return (
                <div
                  key={wdr.id}
                  className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CryptoMethodLogo method={wdr.method} className="w-10 h-10 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {wdr.withdrawalCode || wdr.id.slice(0, 12).toUpperCase()}
                          </span>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {wdr.method}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            · {network}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                          Submitted {formatDateTime(wdr.createdAt)}
                          {finalDate ? ` · Updated ${formatDateTime(finalDate)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(totalDeduction, hideBalances)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-0.5 ${
                          completed
                            ? 'text-emerald-600 dark:text-[#00D68F]'
                            : failedOrRejected
                            ? 'text-rose-600 dark:text-rose-400'
                            : label === 'APPROVED' || label === 'BROADCASTED' || label === 'PROCESSING'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-amber-600 dark:text-[#FBBF24]'
                        }`}
                      >
                        {completed && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {failedOrRejected && <XCircle className="w-3.5 h-3.5" />}
                        {!completed && !failedOrRejected && <Clock className="w-3.5 h-3.5" />}
                        <span>{label}</span>
                      </span>
                    </div>
                  </div>

                  {/* Fee & Wallet Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200/70 dark:border-[#26364B] text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Requested</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(wdr.amount, hideBalances)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Network + Service Fee</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        {formatCurrency(networkFee + serviceFee, hideBalances)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Total Deducted</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(totalDeduction, hideBalances)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-[#94A3B8] block text-[11px]">Est. Received</span>
                      <span className="font-mono font-semibold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                        {formatCurrency(expectedReceived, hideBalances)}
                      </span>
                    </div>
                  </div>

                  {/* Receiving Address & Payout Hash */}
                  <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-[#26364B] text-xs">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-500 dark:text-[#94A3B8] shrink-0">To:</span>
                        <code className="font-mono text-slate-800 dark:text-slate-200 truncate">
                          {wdr.walletAddress}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(`addr_${wdr.id}`, wdr.walletAddress)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] text-[11px] font-medium text-emerald-600 dark:text-[#00D68F]"
                      >
                        {copiedId === `addr_${wdr.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === `addr_${wdr.id}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    {wdr.payoutTxRef && (
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-500 dark:text-[#94A3B8] shrink-0">TX Hash:</span>
                          <code className="font-mono text-emerald-600 dark:text-[#00D68F] truncate">
                            {wdr.payoutTxRef}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`tx_${wdr.id}`, wdr.payoutTxRef || '')}
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] text-[11px] font-medium text-emerald-600 dark:text-[#00D68F]"
                        >
                          {copiedId === `tx_${wdr.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId === `tx_${wdr.id}` ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {failedOrRejected && (wdr.rejectionReason || wdr.refunded) && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                      <RotateCcw className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div>
                        {wdr.refunded && (
                          <span className="font-semibold block">
                            Reserved funds ({formatCurrency(totalDeduction, hideBalances)}) released back to Earn Wallet.
                          </span>
                        )}
                        {wdr.rejectionReason && <span>Reason: {wdr.rejectionReason}</span>}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#00D68F]" />
                      <span>
                        {wdr.blockchainVerified
                          ? `Blockchain Verified (${wdr.confirmations ?? 0}/${wdr.requiredConfirmations ?? 1} confs)`
                          : 'Ledger Reserved · On-Chain Payout Audited'}
                      </span>
                    </span>

                    <button
                      type="button"
                      onClick={() => setDetailWdr(wdr)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] text-white dark:text-[#080D18] text-xs font-semibold hover:opacity-90"
                    >
                      <span>View Details</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Withdrawal Details Modal */}
      {detailWdr && (
        <div
          onClick={() => setDetailWdr(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CryptoMethodLogo method={detailWdr.method} className="w-9 h-9" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {detailWdr.withdrawalCode || detailWdr.id}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {detailWdr.method} · {detailWdr.network || getWithdrawalNetwork(detailWdr.method)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailWdr(null)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-500 dark:text-[#94A3B8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isWithdrawalCompletedStatus(detailWdr.status) && (
              <div className="rounded-xl border border-[#00D68F]/30 bg-[#00D68F]/10 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-700 dark:text-[#00D68F]">
                  COMPLETED — PAYOUT VERIFIED ON-CHAIN
                </p>
                <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(
                    detailWdr.expectedReceivedAmount ??
                      Math.max(
                        0,
                        (detailWdr.totalDeduction ?? detailWdr.amount) -
                          (detailWdr.networkFee ?? 0) -
                          (detailWdr.serviceFee ?? 0)
                      ),
                    hideBalances
                  )}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                  Completed Date: {formatDateTime(detailWdr.completedAt || detailWdr.updatedAt)}
                </p>
              </div>
            )}

            {isWithdrawalFailedOrRejectedStatus(detailWdr.status) && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {getWithdrawalStatusLabel(detailWdr.status)}
                </p>
                {detailWdr.refunded && (
                  <p className="text-xs font-semibold text-emerald-700 dark:text-[#00D68F]">
                    Reserved funds ({formatCurrency(detailWdr.totalDeduction ?? detailWdr.amount, hideBalances)}) returned to your Earn Wallet.
                  </p>
                )}
                <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                  Reason: {detailWdr.rejectionReason || 'Rejected or failed during payout processing.'}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                  Date: {formatDateTime(detailWdr.rejectedAt || detailWdr.updatedAt)}
                </p>
              </div>
            )}

            {!isWithdrawalCompletedStatus(detailWdr.status) &&
              !isWithdrawalFailedOrRejectedStatus(detailWdr.status) && (
                <div className="rounded-xl border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-4 space-y-1">
                  <p className="text-xs font-semibold text-amber-700 dark:text-[#FBBF24]">
                    {getWithdrawalStatusLabel(detailWdr.status)}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    Your withdrawal amount is safely reserved in your account while payout review and blockchain confirmation complete.
                  </p>
                </div>
              )}

            <div className="space-y-2.5 text-xs border-t border-slate-200 dark:border-[#26364B] pt-3">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Requested Amount</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailWdr.amount, hideBalances)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Network Fee</span>
                <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailWdr.networkFee ?? 0, hideBalances)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Service Fee</span>
                <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailWdr.serviceFee ?? 0, hideBalances)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Total Wallet Deduction</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(detailWdr.totalDeduction ?? detailWdr.amount, hideBalances)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Estimated Received Amount</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                  {formatCurrency(
                    detailWdr.expectedReceivedAmount ??
                      Math.max(
                        0,
                        (detailWdr.totalDeduction ?? detailWdr.amount) -
                          (detailWdr.networkFee ?? 0) -
                          (detailWdr.serviceFee ?? 0)
                      ),
                    hideBalances
                  )}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500 dark:text-[#94A3B8]">Submission Date</span>
                <span className="text-slate-900 dark:text-white">{formatDateTime(detailWdr.createdAt)}</span>
              </div>
              {(detailWdr.completedAt || detailWdr.rejectedAt || detailWdr.approvedAt) && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    {isWithdrawalCompletedStatus(detailWdr.status)
                      ? 'Completion Date'
                      : isWithdrawalFailedOrRejectedStatus(detailWdr.status)
                      ? 'Rejection Date'
                      : 'Approved Date'}
                  </span>
                  <span className="text-slate-900 dark:text-white">
                    {formatDateTime(detailWdr.completedAt || detailWdr.rejectedAt || detailWdr.approvedAt)}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-slate-500 dark:text-[#94A3B8] block">Receiving Wallet Address</span>
                <code className="block p-2 rounded-lg bg-slate-50 dark:bg-[#19283D] font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                  {detailWdr.walletAddress}
                </code>
              </div>

              {detailWdr.payoutTxRef && (
                <div className="space-y-1">
                  <span className="text-slate-500 dark:text-[#94A3B8] block">Payout Transaction Hash</span>
                  <code className="block p-2 rounded-lg bg-slate-50 dark:bg-[#19283D] font-mono text-[11px] text-emerald-600 dark:text-[#00D68F] break-all">
                    {detailWdr.payoutTxRef}
                  </code>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
