import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { createInvestmentPosition } from '../services/nvidiaDb';
import type { InvestmentPlan } from '../types';
import { formatCurrency, formatShortDate } from '../utils/format';

export const InvestPage: React.FC = () => {
  const { firebaseUser, wallet, plans, investments, navigate, hideBalances } = useApp();
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [amount, setAmount] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const depositBalance = wallet?.depositBalance ?? 0;

  const openModal = (plan: InvestmentPlan) => {
    setSelectedPlan(plan);
    setAmount(String(plan.minAmount));
    setAcceptedTerms(false);
    setError(null);
    setSuccess(null);
  };

  const handleConfirmInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedPlan) return;
    setError(null);
    setSuccess(null);

    const parsed = Number.parseFloat(amount);
    if (!Number.isFinite(parsed) || parsed < selectedPlan.minAmount) {
      setError(`Minimum investment for ${selectedPlan.name} is ${formatCurrency(selectedPlan.minAmount)}.`);
      return;
    }
    if (parsed > depositBalance) {
      setError('Insufficient Deposit Wallet balance. Please deposit funds first.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please acknowledge the investment risk disclosure and terms.');
      return;
    }

    setSubmitting(true);
    try {
      await createInvestmentPosition({
        uid: firebaseUser.uid,
        planId: selectedPlan.id,
        amount: parsed,
        acceptedTerms,
      });
      setSelectedPlan(null);
      setSuccess(
        `Investment position activated for ${formatCurrency(parsed)}. Only actual verified returns will be credited to your Earn Wallet.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate investment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Investment Plans
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Allocate Deposit Wallet capital into configurable Spot or Futures trading strategies.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Available Deposit Wallet</p>
            <p className="font-mono text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCurrency(depositBalance, hideBalances)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('deposit')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Add Funds
          </button>
        </div>
      </div>

      {/* Risk Disclosure Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1 leading-relaxed">
          <p className="font-semibold text-slate-900 dark:text-white">
            Risk &amp; Performance Disclosure
          </p>
          <p>
            Advertised daily rates are configurable plan parameters and are NOT guaranteed returns. Cryptocurrency trading involves risk of capital loss, and actual credited returns may differ from projected estimates. Projected returns are never automatically credited as real profit.
          </p>
        </div>
      </div>

      {success && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* Plans Grid */}
      {plans.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-8 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Investment plans are awaiting administrator configuration.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            An administrator must sign in or configure Spot Trading and Futures Trading parameters in the Admin Panel.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {plans.map((plan) => {
            const imgSrc =
              plan.code === 'SPOT'
                ? '/src/assets/images/spot_trading_visual_1796548344795.jpg'
                : '/src/assets/images/futures_trading_visual_1796548344545.jpg';

            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] overflow-hidden flex flex-col"
              >
                <div className="relative h-44 bg-slate-900">
                  <img
                    src={imgSrc}
                    alt={plan.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between">
                    <div>
                      <p className="font-mono text-xs text-emerald-400">{plan.code} STRATEGY</p>
                      <h2 className="font-display text-xl font-bold text-white">{plan.name}</h2>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-300">Advertised Daily Rate</p>
                      <p className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                        {plan.advertisedDailyRate}%
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Min. Investment</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                          ${plan.minAmount.toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Min. Hold Time</p>
                        <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                          {plan.holdDays} days
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Principal</p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 inline-flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{plan.principalLocked ? 'Locked' : 'Flexible'}</span>
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {plan.riskDisclosure}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Platform Fee: {plan.feePercent}% · Not guaranteed returns
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openModal(plan)}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
                  >
                    <TrendingUp className="w-4 h-4" />
                    <span>Invest in {plan.name}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Investment History */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Your Investment Positions
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {investments.length} records
          </span>
        </div>

        {investments.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <TrendingUp className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No investments yet</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your active and completed investments will be tracked here with actual credited income.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Investment ID</th>
                  <th className="py-2.5 pr-3">Plan</th>
                  <th className="py-2.5 pr-3 text-right">Amount</th>
                  <th className="py-2.5 pr-3">Start Date</th>
                  <th className="py-2.5 pr-3">Maturity Date</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Credited Income</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {investments.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 pr-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {inv.investmentCode}
                    </td>
                    <td className="py-3 pr-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {inv.planName}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {formatCurrency(inv.amount, hideBalances)}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(inv.startDate)}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(inv.maturityDate)}
                    </td>
                    <td className="py-3 pr-3 text-xs font-medium capitalize whitespace-nowrap">
                      <span
                        className={
                          inv.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : inv.status === 'completed'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatCurrency(inv.actualCreditedIncome, hideBalances)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Investment Confirmation Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                  CONFIRM INVESTMENT
                </p>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {selectedPlan.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleConfirmInvestment} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Investment Amount (USD)
                  </label>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    Deposit Bal: {formatCurrency(depositBalance, hideBalances)}
                  </span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min={selectedPlan.minAmount}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Minimum Hold Period</span>
                  <span className="font-mono font-semibold">{selectedPlan.holdDays} Days</span>
                </div>
                <div className="flex justify-between">
                  <span>Advertised Daily Parameter</span>
                  <span className="font-mono font-semibold">{selectedPlan.advertisedDailyRate}% (Not Guaranteed)</span>
                </div>
                <div className="flex justify-between">
                  <span>Principal Lock</span>
                  <span className="font-semibold">{selectedPlan.principalLocked ? 'Locked until maturity' : 'Flexible'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Fee</span>
                  <span className="font-mono font-semibold">{selectedPlan.feePercent}%</span>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>{selectedPlan.riskDisclosure}</span>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>
                  I understand the investment risk, possible financial loss, principal lock terms, and that actual credited income may differ from advertised projections.
                </span>
              </label>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Confirming...' : 'Confirm Investment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
