import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Award, CheckCircle2, Clock, Trophy } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useApp } from '../context/AppContext';
import type { WeeklyRewardRecord } from '../types';
import { formatCurrency, formatDateTime, getCurrentWeekWindow } from '../utils/format';

export const RankPage: React.FC = () => {
  const { authReady, firebaseUser, rankings, publicProfiles, appConfig, hideBalances } = useApp();
  const [rewardHistory, setRewardHistory] = useState<WeeklyRewardRecord[]>([]);
  const { weekId, start, end } = getCurrentWeekWindow();

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid) return;
    const q = query(
      collection(db, 'weeklyRewards'),
      where('uid', '==', firebaseUser.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as WeeklyRewardRecord);
        rows.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setRewardHistory(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'weeklyRewards')
    );
    return unsub;
  }, [authReady, firebaseUser?.uid]);

  const myRanking = rankings.find((r) => r.uid === firebaseUser?.uid);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Weekly Leaderboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Period {weekId} ({start.toUTCString().slice(0, 16)} — {end.toUTCString().slice(0, 16)})
          </p>
        </div>
        {myRanking && (
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Your Current Rank</p>
            <p className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              #{myRanking.rank} · {formatCurrency(myRanking.eligibleAmount, hideBalances)}
            </p>
          </div>
        )}
      </div>

      {/* Reward Tiers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">1st Place Reward</p>
          <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            ${(appConfig?.rank1Reward ?? 5).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">2nd Place Reward</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            ${(appConfig?.rank2Reward ?? 3).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">3rd Place Reward</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            ${(appConfig?.rank3Reward ?? 2).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">4th – 10th Place</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            ${(appConfig?.rank4To10Reward ?? 1).toFixed(2)}
          </p>
        </div>
      </div>

      {/* Rankings Table */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Current Period Standings
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Calculated from verified deposits &amp; credited earn activity
          </span>
        </div>

        {rankings.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Trophy className="w-9 h-9 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No leaderboard snapshot published for {weekId} yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rankings update automatically from eligible weekly deposits and credited earn income.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3">Rank</th>
                  <th className="py-2.5 pr-3">Investor</th>
                  <th className="py-2.5 pr-3">User ID</th>
                  <th className="py-2.5 pr-3 text-right">Eligible Weekly Activity</th>
                  <th className="py-2.5 pr-3 text-right">Weekly Reward</th>
                  <th className="py-2.5 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {rankings.map((entry) => {
                  const prof = publicProfiles[entry.uid];
                  const isMe = entry.uid === firebaseUser?.uid;
                  return (
                    <tr
                      key={entry.id}
                      className={isMe ? 'bg-emerald-500/5' : undefined}
                    >
                      <td className="py-3 pr-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        #{entry.rank}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {prof?.fullName || 'NVIDIA Member'} {isMe && '(You)'}
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {prof?.userId8 || '--------'}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatCurrency(entry.eligibleAmount, hideBalances)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        ${entry.rewardAmount.toFixed(2)}
                      </td>
                      <td className="py-3 text-right text-xs font-medium whitespace-nowrap">
                        {entry.rewardPaid ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Paid</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Scheduled</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Reward Payment History */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Your Weekly Reward Payment History
        </h2>
        {rewardHistory.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-600 dark:text-slate-300">No weekly rewards distributed to your account yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rewardHistory.map((rw) => (
              <div key={rw.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Week {rw.weekId} · Rank #{rw.rank}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Credited on {formatDateTime(rw.createdAt)}
                  </p>
                </div>
                <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +${rw.amount.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
