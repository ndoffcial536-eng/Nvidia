import React, { useMemo, useState } from 'react';
import type { Transaction } from '../types';
import { formatCurrency, toDate } from '../utils/format';

interface IncomeChartProps {
  transactions: Transaction[];
  hideBalances?: boolean;
}

const INCOME_TYPES = new Set(['Investment Profit', 'Referral Income', 'Weekly Reward']);

export const IncomeChart: React.FC<IncomeChartProps> = ({ transactions, hideBalances = false }) => {
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(7);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ label: string; key: string; total: number }> = [];
    const bucketMap = new Map<string, number>();

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d);
      buckets.push({ label, key, total: 0 });
      bucketMap.set(key, 0);
    }

    for (const tx of transactions) {
      if (tx.status !== 'completed' || !INCOME_TYPES.has(tx.type)) continue;
      const d = toDate(tx.createdAt);
      if (!d) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (bucketMap.has(key)) {
        bucketMap.set(key, (bucketMap.get(key) || 0) + tx.amount);
      }
    }

    return buckets.map((b) => ({
      ...b,
      total: bucketMap.get(b.key) || 0,
    }));
  }, [transactions, rangeDays]);

  const maxVal = Math.max(...series.map((s) => s.total), 10);
  const totalPeriod = series.reduce((sum, s) => sum + s.total, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Credited Income ({rangeDays}D Total)
          </p>
          <p className="font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {formatCurrency(totalPeriod, hideBalances)}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
          {([7, 14, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                rangeDays === days
                  ? 'bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {days}D
            </button>
          ))}
        </div>
      </div>

      {/* Bar chart built strictly from actual credited transaction records */}
      <div className="relative pt-6">
        {hoveredIdx !== null && series[hoveredIdx] && (
          <div className="absolute top-0 right-0 text-xs font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
            {series[hoveredIdx].label}: {formatCurrency(series[hoveredIdx].total, hideBalances)}
          </div>
        )}
        <div className="flex items-end gap-1.5 h-36 border-b border-slate-200 dark:border-slate-800 pb-2">
          {series.map((point, idx) => {
            const pct = point.total > 0 ? Math.max(8, Math.round((point.total / maxVal) * 100)) : 4;
            return (
              <div
                key={point.key}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                title={`${point.label}: ${formatCurrency(point.total, hideBalances)}`}
              >
                <div
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-t-md transition-all duration-200 ${
                    point.total > 0
                      ? 'bg-emerald-500 dark:bg-emerald-500 group-hover:bg-emerald-400'
                      : 'bg-slate-200 dark:bg-slate-800 group-hover:bg-slate-300 dark:group-hover:bg-slate-700'
                  }`}
                />
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-2">
          <span>{series[0]?.label}</span>
          <span>{series[Math.floor(series.length / 2)]?.label}</span>
          <span>{series[series.length - 1]?.label}</span>
        </div>
      </div>
    </div>
  );
};
