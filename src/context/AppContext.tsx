import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { getTranslations, type TranslationDict } from '../i18n/translations';
import {
  ADMIN_PRIMARY_EMAIL,
  ensurePlatformDefaults,
  fetchPublicProfilesByUids,
  getMyTotpSecret,
  recordCurrentSessionAndSecurity,
  updateUserPreferences,
} from '../services/nvidiaDb';
import {
  DEFAULT_NOTIFICATION_CATEGORIES,
  type AppConfig,
  type AppNotification,
  type AppPage,
  type DepositRequest,
  type Investment,
  type InvestmentPlan,
  type LanguageCode,
  type MarketTicker,
  type NotificationCategoryPrefs,
  type PublicProfile,
  type RankingEntry,
  type ReferralRecord,
  type ResolvedTheme,
  type SettingsSection,
  type SupportTicket,
  type ThemeMode,
  type Transaction,
  type UserPreference,
  type UserProfile,
  type UserSavedWallet,
  type UserSecurity,
  type UserSession,
  type Wallet,
  type WithdrawalRequest,
} from '../types';
import { getCurrentWeekWindow, toDate } from '../utils/format';
import { getOrCreateLocalSessionId, verifyTotpCode } from '../utils/security';

const THEME_STORAGE_KEY = 'nvidia_theme_mode';
const LANG_STORAGE_KEY = 'nvidia_lang_code';

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  wallet: Wallet | null;
  preferences: UserPreference | null;
  appConfig: AppConfig | null;
  plans: InvestmentPlan[];
  investments: Investment[];
  transactions: Transaction[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  referrals: ReferralRecord[];
  notifications: AppNotification[];
  visibleNotifications: AppNotification[];
  rankings: RankingEntry[];
  publicProfiles: Record<string, PublicProfile>;
  savedWallets: UserSavedWallet[];
  userSecurity: UserSecurity | null;
  userSessions: UserSession[];
  localSessionId: string;
  supportTickets: SupportTicket[];
  unreadSupportCount: number;
  marketTickers: MarketTicker[];
  marketLoading: boolean;
  marketError: string | null;
  refreshMarket: () => Promise<void>;
  isAdmin: boolean;
  theme: ResolvedTheme;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  toggleTheme: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  t: TranslationDict;
  hideBalances: boolean;
  toggleHideBalances: () => Promise<void>;
  currentPage: AppPage;
  navigate: (page: AppPage) => void;
  settingsSection: SettingsSection;
  setSettingsSection: (section: SettingsSection) => void;
  navigateToSettings: (section?: SettingsSection) => void;
  logout: () => Promise<void>;
  unreadNotifications: number;
  needsOnboarding: boolean;
  profileLoading: boolean;
  twoFactorRequired: boolean;
  verifyTwoFactorSession: (code: string) => Promise<boolean>;
  markTwoFactorVerifiedLocal: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function sortByDateDesc<T extends { createdAt?: unknown; updatedAt?: unknown; lastMessageAt?: unknown }>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    const da = toDate((a.lastMessageAt || a.createdAt || a.updatedAt) as never)?.getTime() || 0;
    const dbTime = toDate((b.lastMessageAt || b.createdAt || b.updatedAt) as never)?.getTime() || 0;
    return dbTime - da;
  });
}

function readStoredTheme(): ThemeMode {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'light' || val === 'system') return val;
  } catch {
    // Ignore storage restriction
  }
  return 'dark';
}

function readStoredLanguage(): LanguageCode {
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (val === 'en' || val === 'ne') return val;
  } catch {
    // Ignore storage restriction
  }
  return 'en';
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function isNotificationEnabledForPrefs(
  notif: AppNotification,
  preferences: UserPreference | null
): boolean {
  if (!preferences) return true;
  if (!preferences.notificationsEnabled) return false;
  const cats: NotificationCategoryPrefs = {
    ...DEFAULT_NOTIFICATION_CATEGORIES,
    ...(preferences.notificationCategories || {}),
  };
  const titleLower = notif.title.toLowerCase();
  switch (notif.category) {
    case 'deposit':
      if (titleLower.includes('approved') || titleLower.includes('successful')) return cats.depositSuccessful;
      if (titleLower.includes('rejected') || titleLower.includes('failed')) return cats.depositRejected;
      return cats.depositPending;
    case 'withdrawal':
      if (
        titleLower.includes('completed') ||
        titleLower.includes('approved') ||
        titleLower.includes('broadcasted')
      ) {
        return cats.withdrawalSuccessful;
      }
      if (titleLower.includes('rejected') || titleLower.includes('failed')) {
        return cats.withdrawalRejected;
      }
      return cats.withdrawalPending;
    case 'investment':
      if (titleLower.includes('income') || titleLower.includes('profit') || titleLower.includes('daily')) {
        return cats.dailyEarnings;
      }
      return cats.investmentUpdates;
    case 'referral':
      return cats.referralRewards;
    case 'rank':
      return cats.rankingUpdates;
    case 'security':
      return cats.securityAlerts;
    case 'announcement':
      if (titleLower.includes('promo')) return cats.promotionalNotifications;
      return cats.adminAnnouncements;
    case 'support':
      return true;
    default:
      return true;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [preferences, setPreferences] = useState<UserPreference | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [rankings, setRankings] = useState<RankingEntry[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<Record<string, PublicProfile>>({});
  const [savedWallets, setSavedWallets] = useState<UserSavedWallet[]>([]);
  const [userSecurity, setUserSecurity] = useState<UserSecurity | null>(null);
  const [userSessions, setUserSessions] = useState<UserSession[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [isAdminDoc, setIsAdminDoc] = useState(false);

  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredTheme);
  const [systemDark, setSystemDark] = useState<boolean>(getSystemPrefersDark);
  const [language, setLanguageState] = useState<LanguageCode>(readStoredLanguage);

  const [currentPage, setCurrentPage] = useState<AppPage>('home');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('hub');
  const [twoFactorVerifiedMap, setTwoFactorVerifiedMap] = useState<Record<string, boolean>>({});

  const [marketTickers, setMarketTickers] = useState<MarketTicker[]>([]);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  const localSessionId = useMemo(() => getOrCreateLocalSessionId(), []);
  const recordedSessionForUidRef = useRef<string | null>(null);

  const isAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    const primaryAdmin =
      Boolean(firebaseUser.emailVerified) &&
      firebaseUser.email?.toLowerCase() === ADMIN_PRIMARY_EMAIL.toLowerCase();
    return primaryAdmin || isAdminDoc || userProfile?.role === 'admin';
  }, [firebaseUser, isAdminDoc, userProfile]);

  // Listen to OS color-scheme changes for System Default mode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: ResolvedTheme = useMemo(() => {
    if (themeMode === 'system') return systemDark ? 'dark' : 'light';
    return themeMode;
  }, [themeMode, systemDark]);

  // Apply unified global theme class + color-scheme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = resolvedTheme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // Ignore storage restriction
    }
  }, [resolvedTheme, themeMode]);

  // Sync theme & language from Firestore preferences once loaded
  useEffect(() => {
    if (preferences?.theme) {
      setThemeModeState(preferences.theme);
    }
  }, [preferences?.theme]);

  useEffect(() => {
    if (preferences?.language === 'en' || preferences?.language === 'ne') {
      setLanguageState(preferences.language);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, preferences.language);
      } catch {
        // Ignore
      }
    }
  }, [preferences?.language]);

  const t = useMemo(() => getTranslations(language), [language]);

  // Firebase Auth subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        recordedSessionForUidRef.current = null;
        setUserProfile(null);
        setWallet(null);
        setPreferences(null);
        setInvestments([]);
        setTransactions([]);
        setDeposits([]);
        setWithdrawals([]);
        setReferrals([]);
        setNotifications([]);
        setRankings([]);
        setPublicProfiles({});
        setSavedWallets([]);
        setUserSecurity(null);
        setUserSessions([]);
        setSupportTickets([]);
        setIsAdminDoc(false);
        setProfileLoading(false);
      } else {
        setProfileLoading(true);
      }
    });
    return unsub;
  }, []);

  // Admin bootstrap defaults when admin signs in
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !isAdmin) return;
    ensurePlatformDefaults(firebaseUser.uid);
  }, [authReady, firebaseUser?.uid, isAdmin]);

  // Record current device login session once per authenticated UID
  const uid = firebaseUser?.uid || null;
  useEffect(() => {
    if (!authReady || !uid || !userProfile) return;
    if (recordedSessionForUidRef.current === uid) return;
    recordedSessionForUidRef.current = uid;
    recordCurrentSessionAndSecurity(uid, localSessionId)
      .then((sec) => {
        try {
          const verKey = `nvidia_sess_ver_${uid}`;
          if (!window.sessionStorage.getItem(verKey)) {
            window.sessionStorage.setItem(verKey, String(sec.sessionVersion || 1));
          }
        } catch {
          // Ignore
        }
      })
      .catch(() => {
        recordedSessionForUidRef.current = null;
      });
  }, [authReady, uid, userProfile, localSessionId]);

  // Firestore real-time subscriptions gated strictly on authReady && uid
  useEffect(() => {
    if (!authReady || !uid) return;

    const { weekId } = getCurrentWeekWindow();
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          setUserProfile(snap.exists() ? (snap.data() as UserProfile) : null);
          setProfileLoading(false);
        },
        (err) => {
          setProfileLoading(false);
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'admins', uid),
        (snap) => setIsAdminDoc(snap.exists()),
        () => setIsAdminDoc(false)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'wallets', uid),
        (snap) => setWallet(snap.exists() ? (snap.data() as Wallet) : null),
        (err) => handleFirestoreError(err, OperationType.GET, `wallets/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'userPreferences', uid),
        (snap) => setPreferences(snap.exists() ? (snap.data() as UserPreference) : null),
        (err) => handleFirestoreError(err, OperationType.GET, `userPreferences/${uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'userSecurity', uid),
        (snap) => setUserSecurity(snap.exists() ? (snap.data() as UserSecurity) : null),
        () => setUserSecurity(null)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'userWallets'), where('uid', '==', uid), limit(30)),
        (snap) => setSavedWallets(sortByDateDesc(snap.docs.map((d) => d.data() as UserSavedWallet))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'userWallets')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'userSessions'), where('uid', '==', uid), limit(30)),
        (snap) => setUserSessions(sortByDateDesc(snap.docs.map((d) => d.data() as UserSession))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'userSessions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'supportTickets'), where('uid', '==', uid), limit(50)),
        (snap) => setSupportTickets(sortByDateDesc(snap.docs.map((d) => d.data() as SupportTicket))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'supportTickets')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'appConfig', 'settings'),
        (snap) => setAppConfig(snap.exists() ? (snap.data() as AppConfig) : null),
        (err) => handleFirestoreError(err, OperationType.GET, 'appConfig/settings')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'investmentPlans'), where('active', '==', true), limit(10)),
        (snap) => {
          const items = snap.docs.map((d) => d.data() as InvestmentPlan);
          items.sort((a, b) => a.minAmount - b.minAmount);
          setPlans(items);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'investmentPlans')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'investments'), where('uid', '==', uid), limit(50)),
        (snap) => setInvestments(sortByDateDesc(snap.docs.map((d) => d.data() as Investment))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'transactions'), where('uid', '==', uid), limit(100)),
        (snap) => setTransactions(sortByDateDesc(snap.docs.map((d) => d.data() as Transaction))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'deposits'), where('uid', '==', uid), limit(50)),
        (snap) => setDeposits(sortByDateDesc(snap.docs.map((d) => d.data() as DepositRequest))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'deposits')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'withdrawals'), where('uid', '==', uid), limit(50)),
        (snap) => setWithdrawals(sortByDateDesc(snap.docs.map((d) => d.data() as WithdrawalRequest))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(100)),
        (snap) => setReferrals(sortByDateDesc(snap.docs.map((d) => d.data() as ReferralRecord))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'referrals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('uid', '==', uid), limit(50)),
        (snap) => setNotifications(sortByDateDesc(snap.docs.map((d) => d.data() as AppNotification))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'rankings'), where('weekId', '==', weekId), limit(50)),
        (snap) => {
          const rows = snap.docs.map((d) => d.data() as RankingEntry);
          rows.sort((a, b) => a.rank - b.rank);
          setRankings(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'rankings')
      )
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, uid]);

  // Enforce global session revocation ("Logout from all devices" or individual device revoke)
  const logout = useCallback(async () => {
    try {
      if (uid) {
        window.sessionStorage.removeItem(`nvidia_2fa_ok_${uid}`);
        window.sessionStorage.removeItem(`nvidia_sess_ver_${uid}`);
      }
      window.sessionStorage.removeItem('nvidia_local_session_id');
    } catch {
      // Ignore
    }
    await signOut(auth);
    setCurrentPage('home');
    setSettingsSection('hub');
  }, [uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    const currentSess = userSessions.find((s) => s.id === localSessionId);
    if (currentSess && currentSess.status === 'revoked') {
      logout();
      return;
    }
    if (userSecurity) {
      try {
        const storedVer = Number(window.sessionStorage.getItem(`nvidia_sess_ver_${uid}`) || '0');
        if (storedVer > 0 && userSecurity.sessionVersion > storedVer) {
          logout();
        }
      } catch {
        // Ignore
      }
    }
  }, [authReady, uid, userSessions, userSecurity, localSessionId, logout]);

  // Keep current user's publicProfile in sync and fetch needed peer publicProfiles by UID
  useEffect(() => {
    if (!authReady || !uid) return;
    if (userProfile) {
      setPublicProfiles((prev) => ({
        ...prev,
        [uid]: {
          uid: userProfile.uid,
          userId8: userProfile.userId8,
          fullName: userProfile.fullName,
          username: userProfile.username ?? null,
          referralCode: userProfile.referralCode,
          avatarUrl: userProfile.avatarUrl ?? null,
          updatedAt: userProfile.updatedAt,
        },
      }));
    }
  }, [authReady, uid, userProfile]);

  useEffect(() => {
    if (!authReady || !uid) return;
    const needed = new Set<string>([uid]);
    if (userProfile?.referredByUid) needed.add(userProfile.referredByUid);
    for (const r of rankings) needed.add(r.uid);
    for (const ref of referrals) needed.add(ref.referredUid);

    const missing = Array.from(needed).filter((id) => !publicProfiles[id]);
    if (missing.length === 0) return;

    let cancelled = false;
    fetchPublicProfilesByUids(missing).then((fetched) => {
      if (cancelled || Object.keys(fetched).length === 0) return;
      setPublicProfiles((prev) => ({ ...prev, ...fetched }));
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, userProfile?.referredByUid, rankings, referrals, publicProfiles]);

  // Live Market Ticker Polling (/api/market)
  const refreshMarket = useCallback(async () => {
    setMarketLoading(true);
    setMarketError(null);
    try {
      const res = await fetch('/api/market');
      const data = (await res.json()) as { ok?: boolean; tickers?: MarketTicker[]; error?: string };
      if (!res.ok || !data.ok || !Array.isArray(data.tickers)) {
        throw new Error(data.error || 'Unable to reach live crypto market feed.');
      }
      setMarketTickers(data.tickers);
    } catch (error) {
      setMarketError(error instanceof Error ? error.message : 'Market feed unavailable.');
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMarket();
    const timer = window.setInterval(refreshMarket, 30_000);
    return () => window.clearInterval(timer);
  }, [refreshMarket]);

  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      setThemeModeState(mode);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode);
      } catch {
        // Ignore
      }
      if (uid && preferences) {
        await updateUserPreferences(uid, { theme: mode });
      }
    },
    [uid, preferences]
  );

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    await setThemeMode(next);
  }, [resolvedTheme, setThemeMode]);

  const setLanguage = useCallback(
    async (lang: LanguageCode) => {
      setLanguageState(lang);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      } catch {
        // Ignore
      }
      if (uid && preferences) {
        await updateUserPreferences(uid, { language: lang });
      }
    },
    [uid, preferences]
  );

  const toggleHideBalances = useCallback(async () => {
    if (!uid || !preferences) return;
    await updateUserPreferences(uid, { hideBalances: !preferences.hideBalances });
  }, [uid, preferences]);

  const navigate = useCallback((page: AppPage) => {
    setCurrentPage(page);
    if (page === 'support') {
      setSettingsSection('support');
    } else if (page === 'settings') {
      setSettingsSection('hub');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const navigateToSettings = useCallback((section: SettingsSection = 'hub') => {
    setSettingsSection(section);
    setCurrentPage('settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const markTwoFactorVerifiedLocal = useCallback(() => {
    if (!uid) return;
    setTwoFactorVerifiedMap((prev) => ({ ...prev, [uid]: true }));
    try {
      window.sessionStorage.setItem(`nvidia_2fa_ok_${uid}`, '1');
    } catch {
      // Ignore
    }
  }, [uid]);

  const verifyTwoFactorSession = useCallback(
    async (code: string): Promise<boolean> => {
      if (!uid) return false;
      const secret = await getMyTotpSecret(uid);
      if (!secret) {
        markTwoFactorVerifiedLocal();
        return true;
      }
      const valid = await verifyTotpCode(secret, code);
      if (valid) {
        markTwoFactorVerifiedLocal();
      }
      return valid;
    },
    [uid, markTwoFactorVerifiedLocal]
  );

  const twoFactorRequired = useMemo(() => {
    if (!authReady || !uid || !userProfile || !userSecurity?.twoFactorEnabled) return false;
    if (twoFactorVerifiedMap[uid]) return false;
    try {
      if (window.sessionStorage.getItem(`nvidia_2fa_ok_${uid}`) === '1') return false;
    } catch {
      // Ignore
    }
    return true;
  }, [authReady, uid, userProfile, userSecurity?.twoFactorEnabled, twoFactorVerifiedMap]);

  const visibleNotifications = useMemo(
    () => notifications.filter((n) => isNotificationEnabledForPrefs(n, preferences)),
    [notifications, preferences]
  );

  const unreadNotifications = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const unreadSupportCount = useMemo(
    () => supportTickets.reduce((acc, ticket) => acc + (ticket.unreadForUser || 0), 0),
    [supportTickets]
  );

  const needsOnboarding = Boolean(authReady && firebaseUser && !profileLoading && !userProfile);

  const value: AppContextValue = {
    authReady,
    firebaseUser,
    userProfile,
    wallet,
    preferences,
    appConfig,
    plans,
    investments,
    transactions,
    deposits,
    withdrawals,
    referrals,
    notifications,
    visibleNotifications,
    rankings,
    publicProfiles,
    savedWallets,
    userSecurity,
    userSessions,
    localSessionId,
    supportTickets,
    unreadSupportCount,
    marketTickers,
    marketLoading,
    marketError,
    refreshMarket,
    isAdmin,
    theme: resolvedTheme,
    themeMode,
    resolvedTheme,
    toggleTheme,
    setThemeMode,
    language,
    setLanguage,
    t,
    hideBalances: Boolean(preferences?.hideBalances),
    toggleHideBalances,
    currentPage,
    navigate,
    settingsSection,
    setSettingsSection,
    navigateToSettings,
    logout,
    unreadNotifications,
    needsOnboarding,
    profileLoading,
    twoFactorRequired,
    verifyTwoFactorSession,
    markTwoFactorVerifiedLocal,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
