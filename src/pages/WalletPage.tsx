import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Search, TrendingUp, Wallet as WalletIcon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { TransactionType } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

const DEPOSIT_WALLET_TYPES = new Set<TransactionType>(['Deposit', 'Investment', 'Wallet Transfer']);
const EARN_WALLET_TYPES = new Set<TransactionType>([
  'Investment Profit',
  'Referral Income',
  'Weekly Reward',
  'Withdrawal',
  'Admin Adjustment',
]);

export const WalletPage: React.FC = () => {
  const { wallet, transactions, deposits, withdrawals, navigate, hideBalances } = useApp();
  const [section, setSection] = useState<'all' | 'deposit_wallet' | 'earn_wallet'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredTx = useMemo(() => {
    return transactions.filter((tx) => {
      if (section === 'deposit_wallet' && !DEPOSIT_WALLET_TYPES.has(tx.type)) return false;
      if (section === 'earn_wallet' && !EARN_WALLET_TYPES.has(tx.type)) return false;
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const match =
          tx.txCode.toLowerCase().includes(q) ||
          tx.description.toLowerCase().includes(q) ||
          tx.type.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [transactions, section, typeFilter, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Dual Wallet Ledger
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Segregated Deposit Wallet for capital funding and Earn Wallet for verified profits &amp; withdrawals.
          </p>
        </div>
      </div>

      {/* Two Separate Wallet Sections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* DEPOSIT WALLET */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400">DEPOSIT WALLET</p>
              <p className="font-mono text-3xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatCurrency(wallet?.depositBalance ?? 0, hideBalances)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('deposit')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>Deposit</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Total Deposited</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalDeposited ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Active Invested</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.activeInvestment ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Deposit Requests</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {deposits.length}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('invest')}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/50 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
          >
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>Allocate Deposit Funds to Investment Plan</span>
          </button>
        </section>

        {/* EARN WALLET */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">EARN WALLET</p>
              <p className="font-mono text-3xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                {formatCurrency(wallet?.earnBalance ?? 0, hideBalances)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('withdraw')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/50 text-slate-900 dark:text-white text-xs font-semibold transition-colors"
            >
              <ArrowUpRight className="w-4 h-4 text-emerald-500" />
              <span>Withdraw</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Inv. Income</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalInvestmentIncome ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Referral</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalReferralEarnings ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Weekly</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalWeeklyRewards ?? 0, hideBalances)}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Withdrawn</p>
              <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(wallet?.totalWithdrawn ?? 0, hideBalances)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
            <span>Withdrawal requests: {withdrawals.length}</span>
            <span>Read-only atomic ledger</span>
          </div>
        </section>
      </div>

      {/* Wallet Transaction Ledger */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
            {[
              { id: 'all', label: 'All Entries' },
              { id: 'deposit_wallet', label: 'Deposit Wallet' },
              { id: 'earn_wallet', label: 'Earn Wallet' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as typeof section)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  section === tab.id
                    ? 'bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
            >
              <option value="ALL">All Types</option>
              <option value="Deposit">Deposit</option>
              <option value="Withdrawal">Withdrawal</option>
              <option value="Investment">Investment</option>
              <option value="Investment Profit">Investment Profit</option>
              <option value="Referral Income">Referral Income</option>
              <option value="Weekly Reward">Weekly Reward</option>
              <option value="Wallet Transfer">Wallet Transfer</option>
              <option value="Admin Adjustment">Admin Adjustment</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ID or note..."
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <WalletIcon className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching wallet transactions
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Tx ID</th>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3">Description</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredTx.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-3 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {tx.txCode}
                    </td>
                    <td className="py-3 pr-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {tx.type}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {tx.description}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                    </td>
                    <td className="py-3 pr-3 text-xs font-medium capitalize whitespace-nowrap">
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
                    <td className="py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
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
  );
};
