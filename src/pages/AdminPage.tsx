import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Headphones,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Trophy,
  Users,
  Wallet as WalletIcon,
  X,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_DEPOSIT_SETTINGS,
  DEFAULT_WITHDRAWAL_SETTINGS,
  OFFICIAL_DEPOSIT_DEFAULTS,
  adminAdjustUserBalance,
  adminApproveDeposit,
  adminApproveWithdrawal,
  adminCompleteWithdrawal,
  adminCreditInvestmentProfit,
  adminDistributeWeeklyRewards,
  adminRecalculateWeeklyRankings,
  adminRejectDeposit,
  adminRejectWithdrawal,
  adminSaveAppConfig,
  adminSaveInvestmentPlan,
  adminSendNotification,
  adminUpdateDeletionRequestStatus,
  adminUpdateUserAccount,
  ensurePlatformDefaults,
  getDepositMethodNetwork,
  getDepositStatusLabel,
  getEffectiveDepositSettings,
  getEffectiveWithdrawalSettings,
  getWithdrawalNetwork,
  getWithdrawalStatusLabel,
  isDepositCompletedStatus,
  isDepositFailedStatus,
  isDepositPendingStatus,
  isWithdrawalAwaitingReviewStatus,
  isWithdrawalCompletedStatus,
  isWithdrawalFailedOrRejectedStatus,
  isWithdrawalPendingStatus,
  markSupportTicketRead,
  sendSupportMessage,
  updateSupportTicketStatus,
  verifyDepositOnBlockchain,
} from '../services/nvidiaDb';
import type {
  AccountDeletionRequest,
  AdminLog,
  CryptoMethod,
  DepositRequest,
  DepositSettingsConfig,
  Investment,
  InvestmentPlan,
  ReferralRecord,
  SupportMessage,
  SupportTicket,
  SupportTicketStatus,
  Transaction,
  UserProfile,
  Wallet,
  WithdrawalRequest,
  WithdrawalSettingsConfig,
} from '../types';
import { formatCurrency, formatDateTime, formatShortDate, getCurrentWeekWindow, toDate } from '../utils/format';
import { CryptoMethodLogo, DepositScreenshotPreview } from '../components/CryptoBrandIcons';

type AdminTab =
  | 'deposits'
  | 'withdrawals'
  | 'users'
  | 'investments'
  | 'referrals'
  | 'ranks'
  | 'support'
  | 'notifications'
  | 'config'
  | 'audit';

export const AdminPage: React.FC = () => {
  const { authReady, firebaseUser, isAdmin, appConfig, rankings, publicProfiles } = useApp();
  const [activeTab, setActiveTab] = useState<AdminTab>('deposits');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [walletsMap, setWalletsMap] = useState<Record<string, Wallet>>({});
  const [allDeposits, setAllDeposits] = useState<DepositRequest[]>([]);
  const [allWithdrawals, setAllWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [allInvestments, setAllInvestments] = useState<Investment[]>([]);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [allReferrals, setAllReferrals] = useState<ReferralRecord[]>([]);
  const [allPlans, setAllPlans] = useState<InvestmentPlan[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketMessages, setTicketMessages] = useState<SupportMessage[]>([]);
  const [supportFilter, setSupportFilter] = useState<'ALL' | SupportTicketStatus>('ALL');
  const [supportReply, setSupportReply] = useState('');
  const [deletionRequests, setDeletionRequests] = useState<Record<string, AccountDeletionRequest>>({});

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modals / Inline Controls
  const [previewDeposit, setPreviewDeposit] = useState<DepositRequest | null>(null);
  const [rejectDepTarget, setRejectDepTarget] = useState<DepositRequest | null>(null);
  const [rejectDepCategory, setRejectDepCategory] = useState('Invalid Transaction Hash');
  const [rejectDepDetails, setRejectDepDetails] = useState('');

  const [depSearch, setDepSearch] = useState('');
  const [depCryptoFilter, setDepCryptoFilter] = useState<'ALL' | CryptoMethod>('ALL');
  const [depStatusFilter, setDepStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED'>('ALL');
  const [depDateFilter, setDepDateFilter] = useState('');

  const [wdrSearch, setWdrSearch] = useState('');
  const [wdrCryptoFilter, setWdrCryptoFilter] = useState<'ALL' | CryptoMethod>('ALL');
  const [wdrStatusFilter, setWdrStatusFilter] = useState<
    'ALL' | 'PENDING REVIEW' | 'APPROVED' | 'PROCESSING' | 'BROADCASTED' | 'COMPLETED' | 'FAILED' | 'REJECTED'
  >('ALL');
  const [wdrDateFilter, setWdrDateFilter] = useState('');

  const [completeWdrTarget, setCompleteWdrTarget] = useState<WithdrawalRequest | null>(null);
  const [payoutTxRef, setPayoutTxRef] = useState('');
  const [rejectWdrTarget, setRejectWdrTarget] = useState<WithdrawalRequest | null>(null);
  const [rejectWdrReason, setRejectWdrReason] = useState('');

  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserStatus, setEditUserStatus] = useState<'active' | 'suspended'>('active');
  const [adjField, setAdjField] = useState<'depositBalance' | 'earnBalance'>('depositBalance');
  const [adjOp, setAdjOp] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const [creditInv, setCreditInv] = useState<Investment | null>(null);
  const [profitAmount, setProfitAmount] = useState('');
  const [markInvCompleted, setMarkInvCompleted] = useState(false);
  const [returnPrincipal, setReturnPrincipal] = useState(true);

  const [refSearch, setRefSearch] = useState('');

  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifTarget, setNotifTarget] = useState<'ALL' | string>('ALL');

  // Config & Plans state
  const [cfgForm, setCfgForm] = useState<{
    usdtBep20Address: string;
    btcAddress: string;
    ltcAddress: string;
    minDeposit: number;
    minWithdrawal: number;
    referralBonusPercent: number;
    rank1Reward: number;
    rank2Reward: number;
    rank3Reward: number;
    rank4To10Reward: number;
    depositSettings: DepositSettingsConfig;
    withdrawalSettings: WithdrawalSettingsConfig;
  }>({
    usdtBep20Address: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address,
    btcAddress: OFFICIAL_DEPOSIT_DEFAULTS.btcAddress,
    ltcAddress: OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress,
    minDeposit: 10,
    minWithdrawal: 10,
    referralBonusPercent: 5,
    rank1Reward: 5,
    rank2Reward: 3,
    rank3Reward: 2,
    rank4To10Reward: 1,
    depositSettings: DEFAULT_DEPOSIT_SETTINGS,
    withdrawalSettings: DEFAULT_WITHDRAWAL_SETTINGS,
  });

  useEffect(() => {
    if (appConfig) {
      const ds = getEffectiveDepositSettings(appConfig);
      const ws = getEffectiveWithdrawalSettings(appConfig);
      setCfgForm({
        usdtBep20Address: ds.usdtBep20.address,
        btcAddress: ds.bitcoin.address,
        ltcAddress: ds.litecoin.address,
        minDeposit: appConfig.minDeposit,
        minWithdrawal: appConfig.minWithdrawal,
        referralBonusPercent: appConfig.referralBonusPercent,
        rank1Reward: appConfig.rank1Reward,
        rank2Reward: appConfig.rank2Reward,
        rank3Reward: appConfig.rank3Reward,
        rank4To10Reward: appConfig.rank4To10Reward,
        depositSettings: ds,
        withdrawalSettings: ws,
      });
    }
  }, [appConfig]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !isAdmin) return;
    const unsubs: Array<() => void> = [];

    const sortDesc = <T extends { createdAt?: unknown; updatedAt?: unknown }>(rows: T[]) =>
      [...rows].sort((a, b) => {
        const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() || 0;
        const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() || 0;
        return tb - ta;
      });

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), limit(200)),
        (snap) => setUsers(sortDesc(snap.docs.map((d) => d.data() as UserProfile))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'wallets'), limit(200)),
        (snap) => {
          const map: Record<string, Wallet> = {};
          for (const d of snap.docs) {
            const w = d.data() as Wallet;
            map[w.uid] = w;
          }
          setWalletsMap(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'wallets')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), limit(200)),
        (snap) => setAllDeposits(sortDesc(snap.docs.map((d) => d.data() as DepositRequest))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'deposits')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), limit(200)),
        (snap) => setAllWithdrawals(sortDesc(snap.docs.map((d) => d.data() as WithdrawalRequest))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'investments'), limit(200)),
        (snap) => setAllInvestments(sortDesc(snap.docs.map((d) => d.data() as Investment))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), limit(300)),
        (snap) => setAllTransactions(sortDesc(snap.docs.map((d) => d.data() as Transaction))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'referrals'), limit(200)),
        (snap) => setAllReferrals(sortDesc(snap.docs.map((d) => d.data() as ReferralRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'referrals')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'investmentPlans'), limit(20)),
        (snap) => setAllPlans(snap.docs.map((d) => d.data() as InvestmentPlan)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investmentPlans')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'adminLogs'), limit(100)),
        (snap) => setAdminLogs(sortDesc(snap.docs.map((d) => d.data() as AdminLog))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adminLogs')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'supportTickets'), limit(200)),
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as SupportTicket);
          rows.sort(
            (a, b) =>
              (toDate(b.lastMessageAt || b.createdAt)?.getTime() || 0) -
              (toDate(a.lastMessageAt || a.createdAt)?.getTime() || 0)
          );
          setSupportTickets(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'accountDeletionRequests'), limit(100)),
        (snap) => {
          const map: Record<string, AccountDeletionRequest> = {};
          for (const d of snap.docs) {
            const req = d.data() as AccountDeletionRequest;
            map[req.uid] = req;
          }
          setDeletionRequests(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'accountDeletionRequests')
      )
    );

    return () => {
      for (const u of unsubs) u();
    };
  }, [authReady, firebaseUser?.uid, isAdmin]);

  const activeSupportTicket = useMemo(() => {
    if (selectedTicketId) {
      return supportTickets.find((t) => t.id === selectedTicketId) || null;
    }
    return supportTickets[0] || null;
  }, [selectedTicketId, supportTickets]);

  useEffect(() => {
    if (!authReady || !isAdmin || !activeSupportTicket?.id) {
      setTicketMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'supportMessages'),
        where('ticketId', '==', activeSupportTicket.id),
        limit(200)
      ),
      (snap) => {
        const msgs = snap.docs.map((d) => d.data() as SupportMessage);
        msgs.sort((a, b) => (toDate(a.createdAt)?.getTime() || 0) - (toDate(b.createdAt)?.getTime() || 0));
        setTicketMessages(msgs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supportMessages')
    );
    return unsub;
  }, [authReady, isAdmin, activeSupportTicket?.id]);

  useEffect(() => {
    if (activeTab !== 'support' || !activeSupportTicket) return;
    const hasUnread =
      activeSupportTicket.unreadForAdmin > 0 ||
      ticketMessages.some((m) => m.senderRole === 'user' && !m.readStatus);
    if (hasUnread) {
      markSupportTicketRead(activeSupportTicket.id, 'admin', ticketMessages).catch(() => {});
    }
  }, [activeTab, activeSupportTicket, ticketMessages]);

  const usersMap = useMemo(() => {
    const m: Record<string, UserProfile> = {};
    for (const u of users) m[u.uid] = u;
    return m;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.userId8.includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredReferrals = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return allReferrals;
    return allReferrals.filter((r) => {
      const refUser = usersMap[r.referrerUid];
      const recUser = usersMap[r.referredUid];
      return (
        r.referralCode.toLowerCase().includes(q) ||
        refUser?.fullName.toLowerCase().includes(q) ||
        recUser?.fullName.toLowerCase().includes(q) ||
        refUser?.userId8.includes(q)
      );
    });
  }, [allReferrals, refSearch, usersMap]);

  const filteredWithdrawals = useMemo(() => {
    const q = wdrSearch.trim().toLowerCase();
    return allWithdrawals.filter((wdr) => {
      if (wdrCryptoFilter !== 'ALL' && wdr.method !== wdrCryptoFilter) return false;
      const statusLabel = getWithdrawalStatusLabel(wdr.status);
      if (wdrStatusFilter !== 'ALL' && statusLabel !== wdrStatusFilter) return false;
      if (wdrDateFilter) {
        const dt = toDate(wdr.createdAt);
        const yyyyMmDd = dt ? dt.toISOString().slice(0, 10) : '';
        if (yyyyMmDd !== wdrDateFilter) return false;
      }
      if (q) {
        const u = usersMap[wdr.uid];
        const wCode = (wdr.withdrawalCode || wdr.id).toLowerCase();
        const uName = (u?.fullName || wdr.username || '').toLowerCase();
        const uId8 = (u?.userId8 || wdr.userId8 || '').toLowerCase();
        const addr = wdr.walletAddress.toLowerCase();
        const tx = (wdr.payoutTxRef || '').toLowerCase();
        if (
          !wCode.includes(q) &&
          !wdr.id.toLowerCase().includes(q) &&
          !uName.includes(q) &&
          !uId8.includes(q) &&
          !addr.includes(q) &&
          !tx.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [allWithdrawals, wdrSearch, wdrCryptoFilter, wdrStatusFilter, wdrDateFilter, usersMap]);

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-rose-500 mx-auto" />
        <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Administrator Authorization Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Your account does not hold verified administrator permissions.
        </p>
      </div>
    );
  }

  const copyText = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const runAction = async (id: string, fn: () => Promise<void>, okText: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ type: 'ok', text: okText });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const pendingDepositsCount = allDeposits.filter((d) => isDepositPendingStatus(d.status)).length;
  const completedDepositsCount = allDeposits.filter((d) => isDepositCompletedStatus(d.status)).length;
  const failedDepositsCount = allDeposits.filter((d) => isDepositFailedStatus(d.status)).length;
  const totalVerifiedDepositUsd = allDeposits
    .filter((d) => isDepositCompletedStatus(d.status))
    .reduce((acc, d) => acc + (d.verifiedAmount ?? d.amount), 0);

  const filteredDeposits = useMemo(() => {
    const q = depSearch.trim().toLowerCase();
    return allDeposits.filter((dep) => {
      if (depCryptoFilter !== 'ALL' && dep.method !== depCryptoFilter) return false;
      if (depStatusFilter === 'PENDING' && !isDepositPendingStatus(dep.status)) return false;
      if (depStatusFilter === 'COMPLETED' && !isDepositCompletedStatus(dep.status)) return false;
      if (depStatusFilter === 'FAILED' && !isDepositFailedStatus(dep.status)) return false;
      if (depDateFilter) {
        const dt = toDate(dep.createdAt);
        const yyyyMmDd = dt ? dt.toISOString().slice(0, 10) : '';
        if (yyyyMmDd !== depDateFilter) return false;
      }
      if (q) {
        const u = usersMap[dep.uid];
        const depCode = (dep.depositCode || dep.id).toLowerCase();
        const uName = (u?.fullName || dep.username || '').toLowerCase();
        const uId8 = (u?.userId8 || dep.userId8 || '').toLowerCase();
        const tx = dep.paymentTxId.toLowerCase();
        if (!depCode.includes(q) && !dep.id.toLowerCase().includes(q) && !uName.includes(q) && !uId8.includes(q) && !tx.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [allDeposits, depSearch, depCryptoFilter, depStatusFilter, depDateFilter, usersMap]);

  const pendingWithdrawalsCount = allWithdrawals.filter((w) => isWithdrawalPendingStatus(w.status)).length;
  const awaitingReviewWithdrawalsCount = allWithdrawals.filter((w) => isWithdrawalAwaitingReviewStatus(w.status)).length;
  const approvedProcessingWithdrawalsCount = allWithdrawals.filter((w) => {
    const lbl = getWithdrawalStatusLabel(w.status);
    return lbl === 'APPROVED' || lbl === 'PROCESSING' || lbl === 'BROADCASTED';
  }).length;
  const completedWithdrawalsCount = allWithdrawals.filter((w) => isWithdrawalCompletedStatus(w.status)).length;
  const rejectedWithdrawalsCount = allWithdrawals.filter((w) => isWithdrawalFailedOrRejectedStatus(w.status)).length;
  const totalCompletedWithdrawalUsd = allWithdrawals
    .filter((w) => isWithdrawalCompletedStatus(w.status))
    .reduce((acc, w) => acc + (w.totalDeduction ?? w.amount), 0);

  const pendingReservedByUid = allWithdrawals.reduce<Record<string, number>>((acc, w) => {
    if (isWithdrawalPendingStatus(w.status)) {
      acc[w.uid] = Number(((acc[w.uid] || 0) + (w.totalDeduction ?? w.amount)).toFixed(2));
    }
    return acc;
  }, {});

  const handleApproveWithdrawal = async (wdr: WithdrawalRequest) => {
    if (!firebaseUser) return;
    setBusyId(wdr.id);
    setFeedback(null);
    try {
      const res = await adminApproveWithdrawal(wdr.id, firebaseUser.uid);
      setFeedback({
        type: res.unavailable ? 'err' : 'ok',
        text: res.message,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to approve withdrawal.',
      });
    } finally {
      setBusyId(null);
    }
  };
  const supportUnreadCount = supportTickets.reduce((acc, tkt) => acc + (tkt.unreadForAdmin || 0), 0);
  const filteredSupportTickets =
    supportFilter === 'ALL'
      ? supportTickets
      : supportTickets.filter((tkt) => tkt.status === supportFilter);
  const { weekId } = getCurrentWeekWindow();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            NVIDIA Admin Control Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verify deposits, process withdrawals, credit investment returns, manage users, and audit operations.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            firebaseUser &&
            runAction('init', () => ensurePlatformDefaults(firebaseUser.uid), 'Platform defaults verified.')
          }
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
          <span>Sync Defaults</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Users</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {users.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Deposits</p>
          <p className="font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {pendingDepositsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Withdrawals</p>
          <p className="font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {pendingWithdrawalsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Investments</p>
          <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            {allInvestments.filter((i) => i.status === 'active').length}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'deposits', label: `Deposits (${pendingDepositsCount})`, icon: WalletIcon },
          { id: 'withdrawals', label: `Withdrawals (${pendingWithdrawalsCount})`, icon: Sliders },
          { id: 'users', label: 'Users', icon: Users },
          { id: 'investments', label: 'Investments', icon: TrendingUp },
          { id: 'referrals', label: 'Referrals', icon: Users },
          { id: 'ranks', label: 'Ranks', icon: Trophy },
          { id: 'support', label: `Support (${supportUnreadCount})`, icon: Headphones },
          { id: 'notifications', label: 'Notify', icon: Bell },
          { id: 'config', label: 'Config', icon: Settings },
          { id: 'audit', label: 'Audit Logs', icon: FileText },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as AdminTab)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: DEPOSITS */}
      {activeTab === 'deposits' && (
        <section className="space-y-4">
          {pendingDepositsCount > 0 && (
            <div className="rounded-2xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-800 dark:text-[#FBBF24]">
                <Bell className="w-4 h-4 shrink-0" />
                <span>Pending Deposit Requests: {pendingDepositsCount} awaiting blockchain verification</span>
              </div>
              <button
                type="button"
                onClick={() => setDepStatusFilter('PENDING')}
                className="text-xs font-semibold underline text-amber-800 dark:text-[#FBBF24]"
              >
                Show Pending Only
              </button>
            </div>
          )}

          {/* Deposit Analytics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Requests</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {allDeposits.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Pending Queue</p>
              <p className="font-mono text-lg font-bold text-amber-600 dark:text-[#FBBF24] tabular-nums mt-0.5">
                {pendingDepositsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Completed</p>
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {completedDepositsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Failed</p>
              <p className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                {failedDepositsCount}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Verified Volume</p>
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {formatCurrency(totalVerifiedDepositUsd)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Deposit Management &amp; Blockchain Verification
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Verify TXID, network, receiving address, confirmations, and payment screenshot before approving.
                </p>
              </div>
              {(depSearch || depCryptoFilter !== 'ALL' || depStatusFilter !== 'ALL' || depDateFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setDepSearch('');
                    setDepCryptoFilter('ALL');
                    setDepStatusFilter('ALL');
                    setDepDateFilter('');
                  }}
                  className="text-xs font-semibold text-emerald-600 dark:text-[#00D68F] hover:underline"
                >
                  Clear Filters
                </button>
              )}
            </div>

            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-5">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={depSearch}
                  onChange={(e) => setDepSearch(e.target.value)}
                  placeholder="Search Deposit ID, Username, 8-digit User ID, TXID..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                />
              </div>
              <div className="lg:col-span-3">
                <select
                  value={depCryptoFilter}
                  onChange={(e) => setDepCryptoFilter(e.target.value as 'ALL' | CryptoMethod)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                >
                  <option value="ALL">All Cryptocurrencies</option>
                  <option value="USDT BEP20">USDT BEP20</option>
                  <option value="Bitcoin BTC">Bitcoin (BTC)</option>
                  <option value="Litecoin LTC">Litecoin (LTC)</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={depStatusFilter}
                  onChange={(e) => setDepStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'COMPLETED' | 'FAILED')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING">Pending / Verify</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="FAILED">Failed</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <input
                  type="date"
                  value={depDateFilter}
                  onChange={(e) => setDepDateFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                />
              </div>
            </div>

            {filteredDeposits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-[#94A3B8] py-10 text-center">
                No matching deposit requests found.
              </p>
            ) : (
              <div className="space-y-3.5">
                {filteredDeposits.map((dep) => {
                  const u = usersMap[dep.uid];
                  const userWallet = walletsMap[dep.uid];
                  const pending = isDepositPendingStatus(dep.status);
                  const completed = isDepositCompletedStatus(dep.status);
                  const failed = isDepositFailedStatus(dep.status);
                  const statusLabel = getDepositStatusLabel(dep.status);
                  const vr = dep.verificationResult || null;
                  const approveUnlocked = Boolean(dep.blockchainVerified && vr?.passed);
                  const hasShot = Boolean(dep.screenshotRef || dep.screenshotData);
                  const reqConf =
                    dep.requiredConfirmations ??
                    (dep.method === 'USDT BEP20' ? 12 : dep.method === 'Bitcoin BTC' ? 2 : 6);

                  return (
                    <div
                      key={dep.id}
                      className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 sm:p-5 space-y-3.5"
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <CryptoMethodLogo method={dep.method} className="w-10 h-10 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] text-slate-900 dark:text-white">
                                {dep.depositCode || dep.id}
                              </span>
                              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                                {u?.fullName || dep.username || 'Unknown User'}
                              </span>
                              <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                                UID: {u?.userId8 || dep.userId8 || '--------'}
                              </span>
                              <span
                                className={`text-xs font-bold ${
                                  completed
                                    ? 'text-emerald-600 dark:text-[#00D68F]'
                                    : failed
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-amber-600 dark:text-[#FBBF24]'
                                }`}
                              >
                                · {statusLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                              <span>
                                Network:{' '}
                                <strong className="text-slate-900 dark:text-white">
                                  {dep.method} ({dep.network || getDepositMethodNetwork(dep.method)})
                                </strong>
                              </span>
                              <span>
                                User Deposit Balance:{' '}
                                <strong className="font-mono text-emerald-600 dark:text-[#00D68F]">
                                  {formatCurrency(userWallet?.depositBalance ?? 0)}
                                </strong>
                              </span>
                              <span>Submitted: {formatDateTime(dep.createdAt)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            Requested Amount
                          </p>
                          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(dep.amount)}
                          </p>
                          {dep.verifiedAmount != null && (
                            <p className="font-mono text-xs font-semibold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                              On-Chain Verified: {formatCurrency(dep.verifiedAmount)}
                              {dep.verifiedCryptoAmount != null && dep.verifiedCryptoSymbol
                                ? ` (${dep.verifiedCryptoAmount} ${dep.verifiedCryptoSymbol})`
                                : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Address, TXID & Confirmations */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 text-xs bg-white dark:bg-[#111D30] rounded-xl border border-slate-200 dark:border-[#26364B] p-3">
                        <div className="lg:col-span-5 min-w-0">
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                            Receiving Address
                          </span>
                          <code className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                            {dep.depositAddress}
                          </code>
                        </div>
                        <div className="lg:col-span-5 min-w-0">
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                            Transaction Hash (TXID)
                          </span>
                          <div className="flex items-center gap-2">
                            <code className="font-mono text-[11px] text-slate-900 dark:text-white truncate">
                              {dep.paymentTxId}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyText(`dep_${dep.id}`, dep.paymentTxId)}
                              className="shrink-0 inline-flex items-center gap-1 text-emerald-600 dark:text-[#00D68F] hover:underline"
                            >
                              {copiedKey === `dep_${dep.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedKey === `dep_${dep.id}` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        <div className="lg:col-span-2 lg:text-right">
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                            Confirmations
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {dep.confirmations ?? 0} / {reqConf}
                          </span>
                        </div>
                      </div>

                      {/* Live Blockchain Verification Breakdown */}
                      {vr && (
                        <div
                          className={`rounded-xl border p-3 space-y-2 text-xs ${
                            vr.passed
                              ? 'border-[#00D68F]/40 bg-[#00D68F]/10'
                              : 'border-[#FBBF24]/40 bg-[#FBBF24]/10'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                              <ShieldCheck className={`w-4 h-4 ${vr.passed ? 'text-[#00D68F]' : 'text-[#FBBF24]'}`} />
                              <span>{vr.summary}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                              Checked {formatDateTime(vr.checkedAt)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 text-[11px]">
                            {[
                              ['TX Format', vr.checks.txHashFormatValid],
                              ['RPC/API Live', vr.checks.blockchainApiAvailable],
                              ['TX Exists', vr.checks.transactionExists],
                              ['Network Match', vr.checks.correctNetwork],
                              ['Address Match', vr.checks.correctReceivingAddress],
                              ['Token Contract', vr.checks.correctTokenContract],
                              ['Amount Verified', vr.checks.amountVerified],
                              ['Confirmations', vr.checks.confirmationsMet],
                              ['Screenshot', vr.checks.screenshotAttached],
                            ].map(([labelText, ok]) => (
                              <span
                                key={String(labelText)}
                                className={`inline-flex items-center gap-1 font-medium ${
                                  ok
                                    ? 'text-emerald-700 dark:text-[#00D68F]'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {ok ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : <XCircle className="w-3 h-3 shrink-0" />}
                                <span>{labelText}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {dep.rejectionReason && (
                        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                          Rejection Reason: {dep.rejectionReason}
                        </p>
                      )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setPreviewDeposit(dep)}
                          disabled={!hasShot}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-xs font-semibold text-slate-700 dark:text-white disabled:opacity-50"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#00D68F]" />
                          <span>{hasShot ? 'View Screenshot' : 'No Screenshot'}</span>
                        </button>

                        {pending && firebaseUser && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === dep.id}
                              onClick={() =>
                                runAction(
                                  dep.id,
                                  async () => {
                                    const res = await verifyDepositOnBlockchain(dep, appConfig, true);
                                    if (!res.passed) {
                                      throw new Error(res.summary);
                                    }
                                  },
                                  `Blockchain verified: ${dep.depositCode || dep.id} confirmed on-chain and ready for approval.`
                                )
                              }
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#00D68F]/50 bg-[#00D68F]/10 hover:bg-[#00D68F]/20 text-emerald-700 dark:text-[#00D68F] text-xs font-semibold disabled:opacity-60"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>{busyId === dep.id ? 'Checking...' : 'Verify on Blockchain'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === dep.id || !approveUnlocked}
                              title={
                                approveUnlocked
                                  ? 'Approve and credit verified on-chain amount to user Deposit Wallet'
                                  : 'Run Verify on Blockchain first and ensure all verification checks pass'
                              }
                              onClick={() =>
                                runAction(
                                  dep.id,
                                  async () => {
                                    const res = await adminApproveDeposit(dep.id, firebaseUser.uid, appConfig);
                                    return void res;
                                  },
                                  `Deposit ${dep.depositCode || dep.id} verified and credited to user Deposit Wallet.`
                                )
                              }
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] hover:opacity-95 text-white dark:text-[#080D18] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve Deposit</span>
                            </button>

                            <button
                              type="button"
                              disabled={busyId === dep.id}
                              onClick={() => {
                                setRejectDepTarget(dep);
                                setRejectDepCategory('Invalid Transaction Hash');
                                setRejectDepDetails('');
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject Deposit</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB: WITHDRAWALS */}
      {activeTab === 'withdrawals' && (
        <section className="space-y-4">
          {awaitingReviewWithdrawalsCount > 0 && (
            <div className="rounded-2xl border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-800 dark:text-[#FBBF24]">
                <Bell className="w-4 h-4 shrink-0" />
                <span>
                  Pending Withdrawal Requests: {awaitingReviewWithdrawalsCount} awaiting review
                </span>
              </div>
              <button
                type="button"
                onClick={() => setWdrStatusFilter('PENDING REVIEW')}
                className="text-xs font-semibold underline text-amber-800 dark:text-[#FBBF24]"
              >
                Show Pending Review Only
              </button>
            </div>
          )}

          {/* Withdrawal Analytics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Requests</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {allWithdrawals.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Pending Review</p>
              <p className="font-mono text-lg font-bold text-amber-600 dark:text-[#FBBF24] tabular-nums mt-0.5">
                {awaitingReviewWithdrawalsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Approved / In Flight</p>
              <p className="font-mono text-lg font-bold text-sky-600 dark:text-sky-400 tabular-nums mt-0.5">
                {approvedProcessingWithdrawalsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Completed</p>
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {completedWithdrawalsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Rejected / Failed</p>
              <p className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                {rejectedWithdrawalsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Completed Volume</p>
              <p className="font-mono text-lg font-bold text-emerald-600 dark:text-[#00D68F] tabular-nums mt-0.5">
                {formatCurrency(totalCompletedWithdrawalUsd)}
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Withdrawal Payout Queue
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                Showing {filteredWithdrawals.length} of {allWithdrawals.length}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="relative lg:col-span-5">
                <Search className="w-4 h-4 text-slate-400 dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={wdrSearch}
                  onChange={(e) => setWdrSearch(e.target.value)}
                  placeholder="Search Withdrawal ID, username, UID, address, or TX..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                />
              </div>
              <div className="lg:col-span-3">
                <select
                  value={wdrCryptoFilter}
                  onChange={(e) => setWdrCryptoFilter(e.target.value as 'ALL' | CryptoMethod)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                >
                  <option value="ALL">All Cryptocurrencies</option>
                  <option value="USDT BEP20">USDT BEP20</option>
                  <option value="Bitcoin BTC">Bitcoin (BTC)</option>
                  <option value="Litecoin LTC">Litecoin (LTC)</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <select
                  value={wdrStatusFilter}
                  onChange={(e) =>
                    setWdrStatusFilter(
                      e.target.value as
                        | 'ALL'
                        | 'PENDING REVIEW'
                        | 'APPROVED'
                        | 'PROCESSING'
                        | 'BROADCASTED'
                        | 'COMPLETED'
                        | 'FAILED'
                        | 'REJECTED'
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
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
              <div className="lg:col-span-2">
                <input
                  type="date"
                  value={wdrDateFilter}
                  onChange={(e) => setWdrDateFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-xs"
                />
              </div>
            </div>

            {filteredWithdrawals.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-[#94A3B8] py-10 text-center">
                No matching withdrawal requests found.
              </p>
            ) : (
              <div className="space-y-3.5">
                {filteredWithdrawals.map((wdr) => {
                  const u = usersMap[wdr.uid];
                  const userWallet = walletsMap[wdr.uid];
                  const statusLabel = getWithdrawalStatusLabel(wdr.status);
                  const awaitingReview = isWithdrawalAwaitingReviewStatus(wdr.status);
                  const completed = isWithdrawalCompletedStatus(wdr.status);
                  const failedOrRejected = isWithdrawalFailedOrRejectedStatus(wdr.status);
                  const network = wdr.network || getWithdrawalNetwork(wdr.method);
                  const networkFee = wdr.networkFee ?? 0;
                  const serviceFee = wdr.serviceFee ?? 0;
                  const totalDeducted = wdr.totalDeduction ?? wdr.amount;
                  const expectedReceived =
                    wdr.expectedReceivedAmount ??
                    Math.max(0, Number((totalDeducted - networkFee - serviceFee).toFixed(2)));
                  const reservedForUser = pendingReservedByUid[wdr.uid] ?? 0;

                  return (
                    <div
                      key={wdr.id}
                      className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 sm:p-5 space-y-3.5"
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <CryptoMethodLogo method={wdr.method} className="w-10 h-10 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] text-slate-900 dark:text-white">
                                {wdr.withdrawalCode || wdr.id}
                              </span>
                              <span className="font-semibold text-sm text-slate-900 dark:text-white">
                                {u?.fullName || wdr.username || 'Unknown User'}
                              </span>
                              <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                                UID: {u?.userId8 || wdr.userId8 || '--------'}
                              </span>
                              <span
                                className={`text-xs font-bold ${
                                  completed
                                    ? 'text-emerald-600 dark:text-[#00D68F]'
                                    : failedOrRejected
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : awaitingReview
                                    ? 'text-amber-600 dark:text-[#FBBF24]'
                                    : 'text-sky-600 dark:text-sky-400'
                                }`}
                              >
                                · {statusLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                              <span>
                                Network:{' '}
                                <strong className="text-slate-900 dark:text-white">
                                  {wdr.method} ({network})
                                </strong>
                              </span>
                              <span>
                                Earn Wallet Balance:{' '}
                                <strong className="font-mono text-emerald-600 dark:text-[#00D68F]">
                                  {formatCurrency(userWallet?.earnBalance ?? 0)}
                                </strong>
                              </span>
                              <span>
                                User Reserved Funds:{' '}
                                <strong className="font-mono text-amber-600 dark:text-[#FBBF24]">
                                  {formatCurrency(reservedForUser)}
                                </strong>
                              </span>
                              <span>Submitted: {formatDateTime(wdr.createdAt)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            Total Deducted
                          </p>
                          <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                            {formatCurrency(totalDeducted)}
                          </p>
                          <p className="font-mono text-xs font-semibold text-emerald-600 dark:text-[#00D68F] tabular-nums">
                            Est. Payout: {formatCurrency(expectedReceived)} (Fee {formatCurrency(networkFee + serviceFee)})
                          </p>
                        </div>
                      </div>

                      {/* Address & Payout Hash Row */}
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 text-xs bg-white dark:bg-[#111D30] rounded-xl border border-slate-200 dark:border-[#26364B] p-3">
                        <div className="lg:col-span-6 min-w-0">
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                            Receiving Wallet Address
                          </span>
                          <div className="flex items-center gap-2">
                            <code className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                              {wdr.walletAddress}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyText(`wdr_${wdr.id}`, wdr.walletAddress)}
                              className="shrink-0 inline-flex items-center gap-1 text-emerald-600 dark:text-[#00D68F] hover:underline"
                            >
                              {copiedKey === `wdr_${wdr.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedKey === `wdr_${wdr.id}` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="lg:col-span-6 min-w-0">
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] block">
                            On-Chain Payout Transaction Hash
                          </span>
                          {wdr.payoutTxRef ? (
                            <div className="flex items-center gap-2">
                              <code className="font-mono text-[11px] text-emerald-600 dark:text-[#00D68F] truncate">
                                {wdr.payoutTxRef}
                              </code>
                              <button
                                type="button"
                                onClick={() => copyText(`wdr_tx_${wdr.id}`, wdr.payoutTxRef || '')}
                                className="shrink-0 inline-flex items-center gap-1 text-emerald-600 dark:text-[#00D68F] hover:underline"
                              >
                                {copiedKey === `wdr_tx_${wdr.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedKey === `wdr_tx_${wdr.id}` ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                              {wdr.payoutProvider || 'Awaiting payout execution'}
                            </span>
                          )}
                        </div>
                      </div>

                      {wdr.blockchainVerified && (
                        <div className="rounded-xl bg-[#00D68F]/10 border border-[#00D68F]/30 px-3 py-2 text-xs text-emerald-700 dark:text-[#00D68F] flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>
                            Blockchain Verified on {network} ({wdr.confirmations ?? 0}/
                            {wdr.requiredConfirmations ?? 1} confirmations)
                          </span>
                        </div>
                      )}

                      {failedOrRejected && (wdr.rejectionReason || wdr.refunded) && (
                        <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                          <RotateCcw className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            {wdr.refunded && (
                              <span className="font-semibold block">
                                Refunded {formatCurrency(totalDeducted)} back to user&apos;s Earn Wallet.
                              </span>
                            )}
                            {wdr.rejectionReason && <span>Reason: {wdr.rejectionReason}</span>}
                          </div>
                        </div>
                      )}

                      {/* Action Buttons */}
                      {!completed && (!failedOrRejected || !wdr.refunded) && (
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          {(awaitingReview || wdr.status === 'FAILED') && (
                            <button
                              type="button"
                              disabled={busyId === wdr.id}
                              onClick={() => handleApproveWithdrawal(wdr)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/15 disabled:opacity-50 text-sky-700 dark:text-sky-300 text-xs font-semibold"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{busyId === wdr.id ? 'Processing...' : 'Approve & Execute Payout'}</span>
                            </button>
                          )}

                          {!failedOrRejected && (
                            <button
                              type="button"
                              disabled={busyId === wdr.id}
                              onClick={() => {
                                setCompleteWdrTarget(wdr);
                                setPayoutTxRef(wdr.payoutTxRef || '');
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] hover:opacity-95 disabled:opacity-50 text-white dark:text-[#080D18] text-xs font-bold"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Verify &amp; Mark Completed</span>
                            </button>
                          )}

                          {!wdr.refunded && (
                            <button
                              type="button"
                              disabled={busyId === wdr.id}
                              onClick={() => {
                                setRejectWdrTarget(wdr);
                                setRejectWdrReason('');
                              }}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject &amp; Refund</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB: USERS */}
      {activeTab === 'users' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              User Management
            </h2>
            <div className="relative min-w-[260px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by 8-digit ID, name, or email..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">8-Digit ID</th>
                  <th className="py-2 pr-3">User &amp; Email</th>
                  <th className="py-2 pr-3 text-right">Deposit Bal</th>
                  <th className="py-2 pr-3 text-right">Earn Bal</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredUsers.map((u) => {
                  const w = walletsMap[u.uid];
                  return (
                    <tr key={u.uid}>
                      <td className="py-3 pr-3 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {u.userId8}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{u.fullName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                        {u.deletionRequested && (
                          <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            Deletion Requested
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">
                        {formatCurrency(w?.depositBalance ?? 0)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(w?.earnBalance ?? 0)}
                      </td>
                      <td className="py-3 pr-3 text-xs font-medium capitalize">{u.status}</td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUser(u);
                            setEditUserName(u.fullName);
                            setEditUserStatus(u.status);
                            setAdjAmount('');
                            setAdjReason('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-emerald-500/50"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB: INVESTMENTS */}
      {activeTab === 'investments' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Plan Parameter Configuration
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {allPlans.map((plan) => (
                <PlanEditor
                  key={plan.id}
                  plan={plan}
                  onSave={(updated) =>
                    firebaseUser &&
                    runAction(
                      plan.id,
                      () => adminSaveInvestmentPlan(updated, firebaseUser.uid),
                      `Saved ${updated.name} parameters.`
                    )
                  }
                />
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              All User Investments ({allInvestments.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">Code / User</th>
                    <th className="py-2 pr-3">Plan</th>
                    <th className="py-2 pr-3 text-right">Principal</th>
                    <th className="py-2 pr-3 text-right">Credited Profit</th>
                    <th className="py-2 pr-3">Maturity</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {allInvestments.map((inv) => {
                    const u = usersMap[inv.uid];
                    return (
                      <tr key={inv.id}>
                        <td className="py-3 pr-3">
                          <p className="font-mono text-xs text-slate-700 dark:text-slate-300">
                            {inv.investmentCode}
                          </p>
                          <p className="text-xs text-slate-500">
                            {u?.fullName || inv.uid} ({u?.userId8 || '--------'})
                          </p>
                        </td>
                        <td className="py-3 pr-3 font-medium">{inv.planName}</td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums">
                          {formatCurrency(inv.amount)}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(inv.actualCreditedIncome)}
                        </td>
                        <td className="py-3 pr-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatShortDate(inv.maturityDate)}
                        </td>
                        <td className="py-3 pr-3 text-xs font-medium capitalize">{inv.status}</td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setCreditInv(inv);
                              setProfitAmount('');
                              setMarkInvCompleted(false);
                              setReturnPrincipal(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                          >
                            Credit / Update
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB: REFERRALS */}
      {activeTab === 'referrals' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Referral Network ({allReferrals.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Current bonus rate: {appConfig?.referralBonusPercent ?? 5}% on first qualifying deposit
              </p>
            </div>
            <input
              type="text"
              value={refSearch}
              onChange={(e) => setRefSearch(e.target.value)}
              placeholder="Search code or user..."
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Referrer</th>
                  <th className="py-2 pr-3">Referred User</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Total Reward Credited</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredReferrals.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-3 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                      {r.referralCode}
                    </td>
                    <td className="py-3 pr-3">
                      {usersMap[r.referrerUid]?.fullName || r.referrerUid}{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({usersMap[r.referrerUid]?.userId8 || '--------'})
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {usersMap[r.referredUid]?.fullName || r.referredUid}{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({usersMap[r.referredUid]?.userId8 || '--------'})
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs capitalize">{r.status}</td>
                    <td className="py-3 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(r.totalRewardEarned)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB: RANKS */}
      {activeTab === 'ranks' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Weekly Leaderboard Management ({weekId})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Snapshot rankings from verified weekly deposits and credited earn income.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busyId === 'recalc'}
                onClick={() =>
                  firebaseUser &&
                  runAction(
                    'recalc',
                    async () => {
                      await adminRecalculateWeeklyRankings(firebaseUser.uid);
                    },
                    `Weekly rankings recalculated for ${weekId}.`
                  )
                }
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-emerald-500/50"
              >
                Recalculate Snapshot
              </button>
              <button
                type="button"
                disabled={busyId === 'dist'}
                onClick={() =>
                  firebaseUser &&
                  runAction(
                    'dist',
                    async () => {
                      const paid = await adminDistributeWeeklyRewards(firebaseUser.uid);
                      if (paid === 0) {
                        throw new Error('No unpaid eligible top-10 ranked users to reward.');
                      }
                    },
                    `Weekly rewards distributed for ${weekId}.`
                  )
                }
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                Distribute Weekly Rewards
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3 text-right">Weekly Activity</th>
                  <th className="py-2 pr-3 text-right">Configured Reward</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {rankings.map((r) => {
                  const prof = publicProfiles[r.uid];
                  return (
                    <tr key={r.id}>
                      <td className="py-3 pr-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        #{r.rank}
                      </td>
                      <td className="py-3 pr-3">
                        {prof?.fullName || r.uid}{' '}
                        <span className="font-mono text-xs text-slate-500">
                          ({prof?.userId8 || '--------'})
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">
                        {formatCurrency(r.eligibleAmount)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">
                        ${r.rewardAmount.toFixed(2)}
                      </td>
                      <td className="py-3 text-right text-xs font-medium">
                        {r.rewardPaid ? 'Paid' : 'Pending'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB: SUPPORT TICKETS */}
      {activeTab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Support Queue ({supportTickets.length})
              </h2>
              <select
                value={supportFilter}
                onChange={(e) => setSupportFilter(e.target.value as 'ALL' | SupportTicketStatus)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Replied">Replied</option>
                <option value="Resolved">Resolved</option>
                <option value="Closed">Closed</option>
              </select>
            </div>

            {filteredSupportTickets.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No support tickets match filter.</p>
            ) : (
              <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                {filteredSupportTickets.map((tkt) => {
                  const selected = activeSupportTicket?.id === tkt.id;
                  return (
                    <button
                      key={tkt.id}
                      type="button"
                      onClick={() => setSelectedTicketId(tkt.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-1 ${
                        selected
                          ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {tkt.ticketCode} · {tkt.category}
                        </span>
                        <div className="flex items-center gap-2">
                          {tkt.unreadForAdmin > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                              {tkt.unreadForAdmin}
                            </span>
                          )}
                          <span className="font-semibold text-slate-600 dark:text-slate-300">{tkt.status}</span>
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {tkt.subject}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {tkt.userName} ({tkt.userEmail})
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] flex flex-col min-h-[460px] max-h-[580px]">
            {!activeSupportTicket ? (
              <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
                Select a support ticket to inspect conversation and reply.
              </div>
            ) : (
              <>
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                      {activeSupportTicket.ticketCode} · {activeSupportTicket.userName}
                    </p>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                      {activeSupportTicket.subject}
                    </h3>
                  </div>

                  <select
                    value={activeSupportTicket.status}
                    onChange={(e) => {
                      if (!firebaseUser) return;
                      const next = e.target.value as SupportTicketStatus;
                      runAction(
                        `tkt_${activeSupportTicket.id}`,
                        () =>
                          updateSupportTicketStatus({
                            ticketId: activeSupportTicket.id,
                            status: next,
                            actorRole: 'admin',
                            adminUid: firebaseUser.uid,
                          }),
                        `Ticket ${activeSupportTicket.ticketCode} marked ${next}.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs font-semibold"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Replied">Replied</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/60 dark:bg-[#080E1A]/60">
                  {ticketMessages.map((msg) => {
                    const isAdminMsg = msg.senderRole === 'admin';
                    return (
                      <div key={msg.id} className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm space-y-1 ${
                            isAdminMsg
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] opacity-80">
                            <span className="font-semibold">
                              {isAdminMsg ? 'Admin Support' : msg.senderName}
                            </span>
                            <span>{formatDateTime(msg.createdAt)}</span>
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.message}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!firebaseUser || !supportReply.trim()) return;
                    const msgText = supportReply;
                    setSupportReply('');
                    runAction(
                      `reply_${activeSupportTicket.id}`,
                      () =>
                        sendSupportMessage({
                          ticketId: activeSupportTicket.id,
                          ticketUid: activeSupportTicket.uid,
                          senderId: firebaseUser.uid,
                          senderRole: 'admin',
                          senderName: 'NVIDIA Support',
                          message: msgText,
                        }),
                      `Reply sent to ${activeSupportTicket.ticketCode}.`
                    );
                  }}
                  className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5"
                >
                  <input
                    type="text"
                    value={supportReply}
                    onChange={(e) => setSupportReply(e.target.value)}
                    placeholder="Write official support response..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busyId === `reply_${activeSupportTicket.id}` || !supportReply.trim()}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Reply</span>
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4 max-w-2xl">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Send Notification / Announcement
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!firebaseUser) return;
              const targets = notifTarget === 'ALL' ? users.map((u) => u.uid) : [notifTarget];
              runAction(
                'notify',
                async () => {
                  await adminSendNotification({
                    adminUid: firebaseUser.uid,
                    targetUids: targets,
                    title: notifTitle,
                    message: notifMessage,
                    category: 'announcement',
                  });
                  setNotifTitle('');
                  setNotifMessage('');
                },
                `Notification sent to ${targets.length} recipient(s).`
              );
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Recipient</label>
              <select
                value={notifTarget}
                onChange={(e) => setNotifTarget(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
              >
                <option value="ALL">All Users ({users.length})</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.fullName} (ID {u.userId8})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Title</label>
              <input
                type="text"
                required
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Platform announcement title"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Message</label>
              <textarea
                rows={4}
                required
                value={notifMessage}
                onChange={(e) => setNotifMessage(e.target.value)}
                placeholder="Write announcement details..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busyId === 'notify'}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              Send Announcement
            </button>
          </form>
        </section>
      )}

      {/* TAB: CONFIG */}
      {activeTab === 'config' && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-5 sm:p-6 space-y-6 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Deposit Configuration &amp; Platform Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Manage receiving wallet addresses, minimum deposits, confirmation thresholds, blockchain endpoints, and e-Wallet status.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCfgForm((prev) => ({
                  ...prev,
                  usdtBep20Address: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address,
                  btcAddress: OFFICIAL_DEPOSIT_DEFAULTS.btcAddress,
                  ltcAddress: OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress,
                  depositSettings: {
                    ...prev.depositSettings,
                    usdtBep20: {
                      ...prev.depositSettings.usdtBep20,
                      address: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address,
                      tokenContract: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Contract,
                    },
                    bitcoin: {
                      ...prev.depositSettings.bitcoin,
                      address: OFFICIAL_DEPOSIT_DEFAULTS.btcAddress,
                    },
                    litecoin: {
                      ...prev.depositSettings.litecoin,
                      address: OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress,
                    },
                  },
                }))
              }
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-xs font-semibold text-slate-700 dark:text-white hover:border-[#00D68F]/50"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#00D68F]" />
              <span>Restore Official Crypto Addresses</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!firebaseUser) return;
              const ds = cfgForm.depositSettings;
              const ws = cfgForm.withdrawalSettings;
              const minDep = Math.max(
                1,
                Math.min(ds.usdtBep20.minDeposit, ds.bitcoin.minDeposit, ds.litecoin.minDeposit)
              );
              const minWdr = Math.max(
                1,
                Math.min(
                  ws.usdtBep20.minWithdrawal,
                  ws.bitcoin.minWithdrawal,
                  ws.litecoin.minWithdrawal
                )
              );
              runAction(
                'cfg',
                () =>
                  adminSaveAppConfig(
                    {
                      ...cfgForm,
                      usdtBep20Address: ds.usdtBep20.address.trim(),
                      btcAddress: ds.bitcoin.address.trim(),
                      ltcAddress: ds.litecoin.address.trim(),
                      minDeposit: minDep,
                      minWithdrawal: minWdr,
                      depositSettings: {
                        ...ds,
                        usdtBep20: {
                          ...ds.usdtBep20,
                          address: ds.usdtBep20.address.trim(),
                          apiEndpoint: ds.usdtBep20.apiEndpoint.trim(),
                          tokenContract:
                            ds.usdtBep20.tokenContract?.trim() || OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Contract,
                        },
                        bitcoin: {
                          ...ds.bitcoin,
                          address: ds.bitcoin.address.trim(),
                          apiEndpoint: ds.bitcoin.apiEndpoint.trim(),
                        },
                        litecoin: {
                          ...ds.litecoin,
                          address: ds.litecoin.address.trim(),
                          apiEndpoint: ds.litecoin.apiEndpoint.trim(),
                        },
                      },
                      withdrawalSettings: {
                        usdtBep20: {
                          ...ws.usdtBep20,
                          payoutProvider: ws.usdtBep20.payoutProvider.trim() || 'BNB Smart Chain RPC',
                        },
                        bitcoin: {
                          ...ws.bitcoin,
                          payoutProvider: ws.bitcoin.payoutProvider.trim() || 'BTC Network Gateway',
                        },
                        litecoin: {
                          ...ws.litecoin,
                          payoutProvider: ws.litecoin.payoutProvider.trim() || 'LTC Network Gateway',
                        },
                        eWalletEnabled: ws.eWalletEnabled,
                      },
                    },
                    firebaseUser.uid
                  ),
                'Deposit, withdrawal, and platform configuration saved.'
              );
            }}
            className="space-y-6"
          >
            {/* USDT BEP20 Config */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CryptoMethodLogo method="USDT BEP20" className="w-8 h-8" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">USDT BEP20</h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">BNB Smart Chain</p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfgForm.depositSettings.usdtBep20.enabled}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: { ...cfgForm.depositSettings.usdtBep20, enabled: e.target.checked },
                        },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    USDT BEP20 Receiving Address
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgForm.depositSettings.usdtBep20.address}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        usdtBep20Address: e.target.value,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: { ...cfgForm.depositSettings.usdtBep20, address: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    Min Deposit ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={cfgForm.depositSettings.usdtBep20.minDeposit}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: { ...cfgForm.depositSettings.usdtBep20, minDeposit: Number(e.target.value) },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    Required Confirmations
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={cfgForm.depositSettings.usdtBep20.requiredConfirmations}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: {
                            ...cfgForm.depositSettings.usdtBep20,
                            requiredConfirmations: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    USDT Contract Address (BSC)
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgForm.depositSettings.usdtBep20.tokenContract || OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Contract}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: { ...cfgForm.depositSettings.usdtBep20, tokenContract: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    BSC RPC Endpoint (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={cfgForm.depositSettings.usdtBep20.apiEndpoint}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          usdtBep20: { ...cfgForm.depositSettings.usdtBep20, apiEndpoint: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Bitcoin & Litecoin Config */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Bitcoin */}
              <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CryptoMethodLogo method="Bitcoin BTC" className="w-8 h-8" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Bitcoin</h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">BTC Network</p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgForm.depositSettings.bitcoin.enabled}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            bitcoin: { ...cfgForm.depositSettings.bitcoin, enabled: e.target.checked },
                          },
                        })
                      }
                    />
                    <span>Enabled</span>
                  </label>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    BTC Receiving Address
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgForm.depositSettings.bitcoin.address}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        btcAddress: e.target.value,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          bitcoin: { ...cfgForm.depositSettings.bitcoin, address: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                      Min Deposit ($)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={cfgForm.depositSettings.bitcoin.minDeposit}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            bitcoin: { ...cfgForm.depositSettings.bitcoin, minDeposit: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                      Confirmations
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={cfgForm.depositSettings.bitcoin.requiredConfirmations}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            bitcoin: {
                              ...cfgForm.depositSettings.bitcoin,
                              requiredConfirmations: Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    BTC Blockchain API (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={cfgForm.depositSettings.bitcoin.apiEndpoint}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          bitcoin: { ...cfgForm.depositSettings.bitcoin, apiEndpoint: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
              </div>

              {/* Litecoin */}
              <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CryptoMethodLogo method="Litecoin LTC" className="w-8 h-8" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Litecoin</h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">LTC Network</p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgForm.depositSettings.litecoin.enabled}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            litecoin: { ...cfgForm.depositSettings.litecoin, enabled: e.target.checked },
                          },
                        })
                      }
                    />
                    <span>Enabled</span>
                  </label>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    LTC Receiving Address
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgForm.depositSettings.litecoin.address}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        ltcAddress: e.target.value,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          litecoin: { ...cfgForm.depositSettings.litecoin, address: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                      Min Deposit ($)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={cfgForm.depositSettings.litecoin.minDeposit}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            litecoin: { ...cfgForm.depositSettings.litecoin, minDeposit: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                      Confirmations
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={cfgForm.depositSettings.litecoin.requiredConfirmations}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            litecoin: {
                              ...cfgForm.depositSettings.litecoin,
                              requiredConfirmations: Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                    LTC Blockchain API (HTTPS)
                  </label>
                  <input
                    type="url"
                    required
                    value={cfgForm.depositSettings.litecoin.apiEndpoint}
                    onChange={(e) =>
                      setCfgForm({
                        ...cfgForm,
                        depositSettings: {
                          ...cfgForm.depositSettings,
                          litecoin: { ...cfgForm.depositSettings.litecoin, apiEndpoint: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* e-Wallet & Upload Settings */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgForm.depositSettings.eWalletEnabled}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          depositSettings: {
                            ...cfgForm.depositSettings,
                            eWalletEnabled: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>e-Wallet Digital Wallet Integration (Default Disabled)</span>
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Keep disabled until genuine external digital wallet integration is configured and tested.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                  Max Payment Screenshot Upload Size (MB)
                </label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={cfgForm.depositSettings.maxScreenshotSizeMb}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      depositSettings: {
                        ...cfgForm.depositSettings,
                        maxScreenshotSizeMb: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
            </div>

            {/* Withdrawal Configuration */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#26364B] space-y-4">
              <div>
                <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Withdrawal Configuration
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Configure enabled payout networks, min/max withdrawal limits, network fees, service fees, and payout providers.
                </p>
              </div>

              {(
                [
                  { key: 'usdtBep20', title: 'USDT BEP20', subtitle: 'BNB Smart Chain', method: 'USDT BEP20' as CryptoMethod },
                  { key: 'bitcoin', title: 'Bitcoin', subtitle: 'BTC Network', method: 'Bitcoin BTC' as CryptoMethod },
                  { key: 'litecoin', title: 'Litecoin', subtitle: 'LTC Network', method: 'Litecoin LTC' as CryptoMethod },
                ] as const
              ).map(({ key, title, subtitle, method }) => {
                const m = cfgForm.withdrawalSettings[key];
                const updateWdrMethod = (patch: Partial<typeof m>) =>
                  setCfgForm({
                    ...cfgForm,
                    withdrawalSettings: {
                      ...cfgForm.withdrawalSettings,
                      [key]: { ...m, ...patch },
                    },
                  });

                return (
                  <div
                    key={key}
                    className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <CryptoMethodLogo method={method} className="w-8 h-8" />
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">{subtitle}</p>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) => updateWdrMethod({ enabled: e.target.checked })}
                        />
                        <span>Enabled</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Min Withdrawal ($)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          value={m.minWithdrawal}
                          onChange={(e) => updateWdrMethod({ minWithdrawal: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Max Withdrawal ($)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          value={m.maxWithdrawal}
                          onChange={(e) => updateWdrMethod({ maxWithdrawal: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Network Fee ($)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={m.networkFee}
                          onChange={(e) => updateWdrMethod({ networkFee: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Service Fee ($)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={m.serviceFee}
                          onChange={(e) => updateWdrMethod({ serviceFee: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Required Confirmations
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={m.requiredConfirmations}
                          onChange={(e) => updateWdrMethod({ requiredConfirmations: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8] mb-1">
                          Payout Provider
                        </label>
                        <input
                          type="text"
                          value={m.payoutProvider}
                          onChange={(e) => updateWdrMethod({ payoutProvider: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] text-slate-900 dark:text-white font-mono text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="rounded-2xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D]/70 p-4 flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgForm.withdrawalSettings.eWalletEnabled}
                      onChange={(e) =>
                        setCfgForm({
                          ...cfgForm,
                          withdrawalSettings: {
                            ...cfgForm.withdrawalSettings,
                            eWalletEnabled: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>e-Wallet Withdrawals (Default Disabled / Coming Soon)</span>
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Remains locked with a Coming Soon badge until an external e-Wallet payout provider is configured.
                  </p>
                </div>
              </div>
            </div>

            {/* Reward Rules */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-[#26364B]">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Global Min Withdrawal ($)</label>
                <input
                  type="number"
                  min={1}
                  value={cfgForm.minWithdrawal}
                  onChange={(e) => setCfgForm({ ...cfgForm, minWithdrawal: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Referral Bonus (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={cfgForm.referralBonusPercent}
                  onChange={(e) => setCfgForm({ ...cfgForm, referralBonusPercent: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rank 1 Reward ($)</label>
                <input
                  type="number"
                  min={0}
                  value={cfgForm.rank1Reward}
                  onChange={(e) => setCfgForm({ ...cfgForm, rank1Reward: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rank 2 Reward ($)</label>
                <input
                  type="number"
                  min={0}
                  value={cfgForm.rank2Reward}
                  onChange={(e) => setCfgForm({ ...cfgForm, rank2Reward: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rank 3 Reward ($)</label>
                <input
                  type="number"
                  min={0}
                  value={cfgForm.rank3Reward}
                  onChange={(e) => setCfgForm({ ...cfgForm, rank3Reward: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rank 4–10 Reward ($)</label>
                <input
                  type="number"
                  min={0}
                  value={cfgForm.rank4To10Reward}
                  onChange={(e) => setCfgForm({ ...cfgForm, rank4To10Reward: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busyId === 'cfg'}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] hover:opacity-95 text-white dark:text-[#080D18] text-xs font-bold"
            >
              {busyId === 'cfg'
                ? 'Saving Configuration...'
                : 'Save Deposit, Withdrawal & Platform Configuration'}
            </button>
          </form>
        </section>
      )}

      {/* TAB: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Immutable Admin Audit Trail
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Previous</th>
                  <th className="py-2">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {adminLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {log.actionType}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600 dark:text-slate-300">{log.targetUid}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-500">{log.previousValue}</td>
                    <td className="py-2.5 font-mono text-slate-900 dark:text-white">{log.newValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* MODAL: SCREENSHOT PREVIEW */}
      {previewDeposit && (
        <div
          onClick={() => setPreviewDeposit(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            className="max-w-2xl w-full rounded-2xl border border-slate-200 dark:border-[#26364B] bg-white dark:bg-[#111D30] p-4 sm:p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center gap-3">
              <div>
                <span className="text-sm font-bold text-slate-900 dark:text-white block">
                  Payment Confirmation Screenshot · {previewDeposit.depositCode || previewDeposit.id}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                  {previewDeposit.method} · TXID: {previewDeposit.paymentTxId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDeposit(null)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-600 dark:text-[#94A3B8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <DepositScreenshotPreview deposit={previewDeposit} />
          </div>
        </div>
      )}

      {/* MODAL: REJECT DEPOSIT */}
      {rejectDepTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Reject Deposit Request
                </h3>
                <p className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                  {rejectDepTarget.depositCode || rejectDepTarget.id} · {rejectDepTarget.method}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Rejection Reason (Required)
              </label>
              <select
                value={rejectDepCategory}
                onChange={(e) => setRejectDepCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-sm"
              >
                <option value="Invalid Transaction Hash">Invalid Transaction Hash</option>
                <option value="Wrong Blockchain Network">Wrong Blockchain Network</option>
                <option value="Incorrect Receiving Address">Incorrect Receiving Address</option>
                <option value="Insufficient Deposit Amount">Insufficient Deposit Amount</option>
                <option value="Duplicate Transaction">Duplicate Transaction</option>
                <option value="Invalid Payment Proof">Invalid Payment Proof</option>
                <option value="Transaction Not Detected">Transaction Not Detected</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Additional Explanation {rejectDepCategory === 'Other' ? '(Required)' : '(Optional)'}
              </label>
              <textarea
                rows={3}
                value={rejectDepDetails}
                onChange={(e) => setRejectDepDetails(e.target.value)}
                placeholder="Provide clear context for the user..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-sm"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRejectDepTarget(null)}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectDepCategory === 'Other' && rejectDepDetails.trim().length < 3}
                onClick={() => {
                  if (!firebaseUser) return;
                  const target = rejectDepTarget;
                  const finalReason =
                    rejectDepCategory === 'Other'
                      ? rejectDepDetails.trim()
                      : rejectDepDetails.trim()
                      ? `${rejectDepCategory}: ${rejectDepDetails.trim()}`
                      : rejectDepCategory;
                  setRejectDepTarget(null);
                  runAction(
                    target.id,
                    () => adminRejectDeposit(target.id, firebaseUser.uid, finalReason),
                    `Deposit ${target.depositCode || target.id} marked FAILED.`
                  );
                }}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: VERIFY & COMPLETE WITHDRAWAL */}
      {completeWdrTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#00D68F] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Verify &amp; Complete Withdrawal
                </h3>
                <p className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                  {completeWdrTarget.withdrawalCode || completeWdrTarget.id} · {completeWdrTarget.method}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#19283D] border border-slate-200 dark:border-[#26364B] p-3 space-y-1 text-xs">
              <p className="text-slate-600 dark:text-[#94A3B8]">
                Recipient Address:
                <code className="block font-mono text-[11px] text-slate-900 dark:text-white break-all mt-0.5">
                  {completeWdrTarget.walletAddress}
                </code>
              </p>
              <p className="text-slate-600 dark:text-[#94A3B8]">
                Expected Payout:{' '}
                <strong className="font-mono text-emerald-600 dark:text-[#00D68F]">
                  {formatCurrency(
                    completeWdrTarget.expectedReceivedAmount ??
                      Math.max(
                        0,
                        (completeWdrTarget.totalDeduction ?? completeWdrTarget.amount) -
                          (completeWdrTarget.networkFee ?? 0) -
                          (completeWdrTarget.serviceFee ?? 0)
                      )
                  )}
                </strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                On-Chain Payout Transaction Hash (Required)
              </label>
              <input
                type="text"
                value={payoutTxRef}
                onChange={(e) => setPayoutTxRef(e.target.value)}
                placeholder="Enter genuine on-chain payout TXID..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white font-mono text-xs"
              />
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1">
                Verified directly on the {completeWdrTarget.network || getWithdrawalNetwork(completeWdrTarget.method)} blockchain against the recipient address before marking COMPLETED.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setCompleteWdrTarget(null)}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={payoutTxRef.trim().length < 16}
                onClick={() => {
                  if (!firebaseUser) return;
                  const target = completeWdrTarget;
                  const refTx = payoutTxRef.trim();
                  setCompleteWdrTarget(null);
                  runAction(
                    target.id,
                    async () => {
                      const res = await adminCompleteWithdrawal(target.id, firebaseUser.uid, refTx);
                      if (!res.passed) {
                        throw new Error(res.summary);
                      }
                    },
                    `Withdrawal ${target.withdrawalCode || target.id} verified on-chain and marked COMPLETED.`
                  );
                }}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00D68F] disabled:opacity-50 text-white dark:text-[#080D18] text-xs font-bold"
              >
                Verify &amp; Complete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REJECT WITHDRAWAL */}
      {rejectWdrTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#111D30] border border-slate-200 dark:border-[#26364B] p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Reject &amp; Refund Withdrawal
                </h3>
                <p className="font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                  {rejectWdrTarget.withdrawalCode || rejectWdrTarget.id} · Refund{' '}
                  {formatCurrency(rejectWdrTarget.totalDeduction ?? rejectWdrTarget.amount)} to Earn Wallet
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Rejection Reason (Required)
              </label>
              <textarea
                rows={3}
                value={rejectWdrReason}
                onChange={(e) => setRejectWdrReason(e.target.value)}
                placeholder="Explain why this withdrawal was rejected..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] bg-slate-50 dark:bg-[#19283D] text-slate-900 dark:text-white text-sm"
              />
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1">
                Reserved funds will be returned once to the user&apos;s Earn Wallet and cannot be refunded twice.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRejectWdrTarget(null)}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl border border-slate-200 dark:border-[#26364B] text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectWdrReason.trim().length < 3}
                onClick={() => {
                  if (!firebaseUser) return;
                  const target = rejectWdrTarget;
                  const cleanReason = rejectWdrReason.trim();
                  setRejectWdrTarget(null);
                  runAction(
                    target.id,
                    () => adminRejectWithdrawal(target.id, firebaseUser.uid, cleanReason),
                    `Withdrawal ${target.withdrawalCode || target.id} rejected and reserved funds refunded to Earn Wallet.`
                  );
                }}
                className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                Confirm Reject &amp; Refund
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MANAGE USER */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-2xl w-full rounded-2xl bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{selectedUser.fullName}</h3>
                <p className="font-mono text-xs text-slate-500">ID {selectedUser.userId8} · {selectedUser.email}</p>
              </div>
              <button type="button" onClick={() => setSelectedUser(null)} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Close
              </button>
            </div>

            {deletionRequests[selectedUser.uid] && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Account Deletion Request ({deletionRequests[selectedUser.uid].status})
                  </span>
                  <div className="flex items-center gap-2">
                    {(['reviewed', 'completed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          firebaseUser &&
                          runAction(
                            `del_${selectedUser.uid}`,
                            () => adminUpdateDeletionRequestStatus(selectedUser.uid, firebaseUser.uid, st),
                            `Deletion request marked ${st}.`
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-amber-500/30 text-[11px] font-semibold capitalize text-amber-700 dark:text-amber-300"
                      >
                        Mark {st}
                      </button>
                    ))}
                  </div>
                </div>
                {deletionRequests[selectedUser.uid].reason && (
                  <p className="text-slate-700 dark:text-slate-300">
                    Reason: {deletionRequests[selectedUser.uid].reason}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Edit Name &amp; Status</p>
                <input
                  type="text"
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                />
                <select
                  value={editUserStatus}
                  onChange={(e) => setEditUserStatus(e.target.value as 'active' | 'suspended')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!firebaseUser) return;
                    runAction(
                      selectedUser.uid,
                      () =>
                        adminUpdateUserAccount({
                          targetUid: selectedUser.uid,
                          adminUid: firebaseUser.uid,
                          fullName: editUserName,
                          status: editUserStatus,
                        }),
                      'User profile updated.'
                    );
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                >
                  Save User Details
                </button>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Wallet Adjustment (Audited)</p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={adjField}
                    onChange={(e) => setAdjField(e.target.value as 'depositBalance' | 'earnBalance')}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
                  >
                    <option value="depositBalance">Deposit Wallet</option>
                    <option value="earnBalance">Earn Wallet</option>
                  </select>
                  <select
                    value={adjOp}
                    onChange={(e) => setAdjOp(e.target.value as 'credit' | 'debit')}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
                  >
                    <option value="credit">Credit (+)</option>
                    <option value="debit">Debit (-)</option>
                  </select>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  placeholder="Amount USD"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-xs"
                />
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Adjustment reason"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!firebaseUser) return;
                    const amt = Number.parseFloat(adjAmount);
                    runAction(
                      `adj_${selectedUser.uid}`,
                      () =>
                        adminAdjustUserBalance({
                          targetUid: selectedUser.uid,
                          adminUid: firebaseUser.uid,
                          walletField: adjField,
                          operation: adjOp,
                          amount: amt,
                          reason: adjReason || 'Administrative adjustment',
                        }),
                      'Wallet balance adjusted.'
                    );
                  }}
                  className="w-full py-2 rounded-xl border border-emerald-600 text-emerald-600 dark:text-emerald-400 text-xs font-semibold"
                >
                  Apply Adjustment
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold">Recent User Transactions</p>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {allTransactions
                  .filter((t) => t.uid === selectedUser.uid)
                  .slice(0, 15)
                  .map((t) => (
                    <div key={t.id} className="py-2 flex justify-between gap-2">
                      <span>
                        {t.type} · {t.txCode} ({t.status})
                      </span>
                      <span className="font-mono font-semibold">{formatCurrency(t.amount)}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREDIT INVESTMENT PROFIT / COMPLETE */}
      {creditInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Credit Verified Return · {creditInv.investmentCode}
            </h3>
            <p className="text-xs text-slate-500">
              Principal: {formatCurrency(creditInv.amount)} · Credited so far: {formatCurrency(creditInv.actualCreditedIncome)}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Actual Verified Profit to Credit (USD)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={profitAmount}
                onChange={(e) => setProfitAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={markInvCompleted}
                onChange={(e) => setMarkInvCompleted(e.target.checked)}
              />
              <span>Mark investment position as Completed</span>
            </label>
            {markInvCompleted && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={returnPrincipal}
                  onChange={(e) => setReturnPrincipal(e.target.checked)}
                />
                <span>Return principal ({formatCurrency(creditInv.amount)}) to Deposit Wallet</span>
              </label>
            )}
            <div className="flex gap-3">
              <button type="button" onClick={() => setCreditInv(null)} className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!firebaseUser) return;
                  const target = creditInv;
                  const amt = Number.parseFloat(profitAmount || '0');
                  setCreditInv(null);
                  runAction(
                    target.id,
                    () =>
                      adminCreditInvestmentProfit({
                        investmentId: target.id,
                        adminUid: firebaseUser.uid,
                        profitAmount: amt,
                        markCompleted: markInvCompleted,
                        returnPrincipalToDeposit: returnPrincipal,
                      }),
                    `Updated investment ${target.investmentCode}.`
                  );
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
              >
                Confirm Credit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const PlanEditor: React.FC<{
  plan: InvestmentPlan;
  onSave: (updated: Omit<InvestmentPlan, 'updatedAt'>) => void;
}> = ({ plan, onSave }) => {
  const [minAmount, setMinAmount] = useState(plan.minAmount);
  const [holdDays, setHoldDays] = useState(plan.holdDays);
  const [advertisedDailyRate, setAdvertisedDailyRate] = useState(plan.advertisedDailyRate);
  const [active, setActive] = useState(plan.active);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm text-slate-900 dark:text-white">{plan.name}</h3>
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>Active</span>
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="block text-[11px] text-slate-500">Min ($)</label>
          <input
            type="number"
            min={1}
            value={minAmount}
            onChange={(e) => setMinAmount(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500">Hold Days</label>
          <input
            type="number"
            min={1}
            value={holdDays}
            onChange={(e) => setHoldDays(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500">Daily Rate %</label>
          <input
            type="number"
            step="0.5"
            min={0.1}
            value={advertisedDailyRate}
            onChange={(e) => setAdvertisedDailyRate(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-slate-900 dark:text-white font-mono text-xs"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() =>
          onSave({
            id: plan.id,
            code: plan.code,
            name: plan.name,
            minAmount,
            holdDays,
            advertisedDailyRate,
            principalLocked: plan.principalLocked,
            feePercent: plan.feePercent,
            riskDisclosure: plan.riskDisclosure,
            active,
          })
        }
        className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
      >
        Save {plan.name}
      </button>
    </div>
  );
};
