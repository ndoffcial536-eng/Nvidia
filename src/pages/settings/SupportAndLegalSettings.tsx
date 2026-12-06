import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Headphones,
  Info,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { NvidiaLogo } from '../../components/NvidiaLogo';
import { useApp } from '../../context/AppContext';
import { db, googleProvider, handleFirestoreError, OperationType } from '../../firebase';
import {
  createSupportTicket,
  markSupportTicketRead,
  sendSupportMessage,
  submitAccountDeletionRequest,
  updateSupportTicketStatus,
  updateUserPreferences,
  updateUserProfileDetails,
} from '../../services/nvidiaDb';
import type { SupportMessage, SupportTicketCategory } from '../../types';
import { formatDateTime, toDate } from '../../utils/format';

const SUPPORT_EMAIL = 'support@nvidia-assets.example';
const TICKET_CATEGORIES: SupportTicketCategory[] = [
  'General',
  'Deposit',
  'Withdrawal',
  'Investment',
  'Security',
  'Account',
];

export const CustomerSupportSection: React.FC = () => {
  const { firebaseUser, userProfile, supportTickets, t } = useApp();
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [category, setCategory] = useState<SupportTicketCategory>('General');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const [allMyMessages, setAllMyMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const uid = firebaseUser?.uid || null;

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(
      query(collection(db, 'supportMessages'), where('ticketUid', '==', uid), limit(300)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as SupportMessage);
        rows.sort((a, b) => (toDate(a.createdAt)?.getTime() || 0) - (toDate(b.createdAt)?.getTime() || 0));
        setAllMyMessages(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'supportMessages')
    );
    return unsub;
  }, [uid]);

  const filteredTickets = useMemo(() => {
    if (filter === 'open') {
      return supportTickets.filter((tkt) => tkt.status === 'Open' || tkt.status === 'In Progress' || tkt.status === 'Replied');
    }
    if (filter === 'closed') {
      return supportTickets.filter((tkt) => tkt.status === 'Resolved' || tkt.status === 'Closed');
    }
    return supportTickets;
  }, [supportTickets, filter]);

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      return supportTickets.find((tkt) => tkt.id === selectedTicketId) || null;
    }
    return filteredTickets[0] || supportTickets[0] || null;
  }, [selectedTicketId, supportTickets, filteredTickets]);

  const activeMessages = useMemo(() => {
    if (!activeTicket) return [];
    return allMyMessages.filter((m) => m.ticketId === activeTicket.id);
  }, [allMyMessages, activeTicket]);

  // Mark incoming admin replies read when user views the ticket
  useEffect(() => {
    if (!activeTicket) return;
    const hasUnread = activeTicket.unreadForUser > 0 || activeMessages.some((m) => m.senderRole === 'admin' && !m.readStatus);
    if (hasUnread) {
      markSupportTicketRead(activeTicket.id, 'user', activeMessages).catch(() => {});
    }
  }, [activeTicket, activeMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userProfile) return;
    setError(null);
    setSuccess(null);
    setCreating(true);
    try {
      const id = await createSupportTicket({
        uid: firebaseUser.uid,
        userName: userProfile.fullName,
        userEmail: userProfile.email || firebaseUser.email || '',
        category,
        subject,
        description,
      });
      setSubject('');
      setDescription('');
      setShowCreateForm(false);
      setFilter('open');
      setSelectedTicketId(id);
      setSuccess('Support ticket created and queued for our support specialists.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support ticket.');
    } finally {
      setCreating(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userProfile || !activeTicket || !replyText.trim()) return;
    setError(null);
    setSendingReply(true);
    try {
      await sendSupportMessage({
        ticketId: activeTicket.id,
        ticketUid: activeTicket.uid,
        senderId: firebaseUser.uid,
        senderRole: 'user',
        senderName: userProfile.fullName,
        message: replyText,
      });
      setReplyText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!activeTicket) return;
    setStatusBusy(true);
    setError(null);
    try {
      const nextStatus = activeTicket.status === 'Closed' || activeTicket.status === 'Resolved' ? 'Open' : 'Closed';
      await updateSupportTicketStatus({
        ticketId: activeTicket.id,
        status: nextStatus,
        actorRole: 'user',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update ticket status.');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {t.settings.supportPage.title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.settings.supportPage.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`NVIDIA Support (User ID: ${userProfile?.userId8 || ''})`)}`}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 whitespace-nowrap"
          >
            <Mail className="w-4 h-4 text-emerald-500" />
            <span>{t.settings.supportPage.emailSupport}</span>
          </a>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t.settings.supportPage.newTicket}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateTicket}
          className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4"
        >
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t.settings.supportPage.newTicket}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.settings.supportPage.category}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.settings.supportPage.subject}
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of your question"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.settings.supportPage.description}
            </label>
            <textarea
              rows={4}
              required
              minLength={5}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include any transaction ID, investment code, or details..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={creating}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {creating ? t.common.loading : t.settings.supportPage.submitTicket}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
          </div>
        </form>
      )}

      {/* Tickets & Live Chat Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Ticket List */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-1.5">
            {(['open', 'closed', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition-colors ${
                  filter === tab
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-[#080E1A] text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'open'
                  ? t.settings.supportPage.openTickets
                  : tab === 'closed'
                  ? t.settings.supportPage.closedTickets
                  : 'All'}
              </button>
            ))}
          </div>

          {filteredTickets.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Headphones className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No support tickets</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a ticket to start a real-time support conversation.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {filteredTickets.map((tkt) => {
                const selected = activeTicket?.id === tkt.id;
                return (
                  <button
                    key={tkt.id}
                    type="button"
                    onClick={() => setSelectedTicketId(tkt.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-1.5 ${
                      selected
                        ? 'border-emerald-500 bg-emerald-500/5 dark:bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080E1A] hover:border-emerald-500/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {tkt.ticketCode} · {tkt.category}
                      </span>
                      <div className="flex items-center gap-2">
                        {tkt.unreadForUser > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                            {tkt.unreadForUser}
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-semibold ${
                            tkt.status === 'Closed' || tkt.status === 'Resolved'
                              ? 'text-slate-500 dark:text-slate-400'
                              : tkt.status === 'Replied'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {tkt.status}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {tkt.subject}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Updated {formatDateTime(tkt.lastMessageAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Chat Pane */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] flex flex-col min-h-[440px] max-h-[560px]">
          {!activeTicket ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Select or create a support ticket
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Messages synchronize live with NVIDIA administrators and appear in your notifications.
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {activeTicket.ticketCode}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {activeTicket.status}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                    {activeTicket.subject}
                  </h3>
                </div>

                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={handleToggleStatus}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
                >
                  {activeTicket.status === 'Closed' || activeTicket.status === 'Resolved'
                    ? 'Reopen Ticket'
                    : 'Close Ticket'}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/60 dark:bg-[#080E1A]/60">
                {activeMessages.map((msg) => {
                  const isMine = msg.senderRole === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm space-y-1 ${
                          isMine
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-[#0D1526] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 text-[11px] opacity-80">
                          <span className="font-semibold">
                            {isMine ? 'You' : `${msg.senderName} (Support)`}
                          </span>
                          <span>{formatDateTime(msg.createdAt)}</span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.message}</p>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a message to support..."
                  maxLength={2000}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.settings.supportPage.sendMessage}</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export const PrivacySettingsSection: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    wallet,
    preferences,
    savedWallets,
    deposits,
    withdrawals,
    investments,
    transactions,
    referrals,
    supportTickets,
    navigateToSettings,
    t,
  } = useApp();

  const [policyTab, setPolicyTab] = useState<'privacy' | 'terms' | 'data'>('privacy');
  const [savingVisibility, setSavingVisibility] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteWord, setDeleteWord] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const profileVisible = preferences?.profileVisible ?? userProfile?.profileVisible ?? true;
  const hasPasswordProvider = firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const handleToggleVisibility = async () => {
    if (!firebaseUser || !userProfile) return;
    setSavingVisibility(true);
    setError(null);
    try {
      const next = !profileVisible;
      await Promise.all([
        updateUserPreferences(firebaseUser.uid, { profileVisible: next }),
        updateUserProfileDetails(firebaseUser.uid, {
          fullName: userProfile.fullName,
          profileVisible: next,
        }),
      ]);
      setSuccess(`Account visibility set to ${next ? 'Visible' : 'Private'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update visibility setting.');
    } finally {
      setSavingVisibility(false);
    }
  };

  const handleDownloadAccountData = () => {
    if (!userProfile) return;
    // Strict security boundary: export only user-owned records, NEVER credentials or 2FA secrets
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      platform: 'NVIDIA',
      profile: {
        userId8: userProfile.userId8,
        fullName: userProfile.fullName,
        username: userProfile.username || null,
        email: userProfile.email,
        phone: userProfile.phone || null,
        country: userProfile.country || null,
        referralCode: userProfile.referralCode,
        status: userProfile.status,
        profileVisible,
        createdAt: toDate(userProfile.createdAt)?.toISOString() || null,
      },
      preferences: preferences
        ? {
            theme: preferences.theme,
            language: preferences.language,
            notificationsEnabled: preferences.notificationsEnabled,
            hideBalances: preferences.hideBalances,
            notificationCategories: preferences.notificationCategories || null,
          }
        : null,
      wallet: wallet
        ? {
            depositBalance: wallet.depositBalance,
            earnBalance: wallet.earnBalance,
            activeInvestment: wallet.activeInvestment,
            completedInvestment: wallet.completedInvestment,
            totalDeposited: wallet.totalDeposited,
            totalWithdrawn: wallet.totalWithdrawn,
            totalInvested: wallet.totalInvested,
            totalInvestmentIncome: wallet.totalInvestmentIncome,
            totalReferralEarnings: wallet.totalReferralEarnings,
            totalWeeklyRewards: wallet.totalWeeklyRewards,
          }
        : null,
      savedWallets: savedWallets.map((w) => ({
        currency: w.currency,
        network: w.network,
        label: w.label || null,
        walletAddress: w.walletAddress,
      })),
      depositsCount: deposits.length,
      withdrawalsCount: withdrawals.length,
      investmentsCount: investments.length,
      transactionsCount: transactions.length,
      referralsCount: referrals.length,
      supportTicketsCount: supportTickets.length,
      transactions: transactions.map((tx) => ({
        txCode: tx.txCode,
        type: tx.type,
        amount: tx.amount,
        currency: tx.currency,
        status: tx.status,
        description: tx.description,
        createdAt: toDate(tx.createdAt)?.toISOString() || null,
      })),
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nvidia-account-${userProfile.userId8}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setSuccess('Account data export downloaded.');
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userProfile) return;
    setError(null);
    if (!deleteAck || deleteWord.trim().toUpperCase() !== 'DELETE') {
      setError('Please confirm checkbox and type DELETE to proceed.');
      return;
    }

    setDeleting(true);
    try {
      if (hasPasswordProvider) {
        if (!deletePassword) {
          throw new Error(t.errors.reauthRequired);
        }
        const cred = EmailAuthProvider.credential(
          firebaseUser.email || userProfile.email,
          deletePassword
        );
        await reauthenticateWithCredential(firebaseUser, cred);
      } else {
        await reauthenticateWithPopup(firebaseUser, googleProvider);
      }

      await submitAccountDeletionRequest({
        uid: firebaseUser.uid,
        userId8: userProfile.userId8,
        email: userProfile.email || firebaseUser.email || '',
        reason: deleteReason,
      });

      setDeleteOpen(false);
      setDeleteReason('');
      setDeletePassword('');
      setDeleteWord('');
      setDeleteAck(false);
      setSuccess('Account deletion request logged and flagged for compliance review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit deletion request.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.privacyPage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.privacyPage.subtitle}
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {userProfile?.deletionRequested && (
        <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-xs sm:text-sm">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Account Deletion Request Pending</p>
            <p className="mt-0.5">
              Your account is marked for deletion review. Financial audit history is retained as required by compliance rules until processed.
            </p>
          </div>
        </div>
      )}

      {/* Privacy Controls */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Eye className="w-4 h-4 text-emerald-500 mt-1 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.settings.privacyPage.visibility}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.settings.privacyPage.visibilityDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={profileVisible}
            disabled={savingVisibility}
            onClick={handleToggleVisibility}
            className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
              profileVisible ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                profileVisible ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-4 h-4 text-emerald-500 mt-1 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Session &amp; Device Access Control
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect active browsers and revoke device sessions remotely.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigateToSettings('security')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
          >
            <span>Manage Sessions</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Download className="w-4 h-4 text-emerald-500 mt-1 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {t.settings.privacyPage.downloadData}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Export your profile, wallet balances, saved addresses, and transaction ledger as JSON (excludes passwords &amp; 2FA secrets).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadAccountData}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Trash2 className="w-4 h-4 text-rose-500 mt-1 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                {t.settings.privacyPage.deleteAccount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Submit a verified deletion request after re-authenticating your credentials.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(userProfile?.deletionRequested)}
            onClick={() => setDeleteOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 text-rose-600 dark:text-rose-400 text-xs font-semibold whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{userProfile?.deletionRequested ? 'Request Submitted' : 'Request Deletion'}</span>
          </button>
        </div>
      </section>

      {/* Policy Viewer */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'privacy', label: t.settings.privacyPage.privacyPolicy },
            { id: 'terms', label: t.settings.privacyPage.terms },
            { id: 'data', label: t.settings.privacyPage.dataUsage },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPolicyTab(item.id as 'privacy' | 'terms' | 'data')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                policyTab === item.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-[#080E1A] text-slate-600 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
          {policyTab === 'privacy' && (
            <>
              <p className="font-semibold text-slate-900 dark:text-white">NVIDIA Privacy Policy</p>
              <p>
                We store only verified account details required to operate your digital asset ledger, authenticate sessions, enforce withdrawal ownership checks, and resolve support tickets. Saved withdrawal wallet addresses and 2FA secrets are strictly isolated to your authenticated UID and are never shared with other users or third-party data brokers.
              </p>
            </>
          )}
          {policyTab === 'terms' && (
            <>
              <p className="font-semibold text-slate-900 dark:text-white">Terms &amp; Conditions</p>
              <p>
                Digital asset investments carry market risk. Advertised investment plan parameters do not constitute guaranteed yields, and withdrawals are executed solely from verified Earn Wallet balances. Users must safeguard login credentials, 2FA secrets, and payout destination addresses.
              </p>
            </>
          )}
          {policyTab === 'data' && (
            <>
              <p className="font-semibold text-slate-900 dark:text-white">Data Usage Information</p>
              <p>
                Session metadata (device type, browser, OS, and timestamp) is collected purely to power security alerts and multi-device session revocation. Transaction and deposit audit records remain immutable to preserve financial ledger integrity.
              </p>
            </>
          )}
        </div>
      </section>

      {/* Account Deletion Modal */}
      {deleteOpen && (
        <div
          onClick={() => setDeleteOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRequestDeletion}
            className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.settings.privacyPage.deleteAccount}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This submits a formal deletion request for User ID <span className="font-mono font-bold">{userProfile?.userId8}</span>. Active financial balances should be withdrawn before closure.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason (Optional)
              </label>
              <textarea
                rows={2}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Tell us why you are closing your account..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
              />
            </div>

            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Current Password (Required for security confirmation)
                </label>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Type <span className="font-mono font-bold text-rose-500">DELETE</span> to confirm
              </label>
              <input
                type="text"
                required
                value={deleteWord}
                onChange={(e) => setDeleteWord(e.target.value)}
                placeholder="DELETE"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080E1A] text-slate-900 dark:text-white font-mono text-xs"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteAck}
                onChange={(e) => setDeleteAck(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>I confirm I want to submit an account deletion request for this NVIDIA account.</span>
            </label>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={deleting}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {deleting ? t.common.loading : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const AboutNvidiaSection: React.FC = () => {
  const { navigateToSettings, t } = useApp();
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          {t.settings.aboutPage.title}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t.settings.aboutPage.subtitle}
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="space-y-2">
            <NvidiaLogo />
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg">
              NVIDIA is an original cryptocurrency portfolio, deposit, payout, and investment ledger platform engineered with real-time market data and strict database integrity. Independent digital finance application; not affiliated with NVIDIA Corporation.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Version 1.4.0
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.aboutPage.appName}</p>
            <p className="font-display font-bold text-slate-900 dark:text-white">NVIDIA</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.aboutPage.version}</p>
            <p className="font-mono font-semibold text-slate-900 dark:text-white">v1.4.0 (Production Ledger)</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.aboutPage.developer}</p>
            <p className="font-semibold text-slate-900 dark:text-white">NVIDIA Fintech Engineering</p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.settings.aboutPage.supportContact}</p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              <button
                type="button"
                onClick={() => navigateToSettings('support')}
                className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-500"
              >
                Open Live Chat →
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setLegalDoc(legalDoc === 'privacy' ? null : 'privacy')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t.settings.privacyPage.privacyPolicy}</span>
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc(legalDoc === 'terms' ? null : 'terms')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500/40"
          >
            <Info className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t.settings.privacyPage.terms}</span>
          </button>
        </div>

        {legalDoc && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#080E1A] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {legalDoc === 'privacy'
              ? 'NVIDIA Privacy Policy: User account metadata, payout wallets, security sessions, and support threads are encrypted in transit and access-controlled strictly to the authenticated account owner and authorized compliance staff where required.'
              : 'NVIDIA Terms & Conditions: All cryptocurrency transfers and investment plan allocations are verified on ledger records. Users are responsible for confirming destination wallet network accuracy (USDT BEP20, BTC, LTC) before withdrawal submission.'}
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
          © {new Date().getFullYear()} NVIDIA Digital Asset Platform. All rights reserved.
        </p>
      </section>
    </div>
  );
};
