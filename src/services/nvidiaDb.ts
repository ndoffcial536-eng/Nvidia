import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_NOTIFICATION_CATEGORIES,
  type AdminLog,
  type AppConfig,
  type AppNotification,
  type BlockchainVerificationResult,
  type CryptoMethod,
  type DepositRequest,
  type DepositScreenshotDoc,
  type DepositSettingsConfig,
  type DepositStatus,
  type Investment,
  type InvestmentPlan,
  type LanguageCode,
  type PublicProfile,
  type RankingEntry,
  type ReferralRecord,
  type SupportMessage,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketStatus,
  type ThemeMode,
  type Transaction,
  type UserPreference,
  type UserProfile,
  type UserSavedWallet,
  type UserSecurity,
  type UserSecuritySecret,
  type UserSession,
  type Wallet,
  type WeeklyRewardRecord,
  type WithdrawalMethodConfig,
  type WithdrawalRequest,
  type WithdrawalSettingsConfig,
  type WithdrawalStatus,
} from '../types';
import { generateSafeId, getCurrentWeekWindow, toDate } from '../utils/format';
import {
  generateTotpSecret,
  getClientDeviceInfo,
  getWalletNetwork,
  validateCryptoWalletAddress,
  validateEmailAddress,
  validatePhoneNumber,
  validateUsername,
  verifyTotpCode,
} from '../utils/security';

export const ADMIN_PRIMARY_EMAIL = 'nabinmahara171@gmail.com';

export const OFFICIAL_DEPOSIT_DEFAULTS = {
  usdtBep20Address: '0xb61541bfb9e56f49d0554c9cf46842eabb2cd40a',
  usdtBep20Contract: '0x55d398326f99059fF775485246999027B3197955',
  btcAddress: '1FCQANExjavSoTNW4YUQ5TksxND1YSaSzh',
  ltcAddress: 'LgkEFVKuDVw9zKQAY1m7KYvPe8CSovkhJf',
} as const;

const LEGACY_PLACEHOLDER_ADDRESSES = new Set([
  '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
  'ltc1q68p6x9w5m0x6y0y8x5w4k7c8n2m9v3r4t5y6u7',
]);

export const DEFAULT_DEPOSIT_SETTINGS: DepositSettingsConfig = {
  usdtBep20: {
    enabled: true,
    address: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address,
    minDeposit: 10,
    requiredConfirmations: 12,
    apiEndpoint: 'https://bsc-dataseed.bnbchain.org',
    tokenContract: OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Contract,
  },
  bitcoin: {
    enabled: true,
    address: OFFICIAL_DEPOSIT_DEFAULTS.btcAddress,
    minDeposit: 10,
    requiredConfirmations: 2,
    apiEndpoint: 'https://mempool.space/api',
    tokenContract: null,
  },
  litecoin: {
    enabled: true,
    address: OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress,
    minDeposit: 10,
    requiredConfirmations: 6,
    apiEndpoint: 'https://litecoinspace.org/api',
    tokenContract: null,
  },
  eWalletEnabled: false,
  maxScreenshotSizeMb: 5,
};

export function getEffectiveDepositSettings(appConfig: AppConfig | null | undefined): DepositSettingsConfig {
  const ds = appConfig?.depositSettings;
  const legacyUsdt =
    appConfig?.usdtBep20Address && !LEGACY_PLACEHOLDER_ADDRESSES.has(appConfig.usdtBep20Address)
      ? appConfig.usdtBep20Address
      : DEFAULT_DEPOSIT_SETTINGS.usdtBep20.address;
  const legacyBtc =
    appConfig?.btcAddress && !LEGACY_PLACEHOLDER_ADDRESSES.has(appConfig.btcAddress)
      ? appConfig.btcAddress
      : DEFAULT_DEPOSIT_SETTINGS.bitcoin.address;
  const legacyLtc =
    appConfig?.ltcAddress && !LEGACY_PLACEHOLDER_ADDRESSES.has(appConfig.ltcAddress)
      ? appConfig.ltcAddress
      : DEFAULT_DEPOSIT_SETTINGS.litecoin.address;
  const fallbackMin = appConfig?.minDeposit ?? 10;

  return {
    usdtBep20: {
      enabled: ds?.usdtBep20?.enabled ?? DEFAULT_DEPOSIT_SETTINGS.usdtBep20.enabled,
      address: ds?.usdtBep20?.address || legacyUsdt,
      minDeposit: ds?.usdtBep20?.minDeposit ?? fallbackMin,
      requiredConfirmations:
        ds?.usdtBep20?.requiredConfirmations ?? DEFAULT_DEPOSIT_SETTINGS.usdtBep20.requiredConfirmations,
      apiEndpoint: ds?.usdtBep20?.apiEndpoint || DEFAULT_DEPOSIT_SETTINGS.usdtBep20.apiEndpoint,
      tokenContract:
        ds?.usdtBep20?.tokenContract || DEFAULT_DEPOSIT_SETTINGS.usdtBep20.tokenContract,
    },
    bitcoin: {
      enabled: ds?.bitcoin?.enabled ?? DEFAULT_DEPOSIT_SETTINGS.bitcoin.enabled,
      address: ds?.bitcoin?.address || legacyBtc,
      minDeposit: ds?.bitcoin?.minDeposit ?? fallbackMin,
      requiredConfirmations:
        ds?.bitcoin?.requiredConfirmations ?? DEFAULT_DEPOSIT_SETTINGS.bitcoin.requiredConfirmations,
      apiEndpoint: ds?.bitcoin?.apiEndpoint || DEFAULT_DEPOSIT_SETTINGS.bitcoin.apiEndpoint,
      tokenContract: null,
    },
    litecoin: {
      enabled: ds?.litecoin?.enabled ?? DEFAULT_DEPOSIT_SETTINGS.litecoin.enabled,
      address: ds?.litecoin?.address || legacyLtc,
      minDeposit: ds?.litecoin?.minDeposit ?? fallbackMin,
      requiredConfirmations:
        ds?.litecoin?.requiredConfirmations ?? DEFAULT_DEPOSIT_SETTINGS.litecoin.requiredConfirmations,
      apiEndpoint: ds?.litecoin?.apiEndpoint || DEFAULT_DEPOSIT_SETTINGS.litecoin.apiEndpoint,
      tokenContract: null,
    },
    eWalletEnabled: ds?.eWalletEnabled ?? false,
    maxScreenshotSizeMb: ds?.maxScreenshotSizeMb ?? DEFAULT_DEPOSIT_SETTINGS.maxScreenshotSizeMb,
  };
}

export function isDepositPendingStatus(status: DepositStatus): boolean {
  return (
    status === 'pending' ||
    status === 'PENDING REVIEW' ||
    status === 'DETECTING' ||
    status === 'CONFIRMING'
  );
}

export function isDepositCompletedStatus(status: DepositStatus): boolean {
  return status === 'approved' || status === 'COMPLETED';
}

export function isDepositFailedStatus(status: DepositStatus): boolean {
  return status === 'rejected' || status === 'FAILED' || status === 'EXPIRED';
}

export function getDepositStatusLabel(status: DepositStatus): string {
  if (status === 'approved') return 'COMPLETED';
  if (status === 'rejected') return 'FAILED';
  if (status === 'pending') return 'PENDING REVIEW';
  return status;
}

export function getDepositMethodNetwork(method: CryptoMethod): string {
  if (method === 'USDT BEP20') return 'BNB Smart Chain';
  if (method === 'Bitcoin BTC') return 'BTC Network';
  return 'LTC Network';
}

export function normalizeDepositTxHash(method: CryptoMethod, rawTxId: string): {
  txHash: string;
  txKey: string;
} {
  const clean = rawTxId.trim().toLowerCase();
  if (method === 'USDT BEP20') {
    if (!/^0x[a-f0-9]{64}$/.test(clean)) {
      throw new Error('Invalid USDT BEP20 transaction hash. Must start with 0x followed by 64 hex characters.');
    }
    return { txHash: clean, txKey: `BSC_${clean}` };
  }
  if (!/^[a-f0-9]{64}$/.test(clean)) {
    throw new Error(
      `Invalid ${method} transaction ID. Expected 64 hexadecimal characters.`
    );
  }
  const prefix = method === 'Bitcoin BTC' ? 'BTC' : 'LTC';
  return { txHash: clean, txKey: `${prefix}_${clean}` };
}

export const DEFAULT_WITHDRAWAL_SETTINGS: WithdrawalSettingsConfig = {
  usdtBep20: {
    enabled: true,
    minWithdrawal: 10,
    maxWithdrawal: 50000,
    networkFee: 1,
    serviceFee: 0,
    requiredConfirmations: 12,
    payoutProvider: 'BNB Smart Chain RPC',
  },
  bitcoin: {
    enabled: true,
    minWithdrawal: 20,
    maxWithdrawal: 50000,
    networkFee: 5,
    serviceFee: 0,
    requiredConfirmations: 2,
    payoutProvider: 'BTC Network Gateway',
  },
  litecoin: {
    enabled: true,
    minWithdrawal: 10,
    maxWithdrawal: 50000,
    networkFee: 0.5,
    serviceFee: 0,
    requiredConfirmations: 6,
    payoutProvider: 'LTC Network Gateway',
  },
  eWalletEnabled: false,
};

export function getEffectiveWithdrawalSettings(
  appConfig: AppConfig | null | undefined
): WithdrawalSettingsConfig {
  const ws = appConfig?.withdrawalSettings;
  const fallbackMin = Math.max(1, appConfig?.minWithdrawal ?? 10);

  const normalizeMethod = (
    raw: Partial<WithdrawalMethodConfig> | undefined,
    def: WithdrawalMethodConfig
  ): WithdrawalMethodConfig => ({
    enabled: raw?.enabled ?? def.enabled,
    minWithdrawal: Math.max(1, raw?.minWithdrawal ?? Math.max(fallbackMin, def.minWithdrawal)),
    maxWithdrawal: Math.max(
      raw?.minWithdrawal ?? def.minWithdrawal,
      raw?.maxWithdrawal ?? def.maxWithdrawal
    ),
    networkFee: Math.max(0, raw?.networkFee ?? def.networkFee),
    serviceFee: Math.max(0, raw?.serviceFee ?? def.serviceFee),
    requiredConfirmations: Math.max(1, raw?.requiredConfirmations ?? def.requiredConfirmations),
    payoutProvider: raw?.payoutProvider || def.payoutProvider,
  });

  return {
    usdtBep20: normalizeMethod(ws?.usdtBep20, DEFAULT_WITHDRAWAL_SETTINGS.usdtBep20),
    bitcoin: normalizeMethod(ws?.bitcoin, DEFAULT_WITHDRAWAL_SETTINGS.bitcoin),
    litecoin: normalizeMethod(ws?.litecoin, DEFAULT_WITHDRAWAL_SETTINGS.litecoin),
    eWalletEnabled: ws?.eWalletEnabled ?? false,
  };
}

export function getWithdrawalMethodConfig(
  appConfig: AppConfig | null | undefined,
  method: CryptoMethod
): WithdrawalMethodConfig {
  const settings = getEffectiveWithdrawalSettings(appConfig);
  if (method === 'USDT BEP20') return settings.usdtBep20;
  if (method === 'Bitcoin BTC') return settings.bitcoin;
  return settings.litecoin;
}

export function getWithdrawalNetwork(method: CryptoMethod): string {
  if (method === 'USDT BEP20') return 'BNB Smart Chain';
  if (method === 'Bitcoin BTC') return 'BTC Network';
  return 'LTC Network';
}

export function isWithdrawalPendingStatus(status: WithdrawalStatus): boolean {
  return (
    status === 'pending' ||
    status === 'PENDING REVIEW' ||
    status === 'APPROVED' ||
    status === 'PROCESSING' ||
    status === 'BROADCASTED'
  );
}

export function isWithdrawalAwaitingReviewStatus(status: WithdrawalStatus): boolean {
  return status === 'pending' || status === 'PENDING REVIEW';
}

export function isWithdrawalCompletedStatus(status: WithdrawalStatus): boolean {
  return status === 'completed' || status === 'COMPLETED';
}

export function isWithdrawalFailedOrRejectedStatus(status: WithdrawalStatus): boolean {
  return status === 'rejected' || status === 'REJECTED' || status === 'FAILED';
}

export function getWithdrawalStatusLabel(status: WithdrawalStatus): string {
  if (status === 'pending') return 'PENDING REVIEW';
  if (status === 'completed') return 'COMPLETED';
  if (status === 'rejected') return 'REJECTED';
  return status;
}

export function isPlatformDepositAddress(
  address: string,
  appConfig?: AppConfig | null
): boolean {
  const clean = address.trim().toLowerCase();
  if (!clean) return false;
  const ds = getEffectiveDepositSettings(appConfig);
  const blocked = new Set(
    [
      OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address,
      OFFICIAL_DEPOSIT_DEFAULTS.btcAddress,
      OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress,
      appConfig?.usdtBep20Address || '',
      appConfig?.btcAddress || '',
      appConfig?.ltcAddress || '',
      ds.usdtBep20.address,
      ds.bitcoin.address,
      ds.litecoin.address,
    ]
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean)
  );
  return blocked.has(clean);
}

async function generateUniqueUserId8(): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = String(Math.floor(10000000 + Math.random() * 90000000));
    const snap = await getDoc(doc(db, 'userIds', candidate));
    if (!snap.exists()) return candidate;
  }
  throw new Error('Unable to allocate a unique 8-digit User ID. Please retry.');
}

async function generateUniqueReferralCode(): Promise<string> {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 15; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const candidate = `NV${suffix}`;
    const snap = await getDoc(doc(db, 'referralCodes', candidate));
    if (!snap.exists()) return candidate;
  }
  throw new Error('Unable to generate a unique referral code. Please retry.');
}

export async function findReferrerByCode(code: string): Promise<PublicProfile | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized || !/^[A-Z0-9]{6,16}$/.test(normalized)) return null;
  try {
    const codeSnap = await getDoc(doc(db, 'referralCodes', normalized));
    if (!codeSnap.exists()) return null;
    const { uid } = codeSnap.data() as { uid: string };
    const profSnap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!profSnap.exists()) return null;
    return profSnap.data() as PublicProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `referralCodes/${normalized}`);
  }
}

export async function fetchPublicProfilesByUids(uids: string[]): Promise<Record<string, PublicProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 60);
  const entries = await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', uid));
        return snap.exists() ? ([uid, snap.data() as PublicProfile] as const) : null;
      } catch {
        return null;
      }
    })
  );
  const map: Record<string, PublicProfile> = {};
  for (const item of entries) {
    if (item) map[item[0]] = item[1];
  }
  return map;
}

export async function initializeUserAccount(params: {
  uid: string;
  email: string;
  fullName: string;
  referralCodeInput?: string;
  avatarUrl?: string | null;
}): Promise<UserProfile> {
  const { uid, email, fullName, referralCodeInput, avatarUrl } = params;
  const userRef = doc(db, 'users', uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (existingSnap.exists()) {
    return existingSnap.data() as UserProfile;
  }

  const cleanName = fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Full name must be between 2 and 80 characters.');
  }

  let referrer: PublicProfile | null = null;
  const trimmedRef = referralCodeInput?.trim().toUpperCase() || '';
  if (trimmedRef.length > 0) {
    referrer = await findReferrerByCode(trimmedRef);
    if (!referrer) {
      throw new Error('Invalid referral code. Please check the code or leave it blank.');
    }
    if (referrer.uid === uid) {
      throw new Error('Self-referral is not permitted.');
    }
  }

  const userId8 = await generateUniqueUserId8();
  const referralCode = await generateUniqueReferralCode();
  const safeAvatar = avatarUrl && avatarUrl.length <= 500 ? avatarUrl : null;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(userRef, {
    uid,
    userId8,
    fullName: cleanName,
    username: null,
    email: email.trim().toLowerCase(),
    phone: null,
    country: null,
    referralCode,
    referredByUid: referrer ? referrer.uid : null,
    referredByCode: referrer ? referrer.referralCode : null,
    role: 'user',
    status: 'active',
    avatarUrl: safeAvatar,
    profileVisible: true,
    deletionRequested: false,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'publicProfiles', uid), {
    uid,
    userId8,
    fullName: cleanName,
    username: null,
    referralCode,
    avatarUrl: safeAvatar,
    updatedAt: now,
  });

  batch.set(doc(db, 'userIds', userId8), {
    uid,
    userId8,
    createdAt: now,
  });

  batch.set(doc(db, 'referralCodes', referralCode), {
    uid,
    referralCode,
    createdAt: now,
  });

  batch.set(doc(db, 'wallets', uid), {
    uid,
    depositBalance: 0,
    earnBalance: 0,
    activeInvestment: 0,
    completedInvestment: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    totalInvested: 0,
    totalInvestmentIncome: 0,
    totalReferralEarnings: 0,
    totalWeeklyRewards: 0,
    lastOperationId: null,
    updatedAt: now,
  });

  batch.set(doc(db, 'userPreferences', uid), {
    uid,
    theme: 'dark',
    language: 'en',
    notificationsEnabled: true,
    hideBalances: false,
    profileVisible: true,
    notificationCategories: { ...DEFAULT_NOTIFICATION_CATEGORIES },
    updatedAt: now,
  });

  const device = getClientDeviceInfo();
  batch.set(doc(db, 'userSecurity', uid), {
    uid,
    twoFactorEnabled: false,
    twoFactorMethod: 'totp',
    lastLoginAt: now,
    lastLoginDevice: device.deviceName,
    sessionVersion: 1,
    updatedAt: now,
  });

  if (referrer) {
    batch.set(doc(db, 'referrals', uid), {
      id: uid,
      referrerUid: referrer.uid,
      referredUid: uid,
      referralCode: referrer.referralCode,
      status: 'registered',
      totalRewardEarned: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const createdSnap = await getDoc(userRef);
  return createdSnap.data() as UserProfile;
}

export async function ensurePlatformDefaults(adminUid: string): Promise<void> {
  try {
    const configRef = doc(db, 'appConfig', 'settings');
    const configSnap = await getDoc(configRef);
    const batch = writeBatch(db);
    let hasWrites = false;

    if (!configSnap.exists()) {
      batch.set(configRef, {
        id: 'settings',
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
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    } else {
      const currentCfg = configSnap.data() as AppConfig;
      if (!currentCfg.depositSettings || !currentCfg.withdrawalSettings) {
        const nextUsdt = LEGACY_PLACEHOLDER_ADDRESSES.has(currentCfg.usdtBep20Address)
          ? OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Address
          : currentCfg.usdtBep20Address;
        const nextBtc = LEGACY_PLACEHOLDER_ADDRESSES.has(currentCfg.btcAddress)
          ? OFFICIAL_DEPOSIT_DEFAULTS.btcAddress
          : currentCfg.btcAddress;
        const nextLtc = LEGACY_PLACEHOLDER_ADDRESSES.has(currentCfg.ltcAddress)
          ? OFFICIAL_DEPOSIT_DEFAULTS.ltcAddress
          : currentCfg.ltcAddress;
        batch.update(configRef, {
          usdtBep20Address: nextUsdt,
          btcAddress: nextBtc,
          ltcAddress: nextLtc,
          ...(!currentCfg.depositSettings
            ? {
                depositSettings: {
                  ...DEFAULT_DEPOSIT_SETTINGS,
                  usdtBep20: { ...DEFAULT_DEPOSIT_SETTINGS.usdtBep20, address: nextUsdt, minDeposit: currentCfg.minDeposit || 10 },
                  bitcoin: { ...DEFAULT_DEPOSIT_SETTINGS.bitcoin, address: nextBtc, minDeposit: currentCfg.minDeposit || 10 },
                  litecoin: { ...DEFAULT_DEPOSIT_SETTINGS.litecoin, address: nextLtc, minDeposit: currentCfg.minDeposit || 10 },
                },
              }
            : {}),
          ...(!currentCfg.withdrawalSettings
            ? {
                withdrawalSettings: DEFAULT_WITHDRAWAL_SETTINGS,
              }
            : {}),
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    const spotRef = doc(db, 'investmentPlans', 'spot_trading');
    const spotSnap = await getDoc(spotRef);
    if (!spotSnap.exists()) {
      batch.set(spotRef, {
        id: 'spot_trading',
        code: 'SPOT',
        name: 'Spot Trading',
        minAmount: 10,
        holdDays: 10,
        advertisedDailyRate: 7,
        principalLocked: true,
        feePercent: 0,
        riskDisclosure:
          'Cryptocurrency spot trading carries substantial market risk, including possible loss of principal. The 7% daily rate is a configurable advertised plan parameter and is NOT a guaranteed return. Actual credited income may differ from projected estimates based on realized market performance. Principal remains locked for the minimum 10-day hold period.',
        active: true,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const futuresRef = doc(db, 'investmentPlans', 'futures_trading');
    const futuresSnap = await getDoc(futuresRef);
    if (!futuresSnap.exists()) {
      batch.set(futuresRef, {
        id: 'futures_trading',
        code: 'FUTURES',
        name: 'Futures Trading',
        minAmount: 20,
        holdDays: 10,
        advertisedDailyRate: 10,
        principalLocked: true,
        feePercent: 0,
        riskDisclosure:
          'Cryptocurrency futures and leveraged derivatives carry heightened volatility and substantial risk of financial loss. The 10% daily rate is a configurable advertised plan parameter and is NOT a guaranteed return. Actual credited profits may differ significantly from projections. Principal is locked during the 10-day hold period.',
        active: true,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const adminDocRef = doc(db, 'admins', adminUid);
    const adminDocSnap = await getDoc(adminDocRef);
    if (!adminDocSnap.exists()) {
      batch.set(adminDocRef, {
        uid: adminUid,
        email: ADMIN_PRIMARY_EMAIL,
        grantedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    console.warn('Default initialization skipped or awaiting admin permissions:', error);
  }
}

export async function updateUserPreferences(
  uid: string,
  partial: Partial<
    Pick<
      UserPreference,
      'theme' | 'language' | 'notificationsEnabled' | 'hideBalances' | 'profileVisible' | 'notificationCategories'
    >
  >
): Promise<void> {
  const prefRef = doc(db, 'userPreferences', uid);
  try {
    const snap = await getDoc(prefRef);
    if (!snap.exists()) {
      await setDoc(prefRef, {
        uid,
        theme: partial.theme ?? ('dark' as ThemeMode),
        language: partial.language ?? ('en' as LanguageCode),
        notificationsEnabled: partial.notificationsEnabled ?? true,
        hideBalances: partial.hideBalances ?? false,
        profileVisible: partial.profileVisible ?? true,
        notificationCategories: partial.notificationCategories ?? { ...DEFAULT_NOTIFICATION_CATEGORIES },
        updatedAt: serverTimestamp(),
      });
      return;
    }
    await updateDoc(prefRef, {
      ...partial,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userPreferences/${uid}`);
  }
}

export interface ProfileUpdateInput {
  fullName: string;
  username?: string | null;
  phone?: string | null;
  country?: string | null;
  email?: string;
  avatarUrl?: string | null;
  profileVisible?: boolean;
}

function sanitizeAvatarInput(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl || !avatarUrl.trim()) return null;
  const trimmed = avatarUrl.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 195_000) {
      throw new Error('Uploaded profile photo is too large. Please pick a smaller image.');
    }
    return trimmed;
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Avatar URL must use http://, https://, or an uploaded image.');
  }
  return parsed.toString().slice(0, 500);
}

export async function updateUserProfileDetails(
  uid: string,
  nameOrUpdates: string | ProfileUpdateInput,
  legacyAvatarUrl?: string | null
): Promise<void> {
  const updates: ProfileUpdateInput =
    typeof nameOrUpdates === 'string'
      ? { fullName: nameOrUpdates, avatarUrl: legacyAvatarUrl }
      : nameOrUpdates;

  const cleanName = updates.fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Full name must be between 2 and 80 characters.');
  }

  const now = serverTimestamp();
  const userPayload: Record<string, unknown> = {
    fullName: cleanName,
    updatedAt: now,
  };
  const publicPayload: Record<string, unknown> = {
    fullName: cleanName,
    updatedAt: now,
  };

  if (updates.username !== undefined) {
    const cleanUser = updates.username ? updates.username.trim() : '';
    if (cleanUser && !validateUsername(cleanUser)) {
      throw new Error('Username must be 3–30 characters using only letters, numbers, or underscores.');
    }
    userPayload.username = cleanUser || null;
    publicPayload.username = cleanUser || null;
  }

  if (updates.phone !== undefined) {
    const cleanPhone = updates.phone ? updates.phone.trim() : '';
    if (cleanPhone && !validatePhoneNumber(cleanPhone)) {
      throw new Error('Please enter a valid phone number (7–20 digits, optional +).');
    }
    userPayload.phone = cleanPhone || null;
  }

  if (updates.country !== undefined) {
    const cleanCountry = updates.country ? updates.country.trim().slice(0, 64) : '';
    userPayload.country = cleanCountry || null;
  }

  if (updates.email !== undefined) {
    const cleanEmail = updates.email.trim().toLowerCase();
    if (!validateEmailAddress(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    userPayload.email = cleanEmail;
  }

  if (updates.profileVisible !== undefined) {
    userPayload.profileVisible = Boolean(updates.profileVisible);
  }

  if (updates.avatarUrl !== undefined) {
    const safeAvatar = sanitizeAvatarInput(updates.avatarUrl);
    userPayload.avatarUrl = safeAvatar;
    publicPayload.avatarUrl = safeAvatar;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), userPayload);
  batch.update(doc(db, 'publicProfiles', uid), publicPayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchDepositScreenshotDataUrl(dep: DepositRequest): Promise<string | null> {
  if (dep.screenshotRef && auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(dep.screenshotRef, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const blob = await res.blob();
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Failed to read screenshot blob.'));
          reader.readAsDataURL(blob);
        });
      }
    } catch {
      // Fall back to cloud Firestore depositScreenshots doc
    }
  }

  try {
    const snap = await getDoc(doc(db, 'depositScreenshots', dep.id));
    if (snap.exists()) {
      const docData = snap.data() as DepositScreenshotDoc;
      if (docData.dataUrl) return docData.dataUrl;
    }
  } catch {
    // Fall back to legacy inline screenshotData
  }

  return dep.screenshotData || null;
}

export async function submitDepositRequest(params: {
  uid: string;
  userId8?: string | null;
  username?: string | null;
  amount: number;
  method: CryptoMethod;
  depositAddress: string;
  paymentTxId: string;
  screenshotData: string;
  rawUploadDataUrl?: string;
  maxScreenshotSizeMb?: number;
}): Promise<{ depositId: string; depositCode: string }> {
  const {
    uid,
    userId8,
    username,
    amount,
    method,
    depositAddress,
    paymentTxId,
    screenshotData,
    rawUploadDataUrl,
    maxScreenshotSizeMb = 5,
  } = params;

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Please enter a valid positive deposit amount.');
  }
  if (!screenshotData || screenshotData.length < 10) {
    throw new Error('Please upload a payment confirmation screenshot.');
  }

  const { txHash, txKey } = normalizeDepositTxHash(method, paymentTxId);

  // Enforce method enablement, receiving address & minimum deposit from live config
  const cfgSnap = await getDoc(doc(db, 'appConfig', 'settings'));
  const cfg = cfgSnap.exists() ? (cfgSnap.data() as AppConfig) : null;
  const settings = getEffectiveDepositSettings(cfg);
  const methodCfg =
    method === 'USDT BEP20'
      ? settings.usdtBep20
      : method === 'Bitcoin BTC'
      ? settings.bitcoin
      : settings.litecoin;

  if (!methodCfg.enabled) {
    throw new Error(`${method} deposits are currently disabled by platform administration.`);
  }
  if (amount < methodCfg.minDeposit) {
    throw new Error(`Minimum ${method} deposit amount is $${methodCfg.minDeposit.toFixed(2)}.`);
  }

  // Pre-check duplicate TXID uniqueness lock
  const txLockRef = doc(db, 'depositTxHashes', txKey);
  const existingLock = await getDoc(txLockRef);
  if (existingLock.exists()) {
    throw new Error('This transaction hash has already been submitted. Duplicate TXIDs are not allowed.');
  }

  const depId = generateSafeId('dep');
  const txId = generateSafeId('tx');
  const notifId = generateSafeId('notif');
  const depositCode = `DEP-${depId.slice(-6).toUpperCase()}`;

  // Validate image magic bytes and store securely on server
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required to submit a deposit.');
  }
  const idToken = await currentUser.getIdToken();
  const uploadRes = await fetch('/api/deposits/upload-screenshot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      depositId: depId,
      dataUrl: rawUploadDataUrl || screenshotData,
      maxSizeMb: maxScreenshotSizeMb || settings.maxScreenshotSizeMb,
    }),
  });
  const uploadJson = (await uploadRes.json()) as {
    ok?: boolean;
    screenshotRef?: string;
    mimeType?: string;
    error?: string;
  };
  if (!uploadRes.ok || !uploadJson.ok || !uploadJson.screenshotRef) {
    throw new Error(uploadJson.error || 'Payment screenshot validation failed.');
  }

  const now = serverTimestamp();
  const network = getDepositMethodNetwork(method);
  const roundedAmount = Number(amount.toFixed(2));
  const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/.exec(screenshotData);
  const cloudMime = mimeMatch?.[1] || 'image/jpeg';

  const batch = writeBatch(db);

  batch.set(txLockRef, {
    txKey,
    depositId: depId,
    uid,
    method,
    paymentTxId: txHash,
    createdAt: now,
  });

  batch.set(doc(db, 'depositScreenshots', depId), {
    id: depId,
    uid,
    mimeType: cloudMime,
    dataUrl: screenshotData,
    createdAt: now,
  });

  batch.set(doc(db, 'deposits', depId), {
    id: depId,
    depositCode,
    uid,
    userId8: userId8 || null,
    username: username || null,
    amount: roundedAmount,
    verifiedAmount: null,
    verifiedCryptoAmount: null,
    verifiedCryptoSymbol: null,
    method,
    network,
    depositAddress: methodCfg.address || depositAddress,
    paymentTxId: txHash,
    screenshotData: null,
    screenshotRef: uploadJson.screenshotRef,
    status: 'PENDING REVIEW',
    blockchainVerified: false,
    txHashVerified: false,
    confirmations: 0,
    requiredConfirmations: methodCfg.requiredConfirmations,
    verificationResult: null,
    rejectionReason: null,
    reviewedBy: null,
    approvedAt: null,
    rejectedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'transactions', txId), {
    id: txId,
    txCode: depositCode,
    uid,
    type: 'Deposit',
    amount: roundedAmount,
    currency: method,
    status: 'pending',
    description: `Deposit request ${depositCode} via ${method} (TX: ${txHash.slice(0, 18)}...)`,
    referenceId: depId,
    createdAt: now,
  });

  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    uid,
    category: 'deposit',
    title: 'Deposit Request Submitted',
    message: `Your deposit request (${depositCode}) has been submitted successfully. Please wait for Admin verification.`,
    read: false,
    createdAt: now,
  });

  try {
    await batch.commit();
    return { depositId: depId, depositCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `deposits/${depId}`);
  }
}

export async function submitWithdrawalRequest(params: {
  uid: string;
  userId8?: string | null;
  username?: string | null;
  amount: number;
  method: CryptoMethod;
  walletAddress: string;
  confirmAddress?: string;
  idempotencyKey?: string;
}): Promise<{ withdrawalId: string; withdrawalCode: string }> {
  const {
    uid,
    userId8,
    username,
    amount,
    method,
    walletAddress,
    confirmAddress,
    idempotencyKey,
  } = params;
  const cleanAddress = walletAddress.trim();
  const cleanConfirm = (confirmAddress ?? cleanAddress).trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Enter a valid withdrawal amount.');
  }
  if (!cleanAddress || cleanAddress !== cleanConfirm) {
    throw new Error('Receiving wallet address and confirmation address do not match.');
  }
  if (!validateCryptoWalletAddress(method, cleanAddress)) {
    throw new Error(`Invalid ${method} (${getWithdrawalNetwork(method)}) receiving wallet address format.`);
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required to submit a withdrawal request.');
  }

  const opId =
    idempotencyKey && /^[a-zA-Z0-9_-]{8,100}$/.test(idempotencyKey)
      ? idempotencyKey
      : generateSafeId('wdr');
  const notifId = generateSafeId('notif');
  const withdrawalCode = `WDR-${opId.slice(-6).toUpperCase()}`;

  // Authoritative server-side validation & fee calculation
  const idToken = await currentUser.getIdToken();
  const validateRes = await fetch('/api/withdrawals/validate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      method,
      network: getWithdrawalNetwork(method),
      amount: Number(amount.toFixed(2)),
      walletAddress: cleanAddress,
      confirmAddress: cleanConfirm,
      idempotencyKey: opId,
    }),
  });

  const validateJson = (await validateRes.json()) as {
    ok?: boolean;
    error?: string;
    validation?: {
      method: CryptoMethod;
      network: string;
      walletAddress: string;
      amount: number;
      networkFee: number;
      serviceFee: number;
      totalDeduction: number;
      expectedReceivedAmount: number;
      requiredConfirmations: number;
      payoutProvider: string;
      idempotencyKey: string;
    };
  };

  if (!validateRes.ok || !validateJson.ok || !validateJson.validation) {
    throw new Error(validateJson.error || 'Withdrawal validation failed.');
  }

  const v = validateJson.validation;

  try {
    await runTransaction(db, async (tx) => {
      const wdrRef = doc(db, 'withdrawals', opId);
      const walletRef = doc(db, 'wallets', uid);
      const [existingWdrSnap, walletSnap] = await Promise.all([
        tx.get(wdrRef),
        tx.get(walletRef),
      ]);

      if (existingWdrSnap.exists()) {
        throw new Error('Duplicate withdrawal request detected. This submission was already recorded.');
      }
      if (!walletSnap.exists()) {
        throw new Error('Wallet record not found.');
      }

      const wallet = walletSnap.data() as Wallet;
      if (wallet.earnBalance < v.totalDeduction) {
        throw new Error('Insufficient Earn Wallet balance for this withdrawal.');
      }

      const now = serverTimestamp();
      const nextEarn = Number((wallet.earnBalance - v.totalDeduction).toFixed(2));

      tx.update(walletRef, {
        earnBalance: nextEarn,
        lastOperationId: opId,
        updatedAt: now,
      });

      tx.set(wdrRef, {
        id: opId,
        withdrawalCode,
        uid,
        userId8: userId8 || null,
        username: username || null,
        amount: v.amount,
        method: v.method,
        network: v.network,
        walletAddress: v.walletAddress,
        networkFee: v.networkFee,
        serviceFee: v.serviceFee,
        totalDeduction: v.totalDeduction,
        expectedReceivedAmount: v.expectedReceivedAmount,
        idempotencyKey: opId,
        status: 'PENDING REVIEW',
        payoutTxRef: null,
        payoutProvider: v.payoutProvider,
        blockchainVerified: false,
        confirmations: 0,
        requiredConfirmations: v.requiredConfirmations,
        refunded: false,
        rejectionReason: null,
        reviewedBy: null,
        approvedAt: null,
        broadcastedAt: null,
        rejectedAt: null,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      tx.set(doc(db, 'transactions', opId), {
        id: opId,
        txCode: withdrawalCode,
        uid,
        type: 'Withdrawal',
        amount: v.totalDeduction,
        currency: v.method,
        status: 'pending',
        description: `Withdrawal ${withdrawalCode} to ${v.walletAddress.slice(0, 12)}... via ${v.method} (${v.network})`,
        referenceId: opId,
        createdAt: now,
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid,
        category: 'withdrawal',
        title: 'Withdrawal Submitted',
        message: `Your withdrawal request (${withdrawalCode}) for $${v.totalDeduction.toFixed(2)} via ${v.method} is under review.`,
        read: false,
        createdAt: now,
      });
    });

    return { withdrawalId: opId, withdrawalCode };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Insufficient') ||
        error.message.includes('Minimum') ||
        error.message.includes('Maximum') ||
        error.message.includes('Duplicate') ||
        error.message.includes('Invalid') ||
        error.message.includes('disabled'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `withdrawals/${opId}`);
  }
}

export async function createInvestmentPosition(params: {
  uid: string;
  planId: string;
  amount: number;
  acceptedTerms: boolean;
}): Promise<string> {
  const { uid, planId, amount, acceptedTerms } = params;
  if (!acceptedTerms) {
    throw new Error('You must acknowledge the risk disclosure and investment terms before investing.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Please enter a valid investment amount.');
  }

  const opId = generateSafeId('inv');
  const notifId = generateSafeId('notif');
  const invCode = `INV-${opId.slice(-6).toUpperCase()}`;
  const txCode = `TX-${opId.slice(-6).toUpperCase()}`;

  try {
    await runTransaction(db, async (tx) => {
      const walletRef = doc(db, 'wallets', uid);
      const planRef = doc(db, 'investmentPlans', planId);
      const [walletSnap, planSnap] = await Promise.all([tx.get(walletRef), tx.get(planRef)]);

      if (!planSnap.exists()) throw new Error('Investment plan not found.');
      const plan = planSnap.data() as InvestmentPlan;
      if (!plan.active) throw new Error('This investment plan is currently paused.');

      if (!walletSnap.exists()) throw new Error('Wallet record not found.');
      const wallet = walletSnap.data() as Wallet;

      const roundedAmount = Number(amount.toFixed(2));
      if (roundedAmount < plan.minAmount) {
        throw new Error(`Minimum investment for ${plan.name} is $${plan.minAmount.toFixed(2)}.`);
      }
      if (wallet.depositBalance < roundedAmount) {
        throw new Error('Insufficient Deposit Wallet balance. Please deposit funds first.');
      }

      const now = serverTimestamp();
      const startTs = Timestamp.now();
      const maturityTs = Timestamp.fromDate(new Date(Date.now() + plan.holdDays * 86400 * 1000));

      tx.update(walletRef, {
        depositBalance: Number((wallet.depositBalance - roundedAmount).toFixed(2)),
        activeInvestment: Number((wallet.activeInvestment + roundedAmount).toFixed(2)),
        totalInvested: Number((wallet.totalInvested + roundedAmount).toFixed(2)),
        lastOperationId: opId,
        updatedAt: now,
      });

      tx.set(doc(db, 'investments', opId), {
        id: opId,
        investmentCode: invCode,
        uid,
        planId: plan.id,
        planName: plan.name,
        planCode: plan.code,
        amount: roundedAmount,
        advertisedDailyRate: plan.advertisedDailyRate,
        holdDays: plan.holdDays,
        actualCreditedIncome: 0,
        status: 'active',
        acceptedTerms: true,
        startDate: startTs,
        maturityDate: maturityTs,
        createdAt: now,
        updatedAt: now,
      });

      tx.set(doc(db, 'transactions', opId), {
        id: opId,
        txCode,
        uid,
        type: 'Investment',
        amount: roundedAmount,
        currency: 'USDT',
        status: 'completed',
        description: `Activated ${plan.name} position (${invCode})`,
        referenceId: opId,
        createdAt: now,
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid,
        category: 'investment',
        title: 'Investment Activated',
        message: `${plan.name} position ${invCode} for $${roundedAmount.toFixed(2)} is now active.`,
        read: false,
        createdAt: now,
      });
    });

    return opId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Insufficient') ||
        error.message.includes('Minimum') ||
        error.message.includes('not found') ||
        error.message.includes('paused'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `investments/${opId}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'notifications', n.id), { read: true });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

// =============================================================================
// ADMIN OPERATIONS (Atomic + Audited)
// =============================================================================

async function findTransactionByReference(referenceId: string): Promise<Transaction | null> {
  const q = query(collection(db, 'transactions'), where('referenceId', '==', referenceId), limit(1));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].data() as Transaction;
}

export async function verifyDepositOnBlockchain(
  deposit: DepositRequest,
  appConfig?: AppConfig | null,
  persistStatusUpdate = true
): Promise<BlockchainVerificationResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Administrator authentication is required.');
  }
  const idToken = await currentUser.getIdToken();

  let activeConfig = appConfig;
  if (!activeConfig) {
    const cfgSnap = await getDoc(doc(db, 'appConfig', 'settings'));
    activeConfig = cfgSnap.exists() ? (cfgSnap.data() as AppConfig) : null;
  }

  const settings = getEffectiveDepositSettings(activeConfig);
  const methodCfg =
    deposit.method === 'USDT BEP20'
      ? settings.usdtBep20
      : deposit.method === 'Bitcoin BTC'
      ? settings.bitcoin
      : settings.litecoin;

  const hasScreenshot = Boolean(deposit.screenshotRef || deposit.screenshotData);

  const res = await fetch('/api/deposits/verify-blockchain', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      depositId: deposit.id,
      method: deposit.method,
      txHash: deposit.paymentTxId,
      receivingAddress: methodCfg.address || deposit.depositAddress,
      contractAddress: methodCfg.tokenContract || OFFICIAL_DEPOSIT_DEFAULTS.usdtBep20Contract,
      minDeposit: methodCfg.minDeposit,
      requiredConfirmations: methodCfg.requiredConfirmations,
      screenshotAttached: hasScreenshot,
      apiEndpoint: methodCfg.apiEndpoint,
      methodEnabled: methodCfg.enabled,
    }),
  });

  const payload = (await res.json()) as {
    ok?: boolean;
    unavailable?: boolean;
    error?: string;
    result?: BlockchainVerificationResult;
  };

  if (res.status === 503 || payload.unavailable) {
    throw new Error(
      payload.error || 'Blockchain Integration Unavailable – Deposit verification is currently unavailable.'
    );
  }
  if (!res.ok || !payload.ok || !payload.result) {
    throw new Error(payload.error || 'Blockchain verification failed.');
  }

  const result = payload.result;

  if (persistStatusUpdate && isDepositPendingStatus(deposit.status)) {
    let nextStatus: DepositStatus = deposit.status;
    if (result.passed) {
      nextStatus = 'PENDING REVIEW';
    } else if (!result.checks.transactionExists) {
      nextStatus = 'DETECTING';
    } else if (!result.checks.confirmationsMet) {
      nextStatus = 'CONFIRMING';
    }

    try {
      await updateDoc(doc(db, 'deposits', deposit.id), {
        status: nextStatus,
        blockchainVerified: result.passed,
        txHashVerified: result.checks.transactionExists && result.checks.txHashFormatValid,
        confirmations: result.confirmations,
        requiredConfirmations: result.requiredConfirmations,
        verifiedAmount: result.verifiedUsdAmount > 0 ? result.verifiedUsdAmount : null,
        verifiedCryptoAmount: result.detectedCryptoAmount > 0 ? result.detectedCryptoAmount : null,
        verifiedCryptoSymbol: result.detectedCryptoSymbol,
        verificationResult: result,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `deposits/${deposit.id}`);
    }
  }

  return result;
}

export async function adminApproveDeposit(
  depositId: string,
  adminUid: string,
  appConfig?: AppConfig | null
): Promise<BlockchainVerificationResult> {
  const depSnapPre = await getDoc(doc(db, 'deposits', depositId));
  if (!depSnapPre.exists()) {
    throw new Error('Deposit request not found.');
  }
  const preDep = depSnapPre.data() as DepositRequest;
  if (!isDepositPendingStatus(preDep.status)) {
    throw new Error('This deposit has already been processed.');
  }

  // Mandatory live server-side blockchain verification before approval
  const verification = await verifyDepositOnBlockchain(preDep, appConfig, false);
  if (!verification.passed || verification.verifiedUsdAmount <= 0) {
    await updateDoc(doc(db, 'deposits', depositId), {
      blockchainVerified: false,
      txHashVerified: verification.checks.transactionExists && verification.checks.txHashFormatValid,
      confirmations: verification.confirmations,
      requiredConfirmations: verification.requiredConfirmations,
      verifiedAmount: verification.verifiedUsdAmount > 0 ? verification.verifiedUsdAmount : null,
      verifiedCryptoAmount: verification.detectedCryptoAmount > 0 ? verification.detectedCryptoAmount : null,
      verifiedCryptoSymbol: verification.detectedCryptoSymbol,
      verificationResult: verification,
      updatedAt: serverTimestamp(),
    });
    throw new Error(`Approval blocked: ${verification.summary}`);
  }

  const linkedTx = await findTransactionByReference(depositId);
  const creditedUsd = Number(verification.verifiedUsdAmount.toFixed(2));

  try {
    await runTransaction(db, async (tx) => {
      const depRef = doc(db, 'deposits', depositId);
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) throw new Error('Deposit request not found.');
      const dep = depSnap.data() as DepositRequest;
      if (!isDepositPendingStatus(dep.status)) {
        throw new Error('This deposit has already been processed.');
      }

      const walletRef = doc(db, 'wallets', dep.uid);
      const cfgRef = doc(db, 'appConfig', 'settings');
      const refDocRef = doc(db, 'referrals', dep.uid);

      const [walletSnap, cfgSnap, refSnap] = await Promise.all([
        tx.get(walletRef),
        tx.get(cfgRef),
        tx.get(refDocRef),
      ]);
      if (!walletSnap.exists()) throw new Error('Target user wallet not found.');

      const wallet = walletSnap.data() as Wallet;
      const cfg = cfgSnap.exists() ? (cfgSnap.data() as AppConfig) : null;
      const bonusPercent = cfg ? cfg.referralBonusPercent : 5;

      let referrerWalletSnap = null;
      let referralBonus = 0;
      let referralRecord: ReferralRecord | null = null;
      if (refSnap.exists()) {
        referralRecord = refSnap.data() as ReferralRecord;
        if (referralRecord.status === 'registered' && bonusPercent > 0) {
          referralBonus = Number(((creditedUsd * bonusPercent) / 100).toFixed(2));
          referrerWalletSnap = await tx.get(doc(db, 'wallets', referralRecord.referrerUid));
        }
      }

      const now = serverTimestamp();

      // Update Deposit Request with verified blockchain data
      tx.update(depRef, {
        status: 'COMPLETED',
        verifiedAmount: creditedUsd,
        verifiedCryptoAmount: verification.detectedCryptoAmount,
        verifiedCryptoSymbol: verification.detectedCryptoSymbol,
        blockchainVerified: true,
        txHashVerified: true,
        confirmations: verification.confirmations,
        requiredConfirmations: verification.requiredConfirmations,
        verificationResult: verification,
        reviewedBy: adminUid,
        approvedAt: now,
        completedAt: now,
        updatedAt: now,
      });

      // Credit User Wallet using verified on-chain amount ONLY
      tx.update(walletRef, {
        depositBalance: Number((wallet.depositBalance + creditedUsd).toFixed(2)),
        totalDeposited: Number((wallet.totalDeposited + creditedUsd).toFixed(2)),
        updatedAt: now,
      });

      // Update linked pending Transaction (keep amount immutable per ledger rules, record verified amount in description)
      if (linkedTx) {
        tx.update(doc(db, 'transactions', linkedTx.id), {
          status: 'completed',
          description: `Completed ${dep.method} deposit · Credited $${creditedUsd.toFixed(2)} (${verification.detectedCryptoAmount} ${verification.detectedCryptoSymbol}) · TX ${dep.paymentTxId.slice(0, 16)}`,
        });
      }

      // Notify depositing user
      const userNotifId = generateSafeId('notif');
      tx.set(doc(db, 'notifications', userNotifId), {
        id: userNotifId,
        uid: dep.uid,
        category: 'deposit',
        title: 'Deposit Successful',
        message: `Deposit Successful! Your verified deposit of $${creditedUsd.toFixed(2)} (${verification.detectedCryptoAmount} ${verification.detectedCryptoSymbol}) has been credited to your wallet.`,
        read: false,
        createdAt: now,
      });

      // Process Referral Income if eligible
      if (referralRecord && referralBonus > 0 && referrerWalletSnap?.exists()) {
        const refWallet = referrerWalletSnap.data() as Wallet;
        const refTxId = generateSafeId('tx');
        const refNotifId = generateSafeId('notif');

        tx.update(doc(db, 'wallets', referralRecord.referrerUid), {
          earnBalance: Number((refWallet.earnBalance + referralBonus).toFixed(2)),
          totalReferralEarnings: Number((refWallet.totalReferralEarnings + referralBonus).toFixed(2)),
          updatedAt: now,
        });

        tx.update(refDocRef, {
          status: 'active',
          totalRewardEarned: Number((referralRecord.totalRewardEarned + referralBonus).toFixed(2)),
          updatedAt: now,
        });

        tx.set(doc(db, 'transactions', refTxId), {
          id: refTxId,
          txCode: `REF-${refTxId.slice(-6).toUpperCase()}`,
          uid: referralRecord.referrerUid,
          type: 'Referral Income',
          amount: referralBonus,
          currency: 'USDT',
          status: 'completed',
          description: `Referral bonus (${bonusPercent}%) from invited user deposit`,
          referenceId: dep.id,
          createdAt: now,
        });

        tx.set(doc(db, 'notifications', refNotifId), {
          id: refNotifId,
          uid: referralRecord.referrerUid,
          category: 'referral',
          title: 'Referral Reward Credited',
          message: `You earned $${referralBonus.toFixed(2)} referral income from a verified referral deposit.`,
          read: false,
          createdAt: now,
        });
      }

      // Admin Audit Log
      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'APPROVE_DEPOSIT',
        targetUid: dep.uid,
        previousValue: `deposit:${dep.depositCode || dep.id}:${dep.status}:req$${dep.amount}`,
        newValue: `deposit:${dep.depositCode || dep.id}:COMPLETED:verified$${creditedUsd} (${verification.confirmations} conf)`,
        createdAt: now,
      });
    });

    return verification;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already been processed') || error.message.includes('Approval blocked'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `deposits/${depositId}`);
  }
}

export async function adminRejectDeposit(
  depositId: string,
  adminUid: string,
  reason: string
): Promise<void> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Please provide a clear rejection reason.');
  }
  const linkedTx = await findTransactionByReference(depositId);

  try {
    await runTransaction(db, async (tx) => {
      const depRef = doc(db, 'deposits', depositId);
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) throw new Error('Deposit request not found.');
      const dep = depSnap.data() as DepositRequest;
      if (!isDepositPendingStatus(dep.status)) {
        throw new Error('This deposit has already been processed.');
      }

      const now = serverTimestamp();
      tx.update(depRef, {
        status: 'FAILED',
        rejectionReason: cleanReason.slice(0, 300),
        reviewedBy: adminUid,
        rejectedAt: now,
        updatedAt: now,
      });

      if (linkedTx) {
        tx.update(doc(db, 'transactions', linkedTx.id), {
          status: 'rejected',
          description: `Deposit failed: ${cleanReason.slice(0, 120)}`,
        });
      }

      const notifId = generateSafeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: dep.uid,
        category: 'deposit',
        title: 'Deposit Failed',
        message: `Deposit Failed. Your deposit request was rejected by Admin. Reason: ${cleanReason.slice(0, 200)}`,
        read: false,
        createdAt: now,
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'REJECT_DEPOSIT',
        targetUid: dep.uid,
        previousValue: `deposit:${dep.depositCode || dep.id}:${dep.status}`,
        newValue: `deposit:${dep.depositCode || dep.id}:FAILED (${cleanReason.slice(0, 100)})`,
        createdAt: now,
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already been processed')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${depositId}`);
  }
}

export interface AdminApproveWithdrawalResult {
  status: 'APPROVED' | 'BROADCASTED';
  payoutExecuted: boolean;
  unavailable: boolean;
  txHash?: string;
  message: string;
}

export async function adminApproveWithdrawal(
  withdrawalId: string,
  adminUid: string
): Promise<AdminApproveWithdrawalResult> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Administrator authentication is required.');
  }

  let wdrCode = withdrawalId;

  // Step 1: Atomically mark PENDING REVIEW -> APPROVED (verify reserved funds)
  try {
    await runTransaction(db, async (tx) => {
      const wdrRef = doc(db, 'withdrawals', withdrawalId);
      const wdrSnap = await tx.get(wdrRef);
      if (!wdrSnap.exists()) throw new Error('Withdrawal request not found.');
      const wdr = wdrSnap.data() as WithdrawalRequest;

      if (!isWithdrawalAwaitingReviewStatus(wdr.status) && wdr.status !== 'FAILED') {
        throw new Error('This withdrawal has already been reviewed.');
      }
      if (wdr.refunded) {
        throw new Error('Cannot approve a withdrawal whose funds have already been refunded.');
      }

      wdrCode = wdr.withdrawalCode || `WDR-${wdr.id.slice(-6).toUpperCase()}`;
      const now = serverTimestamp();

      tx.update(wdrRef, {
        status: 'APPROVED',
        reviewedBy: adminUid,
        approvedAt: now,
        updatedAt: now,
      });

      const notifId = generateSafeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: wdr.uid,
        category: 'withdrawal',
        title: 'Withdrawal Approved',
        message: `Your withdrawal request (${wdrCode}) for $${(wdr.totalDeduction ?? wdr.amount).toFixed(2)} has been approved and queued for blockchain payout.`,
        read: false,
        createdAt: now,
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'APPROVE_WITHDRAWAL',
        targetUid: wdr.uid,
        previousValue: `withdrawal:${wdrCode}:${wdr.status}:$${wdr.amount}`,
        newValue: `withdrawal:${wdrCode}:APPROVED`,
        createdAt: now,
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already been reviewed') || error.message.includes('refunded'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }

  // Step 2: Check genuine blockchain payout gateway via backend (NEVER fake TX hashes)
  const idToken = await currentUser.getIdToken();
  const payoutRes = await fetch('/api/withdrawals/execute-payout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ withdrawalId }),
  });

  const payoutJson = (await payoutRes.json()) as {
    ok?: boolean;
    unavailable?: boolean;
    txHash?: string;
    provider?: string;
    error?: string;
  };

  if (payoutRes.status === 503 || payoutJson.unavailable) {
    return {
      status: 'APPROVED',
      payoutExecuted: false,
      unavailable: true,
      message:
        payoutJson.error ||
        'Withdrawal Processing Unavailable – Blockchain payout integration is not configured.',
    };
  }

  if (!payoutRes.ok || !payoutJson.ok || !payoutJson.txHash) {
    return {
      status: 'APPROVED',
      payoutExecuted: false,
      unavailable: true,
      message:
        payoutJson.error ||
        'Withdrawal approved, but automated payout gateway did not execute. Enter a verified on-chain TX hash to complete.',
    };
  }

  // Gateway executed a real broadcast TX hash -> persist BROADCASTED status
  const now = serverTimestamp();
  await updateDoc(doc(db, 'withdrawals', withdrawalId), {
    status: 'BROADCASTED',
    payoutTxRef: payoutJson.txHash,
    payoutProvider: payoutJson.provider || 'Configured Payout Gateway',
    broadcastedAt: now,
    updatedAt: now,
  });

  return {
    status: 'BROADCASTED',
    payoutExecuted: true,
    unavailable: false,
    txHash: payoutJson.txHash,
    message: `Withdrawal ${wdrCode} broadcasted to blockchain (${payoutJson.txHash.slice(0, 18)}...).`,
  };
}

export async function adminCompleteWithdrawal(
  withdrawalId: string,
  adminUid: string,
  payoutTxRef: string
): Promise<BlockchainVerificationResult> {
  const cleanRef = payoutTxRef.trim();
  if (cleanRef.length < 16) {
    throw new Error('Please enter a genuine on-chain payout transaction hash.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Administrator authentication is required.');
  }

  // Mandatory live blockchain confirmation check before marking withdrawal COMPLETED
  const idToken = await currentUser.getIdToken();
  const verifyRes = await fetch('/api/withdrawals/verify-payout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ withdrawalId, txHash: cleanRef }),
  });

  const verifyJson = (await verifyRes.json()) as {
    ok?: boolean;
    unavailable?: boolean;
    error?: string;
    result?: BlockchainVerificationResult;
  };

  if (verifyRes.status === 503 || verifyJson.unavailable) {
    throw new Error(
      verifyJson.error ||
        'Blockchain Integration Unavailable – Payout verification is currently unavailable.'
    );
  }

  if (!verifyRes.ok || !verifyJson.ok || !verifyJson.result) {
    throw new Error(verifyJson.error || 'Unable to verify payout transaction on blockchain.');
  }

  const verification = verifyJson.result;
  if (!verification.passed) {
    throw new Error(`Completion blocked: ${verification.summary}`);
  }

  try {
    await runTransaction(db, async (tx) => {
      const wdrRef = doc(db, 'withdrawals', withdrawalId);
      const wdrSnap = await tx.get(wdrRef);
      if (!wdrSnap.exists()) throw new Error('Withdrawal request not found.');
      const wdr = wdrSnap.data() as WithdrawalRequest;

      if (isWithdrawalCompletedStatus(wdr.status) || isWithdrawalFailedOrRejectedStatus(wdr.status)) {
        throw new Error('This withdrawal has already reached a final state.');
      }

      const walletRef = doc(db, 'wallets', wdr.uid);
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists()) throw new Error('User wallet not found.');
      const wallet = walletSnap.data() as Wallet;

      const deductedTotal = Number((wdr.totalDeduction ?? wdr.amount).toFixed(2));
      const wdrCode = wdr.withdrawalCode || `WDR-${wdr.id.slice(-6).toUpperCase()}`;
      const now = serverTimestamp();

      tx.update(wdrRef, {
        status: 'COMPLETED',
        payoutTxRef: verification.txHash,
        blockchainVerified: true,
        confirmations: verification.confirmations,
        reviewedBy: adminUid,
        completedAt: now,
        updatedAt: now,
      });

      tx.update(walletRef, {
        totalWithdrawn: Number((wallet.totalWithdrawn + deductedTotal).toFixed(2)),
        updatedAt: now,
      });

      tx.update(doc(db, 'transactions', withdrawalId), {
        status: 'completed',
        description: `Completed ${wdr.method} withdrawal ${wdrCode} (TX: ${verification.txHash.slice(0, 20)}...)`,
      });

      const notifId = generateSafeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: wdr.uid,
        category: 'withdrawal',
        title: 'Withdrawal Completed',
        message: `Your withdrawal (${wdrCode}) of $${deductedTotal.toFixed(2)} via ${wdr.method} is completed on-chain. TX: ${verification.txHash.slice(0, 20)}...`,
        read: false,
        createdAt: now,
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'COMPLETE_WITHDRAWAL',
        targetUid: wdr.uid,
        previousValue: `withdrawal:${wdrCode}:${wdr.status}:$${deductedTotal}`,
        newValue: `withdrawal:${wdrCode}:COMPLETED:${verification.txHash.slice(0, 36)}`,
        createdAt: now,
      });
    });

    return verification;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('final state') || error.message.includes('Completion blocked'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminRejectWithdrawal(
  withdrawalId: string,
  adminUid: string,
  reason: string
): Promise<void> {
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Please provide a clear rejection reason before rejecting.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const wdrRef = doc(db, 'withdrawals', withdrawalId);
      const wdrSnap = await tx.get(wdrRef);
      if (!wdrSnap.exists()) throw new Error('Withdrawal request not found.');
      const wdr = wdrSnap.data() as WithdrawalRequest;

      if (isWithdrawalCompletedStatus(wdr.status)) {
        throw new Error('Completed withdrawals cannot be rejected or refunded.');
      }
      if (isWithdrawalFailedOrRejectedStatus(wdr.status) && wdr.refunded) {
        throw new Error('This withdrawal has already been rejected and refunded.');
      }
      if (wdr.refunded) {
        throw new Error('Reserved funds for this withdrawal were already refunded.');
      }

      const walletRef = doc(db, 'wallets', wdr.uid);
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists()) throw new Error('User wallet not found.');
      const wallet = walletSnap.data() as Wallet;

      const refundAmount = Number((wdr.totalDeduction ?? wdr.amount).toFixed(2));
      const wdrCode = wdr.withdrawalCode || `WDR-${wdr.id.slice(-6).toUpperCase()}`;
      const now = serverTimestamp();

      tx.update(wdrRef, {
        status: 'REJECTED',
        refunded: true,
        rejectionReason: cleanReason.slice(0, 300),
        reviewedBy: adminUid,
        rejectedAt: now,
        updatedAt: now,
      });

      // Safely release reserved funds back to available Earn Wallet balance (once only)
      tx.update(walletRef, {
        earnBalance: Number((wallet.earnBalance + refundAmount).toFixed(2)),
        updatedAt: now,
      });

      tx.update(doc(db, 'transactions', withdrawalId), {
        status: 'rejected',
        description: `Withdrawal ${wdrCode} rejected & refunded: ${cleanReason.slice(0, 120)}`,
      });

      const notifId = generateSafeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: wdr.uid,
        category: 'withdrawal',
        title: 'Withdrawal Rejected',
        message: `Withdrawal Rejected. Your reserved funds have been released back to your available wallet balance. Reason: ${cleanReason.slice(0, 180)}`,
        read: false,
        createdAt: now,
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'REJECT_WITHDRAWAL',
        targetUid: wdr.uid,
        previousValue: `withdrawal:${wdrCode}:${wdr.status}:$${refundAmount}`,
        newValue: `withdrawal:${wdrCode}:REJECTED_REFUNDED:$${refundAmount}`,
        createdAt: now,
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('already been') ||
        error.message.includes('Completed withdrawals') ||
        error.message.includes('already refunded'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminCreditInvestmentProfit(params: {
  investmentId: string;
  adminUid: string;
  profitAmount: number;
  markCompleted: boolean;
  returnPrincipalToDeposit: boolean;
}): Promise<void> {
  const { investmentId, adminUid, profitAmount, markCompleted, returnPrincipalToDeposit } = params;
  if (!Number.isFinite(profitAmount) || profitAmount < 0) {
    throw new Error('Profit amount must be zero or positive.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const invRef = doc(db, 'investments', investmentId);
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists()) throw new Error('Investment not found.');
      const inv = invSnap.data() as Investment;

      const walletRef = doc(db, 'wallets', inv.uid);
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists()) throw new Error('User wallet not found.');
      const wallet = walletSnap.data() as Wallet;

      const now = serverTimestamp();
      const roundedProfit = Number(profitAmount.toFixed(2));
      const nextEarn = Number((wallet.earnBalance + roundedProfit).toFixed(2));
      const nextTotalIncome = Number((wallet.totalInvestmentIncome + roundedProfit).toFixed(2));

      let nextActiveInv = wallet.activeInvestment;
      let nextCompletedInv = wallet.completedInvestment;
      let nextDepositBal = wallet.depositBalance;

      if (markCompleted && inv.status === 'active') {
        nextActiveInv = Math.max(0, Number((wallet.activeInvestment - inv.amount).toFixed(2)));
        nextCompletedInv = Number((wallet.completedInvestment + inv.amount).toFixed(2));
        if (returnPrincipalToDeposit) {
          nextDepositBal = Number((wallet.depositBalance + inv.amount).toFixed(2));
        }
      }

      tx.update(invRef, {
        actualCreditedIncome: Number((inv.actualCreditedIncome + roundedProfit).toFixed(2)),
        status: markCompleted ? 'completed' : inv.status,
        updatedAt: now,
      });

      tx.update(walletRef, {
        earnBalance: nextEarn,
        totalInvestmentIncome: nextTotalIncome,
        activeInvestment: nextActiveInv,
        completedInvestment: nextCompletedInv,
        depositBalance: nextDepositBal,
        updatedAt: now,
      });

      if (roundedProfit > 0) {
        const txId = generateSafeId('tx');
        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          txCode: `PRF-${txId.slice(-6).toUpperCase()}`,
          uid: inv.uid,
          type: 'Investment Profit',
          amount: roundedProfit,
          currency: 'USDT',
          status: 'completed',
          description: `Verified profit credited for ${inv.planName} (${inv.investmentCode})`,
          referenceId: inv.id,
          createdAt: now,
        });

        const notifId = generateSafeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: inv.uid,
          category: 'investment',
          title: 'Actual Income Credited',
          message: `$${roundedProfit.toFixed(2)} verified return was credited to your Earn Wallet from ${inv.investmentCode}.`,
          read: false,
          createdAt: now,
        });
      }

      if (markCompleted && returnPrincipalToDeposit) {
        const retTxId = generateSafeId('tx');
        tx.set(doc(db, 'transactions', retTxId), {
          id: retTxId,
          txCode: `TRN-${retTxId.slice(-6).toUpperCase()}`,
          uid: inv.uid,
          type: 'Wallet Transfer',
          amount: inv.amount,
          currency: 'USDT',
          status: 'completed',
          description: `Principal returned on completion of ${inv.investmentCode}`,
          referenceId: inv.id,
          createdAt: now,
        });
      }

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: markCompleted ? 'COMPLETE_AND_CREDIT_INVESTMENT' : 'CREDIT_INVESTMENT_PROFIT',
        targetUid: inv.uid,
        previousValue: `inv:${inv.investmentCode}:income:$${inv.actualCreditedIncome}`,
        newValue: `inv:${inv.investmentCode}:+$${roundedProfit}:status:${markCompleted ? 'completed' : inv.status}`,
        createdAt: now,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `investments/${investmentId}`);
  }
}

export async function adminAdjustUserBalance(params: {
  targetUid: string;
  adminUid: string;
  walletField: 'depositBalance' | 'earnBalance';
  operation: 'credit' | 'debit';
  amount: number;
  reason: string;
}): Promise<void> {
  const { targetUid, adminUid, walletField, operation, amount, reason } = params;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Adjustment amount must be greater than zero.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const walletRef = doc(db, 'wallets', targetUid);
      const walletSnap = await tx.get(walletRef);
      if (!walletSnap.exists()) throw new Error('User wallet not found.');
      const wallet = walletSnap.data() as Wallet;

      const currentVal = wallet[walletField];
      const rounded = Number(amount.toFixed(2));
      const nextVal =
        operation === 'credit'
          ? Number((currentVal + rounded).toFixed(2))
          : Number((currentVal - rounded).toFixed(2));

      if (nextVal < 0) {
        throw new Error(`Cannot debit $${rounded.toFixed(2)}: insufficient ${walletField}.`);
      }

      const now = serverTimestamp();
      tx.update(walletRef, {
        [walletField]: nextVal,
        updatedAt: now,
      });

      const txId = generateSafeId('tx');
      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        txCode: `ADJ-${txId.slice(-6).toUpperCase()}`,
        uid: targetUid,
        type: 'Admin Adjustment',
        amount: rounded,
        currency: 'USDT',
        status: 'completed',
        description: `Admin ${operation} (${walletField === 'depositBalance' ? 'Deposit Wallet' : 'Earn Wallet'}): ${reason.trim().slice(0, 180)}`,
        referenceId: txId,
        createdAt: now,
      });

      const logId = generateSafeId('log');
      tx.set(doc(db, 'adminLogs', logId), {
        id: logId,
        adminUid,
        actionType: 'ADMIN_WALLET_ADJUSTMENT',
        targetUid,
        previousValue: `${walletField}:$${currentVal.toFixed(2)}`,
        newValue: `${walletField}:$${nextVal.toFixed(2)} (${operation} $${rounded.toFixed(2)})`,
        createdAt: now,
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('insufficient')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `wallets/${targetUid}`);
  }
}

export async function adminUpdateUserAccount(params: {
  targetUid: string;
  adminUid: string;
  fullName: string;
  status: 'active' | 'suspended';
}): Promise<void> {
  const { targetUid, adminUid, fullName, status } = params;
  const cleanName = fullName.trim();
  if (cleanName.length < 2) throw new Error('Full name must be at least 2 characters.');

  try {
    const userRef = doc(db, 'users', targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('User not found.');
    const prev = snap.data() as UserProfile;

    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.update(userRef, {
      fullName: cleanName,
      status,
      updatedAt: now,
    });

    batch.update(doc(db, 'publicProfiles', targetUid), {
      fullName: cleanName,
      updatedAt: now,
    });

    const logId = generateSafeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'UPDATE_USER_PROFILE',
      targetUid,
      previousValue: `${prev.fullName} (${prev.status})`,
      newValue: `${cleanName} (${status})`,
      createdAt: now,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSaveInvestmentPlan(
  plan: Omit<InvestmentPlan, 'updatedAt'>,
  adminUid: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.set(doc(db, 'investmentPlans', plan.id), {
      ...plan,
      updatedAt: now,
    });
    const logId = generateSafeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'UPDATE_INVESTMENT_PLAN',
      targetUid: plan.id,
      previousValue: plan.name,
      newValue: `min:$${plan.minAmount}, hold:${plan.holdDays}d, rate:${plan.advertisedDailyRate}%, active:${plan.active}`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `investmentPlans/${plan.id}`);
  }
}

export async function adminSaveAppConfig(
  config: Omit<AppConfig, 'id' | 'updatedAt'>,
  adminUid: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.set(doc(db, 'appConfig', 'settings'), {
      id: 'settings',
      ...config,
      updatedAt: now,
    });
    const logId = generateSafeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'UPDATE_APP_CONFIG',
      targetUid: 'settings',
      previousValue: 'settings',
      newValue: `minDep:$${config.minDeposit}, minWdr:$${config.minWithdrawal}, ref:${config.referralBonusPercent}%, R1:$${config.rank1Reward}, R2:$${config.rank2Reward}, R3:$${config.rank3Reward}, R4-10:$${config.rank4To10Reward}`,
      createdAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appConfig/settings');
  }
}

export async function adminRecalculateWeeklyRankings(adminUid: string): Promise<RankingEntry[]> {
  const { weekId, start, end } = getCurrentWeekWindow();
  try {
    const [cfgSnap, depSnap, txSnap, paidSnap] = await Promise.all([
      getDoc(doc(db, 'appConfig', 'settings')),
      getDocs(query(collection(db, 'deposits'), where('status', 'in', ['approved', 'COMPLETED']), limit(500))),
      getDocs(
        query(
          collection(db, 'transactions'),
          where('status', '==', 'completed'),
          limit(500)
        )
      ),
      getDocs(query(collection(db, 'weeklyRewards'), where('weekId', '==', weekId), limit(100))),
    ]);

    const cfg = cfgSnap.exists() ? (cfgSnap.data() as AppConfig) : null;
    const paidSet = new Set(paidSnap.docs.map((d) => (d.data() as WeeklyRewardRecord).uid));
    const totals = new Map<string, number>();

    for (const d of depSnap.docs) {
      const dep = d.data() as DepositRequest;
      const dt = toDate(dep.updatedAt) || toDate(dep.createdAt);
      if (dt && dt >= start && dt <= end) {
        totals.set(dep.uid, (totals.get(dep.uid) || 0) + (dep.verifiedAmount ?? dep.amount));
      }
    }

    const earnTypes = new Set(['Investment Profit', 'Referral Income']);
    for (const d of txSnap.docs) {
      const item = d.data() as Transaction;
      if (!earnTypes.has(item.type)) continue;
      const dt = toDate(item.createdAt);
      if (dt && dt >= start && dt <= end) {
        totals.set(item.uid, (totals.get(item.uid) || 0) + item.amount);
      }
    }

    const sorted = Array.from(totals.entries())
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50);

    const batch = writeBatch(db);
    const now = serverTimestamp();
    const results: RankingEntry[] = [];

    sorted.forEach(([uid, eligibleAmount], idx) => {
      const rank = idx + 1;
      let rewardAmount = 0;
      if (rank === 1) rewardAmount = cfg ? cfg.rank1Reward : 5;
      else if (rank === 2) rewardAmount = cfg ? cfg.rank2Reward : 3;
      else if (rank === 3) rewardAmount = cfg ? cfg.rank3Reward : 2;
      else if (rank >= 4 && rank <= 10) rewardAmount = cfg ? cfg.rank4To10Reward : 1;

      const docId = `${weekId}_${uid}`;
      const entry = {
        id: docId,
        weekId,
        uid,
        eligibleAmount: Number(eligibleAmount.toFixed(2)),
        rank,
        rewardAmount,
        rewardPaid: paidSet.has(uid),
        updatedAt: now,
      };
      batch.set(doc(db, 'rankings', docId), entry);
      results.push({ ...entry, updatedAt: Timestamp.now() });
    });

    const logId = generateSafeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'RECALCULATE_WEEKLY_RANKINGS',
      targetUid: weekId,
      previousValue: 'snapshot',
      newValue: `ranked:${results.length}`,
      createdAt: now,
    });

    await batch.commit();
    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rankings');
  }
}

export async function adminDistributeWeeklyRewards(adminUid: string): Promise<number> {
  const { weekId } = getCurrentWeekWindow();
  const q = query(collection(db, 'rankings'), where('weekId', '==', weekId), limit(20));
  const rankSnap = await getDocs(q);
  const candidates = rankSnap.docs
    .map((d) => d.data() as RankingEntry)
    .filter((r) => r.rank <= 10 && r.rewardAmount > 0 && !r.rewardPaid);

  let paidCount = 0;
  for (const candidate of candidates) {
    const rewardId = `${weekId}_${candidate.uid}`;
    try {
      await runTransaction(db, async (tx) => {
        const rewardRef = doc(db, 'weeklyRewards', rewardId);
        const existingReward = await tx.get(rewardRef);
        if (existingReward.exists()) {
          return; // Duplicate reward prevention
        }

        const walletRef = doc(db, 'wallets', candidate.uid);
        const walletSnap = await tx.get(walletRef);
        if (!walletSnap.exists()) return;
        const wallet = walletSnap.data() as Wallet;

        const now = serverTimestamp();
        tx.set(rewardRef, {
          id: rewardId,
          weekId,
          uid: candidate.uid,
          rank: candidate.rank,
          amount: candidate.rewardAmount,
          distributedBy: adminUid,
          createdAt: now,
        });

        tx.update(walletRef, {
          earnBalance: Number((wallet.earnBalance + candidate.rewardAmount).toFixed(2)),
          totalWeeklyRewards: Number((wallet.totalWeeklyRewards + candidate.rewardAmount).toFixed(2)),
          updatedAt: now,
        });

        tx.update(doc(db, 'rankings', candidate.id), {
          rewardPaid: true,
          updatedAt: now,
        });

        const txId = generateSafeId('tx');
        tx.set(doc(db, 'transactions', txId), {
          id: txId,
          txCode: `RNK-${txId.slice(-6).toUpperCase()}`,
          uid: candidate.uid,
          type: 'Weekly Reward',
          amount: candidate.rewardAmount,
          currency: 'USDT',
          status: 'completed',
          description: `Weekly Leaderboard Rank #${candidate.rank} reward (${weekId})`,
          referenceId: rewardId,
          createdAt: now,
        });

        const notifId = generateSafeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: candidate.uid,
          category: 'rank',
          title: 'Weekly Reward Credited',
          message: `Rank #${candidate.rank} earned $${candidate.rewardAmount.toFixed(2)} for week ${weekId}.`,
          read: false,
          createdAt: now,
        });

        paidCount += 1;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `weeklyRewards/${rewardId}`);
    }
  }

  if (paidCount > 0) {
    const logId = generateSafeId('log');
    await setDoc(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'DISTRIBUTE_WEEKLY_REWARDS',
      targetUid: weekId,
      previousValue: 'unpaid',
      newValue: `paidCount:${paidCount}`,
      createdAt: serverTimestamp(),
    });
  }

  return paidCount;
}

export async function adminSendNotification(params: {
  adminUid: string;
  targetUids: string[];
  title: string;
  message: string;
  category?: AppNotification['category'];
}): Promise<void> {
  const { adminUid, targetUids, title, message, category = 'announcement' } = params;
  const cleanTitle = title.trim();
  const cleanMsg = message.trim();
  if (cleanTitle.length < 2 || cleanMsg.length < 2) {
    throw new Error('Title and message are required.');
  }
  if (targetUids.length === 0) {
    throw new Error('Select at least one recipient.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const uid of targetUids.slice(0, 200)) {
    const notifId = generateSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      uid,
      category,
      title: cleanTitle.slice(0, 120),
      message: cleanMsg.slice(0, 500),
      read: false,
      createdAt: now,
    });
  }

  const logId = generateSafeId('log');
  batch.set(doc(db, 'adminLogs', logId), {
    id: logId,
    adminUid,
    actionType: 'SEND_ANNOUNCEMENT',
    targetUid: targetUids.length === 1 ? targetUids[0] : `BROADCAST_${targetUids.length}`,
    previousValue: 'none',
    newValue: cleanTitle.slice(0, 120),
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications');
  }
}

// =============================================================================
// SETTINGS: SAVED PAYOUT WALLETS, SECURITY & 2FA, SESSIONS, SUPPORT, PRIVACY
// =============================================================================

export async function addUserSavedWallet(params: {
  uid: string;
  currency: CryptoMethod;
  label?: string;
  walletAddress: string;
}): Promise<string> {
  const { uid, currency, label, walletAddress } = params;
  const cleanAddr = walletAddress.trim();
  if (!validateCryptoWalletAddress(currency, cleanAddr)) {
    throw new Error(`Invalid ${currency} wallet address format.`);
  }
  const cleanLabel = label?.trim().slice(0, 60) || null;
  const id = generateSafeId('wal');
  const now = serverTimestamp();

  try {
    await setDoc(doc(db, 'userWallets', id), {
      id,
      uid,
      currency,
      network: getWalletNetwork(currency),
      label: cleanLabel,
      walletAddress: cleanAddr,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userWallets/${id}`);
  }
}

export async function updateUserSavedWallet(params: {
  id: string;
  currency: CryptoMethod;
  label?: string;
  walletAddress: string;
}): Promise<void> {
  const { id, currency, label, walletAddress } = params;
  const cleanAddr = walletAddress.trim();
  if (!validateCryptoWalletAddress(currency, cleanAddr)) {
    throw new Error(`Invalid ${currency} wallet address format.`);
  }
  const cleanLabel = label?.trim().slice(0, 60) || null;

  try {
    await updateDoc(doc(db, 'userWallets', id), {
      currency,
      network: getWalletNetwork(currency),
      label: cleanLabel,
      walletAddress: cleanAddr,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userWallets/${id}`);
  }
}

export async function deleteUserSavedWallet(walletId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'userWallets', walletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userWallets/${walletId}`);
  }
}

export async function createSecurityAlertNotification(
  uid: string,
  title: string,
  message: string
): Promise<void> {
  const notifId = generateSafeId('notif');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      uid,
      category: 'security',
      title: title.slice(0, 120),
      message: message.slice(0, 500),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `notifications/${notifId}`);
  }
}

export async function recordCurrentSessionAndSecurity(uid: string, sessionId: string): Promise<UserSecurity> {
  const device = getClientDeviceInfo();
  const secRef = doc(db, 'userSecurity', uid);
  const sessRef = doc(db, 'userSessions', sessionId);
  const now = serverTimestamp();

  try {
    const [secSnap, sessSnap] = await Promise.all([getDoc(secRef), getDoc(sessRef)]);

    if (!secSnap.exists()) {
      await setDoc(secRef, {
        uid,
        twoFactorEnabled: false,
        twoFactorMethod: 'totp',
        lastLoginAt: now,
        lastLoginDevice: device.deviceName,
        sessionVersion: 1,
        updatedAt: now,
      });
    } else {
      await updateDoc(secRef, {
        lastLoginAt: now,
        lastLoginDevice: device.deviceName,
        updatedAt: now,
      });
    }

    if (!sessSnap.exists()) {
      await setDoc(sessRef, {
        id: sessionId,
        uid,
        deviceName: device.deviceName,
        browser: device.browser,
        os: device.os,
        status: 'active',
        lastActiveAt: now,
        createdAt: now,
      });
    } else {
      const existing = sessSnap.data() as UserSession;
      if (existing.status === 'active') {
        await updateDoc(sessRef, {
          deviceName: device.deviceName,
          lastActiveAt: now,
        });
      }
    }

    const refreshed = await getDoc(secRef);
    return refreshed.data() as UserSecurity;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userSecurity/${uid}`);
  }
}

export async function enrollTwoFactorSecret(uid: string): Promise<string> {
  const secret = generateTotpSecret(20);
  const now = serverTimestamp();
  const secretRef = doc(db, 'userSecuritySecrets', uid);
  try {
    const existing = await getDoc(secretRef);
    if (existing.exists()) {
      await updateDoc(secretRef, {
        totpSecret: secret,
        updatedAt: now,
      });
    } else {
      await setDoc(secretRef, {
        uid,
        totpSecret: secret,
        createdAt: now,
        updatedAt: now,
      });
    }
    return secret;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userSecuritySecrets/${uid}`);
  }
}

export async function getMyTotpSecret(uid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'userSecuritySecrets', uid));
    if (!snap.exists()) return null;
    return (snap.data() as UserSecuritySecret).totpSecret;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `userSecuritySecrets/${uid}`);
  }
}

export async function enableTwoFactor(uid: string, code: string): Promise<void> {
  const secret = await getMyTotpSecret(uid);
  if (!secret) {
    throw new Error('Generate your 2FA secret key first.');
  }
  const ok = await verifyTotpCode(secret, code);
  if (!ok) {
    throw new Error('Invalid 6-digit authenticator verification code.');
  }

  try {
    await updateDoc(doc(db, 'userSecurity', uid), {
      twoFactorEnabled: true,
      twoFactorMethod: 'totp',
      updatedAt: serverTimestamp(),
    });
    await createSecurityAlertNotification(
      uid,
      'Two-Factor Authentication Enabled',
      'TOTP 2FA protection is now active on your NVIDIA account.'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userSecurity/${uid}`);
  }
}

export async function disableTwoFactor(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'userSecurity', uid), {
      twoFactorEnabled: false,
      updatedAt: serverTimestamp(),
    });
    const secretRef = doc(db, 'userSecuritySecrets', uid);
    const snap = await getDoc(secretRef);
    if (snap.exists()) {
      await deleteDoc(secretRef);
    }
    await createSecurityAlertNotification(
      uid,
      'Two-Factor Authentication Disabled',
      '2FA verification was turned off for your NVIDIA account.'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userSecurity/${uid}`);
  }
}

export async function revokeUserSession(sessionId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'userSessions', sessionId), {
      status: 'revoked',
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userSessions/${sessionId}`);
  }
}

export async function logoutAllDevices(uid: string, sessions: UserSession[]): Promise<void> {
  try {
    const secRef = doc(db, 'userSecurity', uid);
    const secSnap = await getDoc(secRef);
    const currentVersion = secSnap.exists() ? (secSnap.data() as UserSecurity).sessionVersion : 1;
    const now = serverTimestamp();

    const batch = writeBatch(db);
    if (secSnap.exists()) {
      batch.update(secRef, {
        sessionVersion: currentVersion + 1,
        updatedAt: now,
      });
    } else {
      const device = getClientDeviceInfo();
      batch.set(secRef, {
        uid,
        twoFactorEnabled: false,
        twoFactorMethod: 'totp',
        lastLoginAt: now,
        lastLoginDevice: device.deviceName,
        sessionVersion: 2,
        updatedAt: now,
      });
    }

    for (const s of sessions) {
      if (s.status === 'active') {
        batch.update(doc(db, 'userSessions', s.id), {
          status: 'revoked',
          lastActiveAt: now,
        });
      }
    }

    const notifId = generateSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      uid,
      category: 'security',
      title: 'Signed Out From All Devices',
      message: 'All active NVIDIA device sessions were revoked.',
      read: false,
      createdAt: now,
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userSecurity/${uid}`);
  }
}

export async function createSupportTicket(params: {
  uid: string;
  userName: string;
  userEmail: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
}): Promise<string> {
  const { uid, userName, userEmail, category, subject, description } = params;
  const cleanSubject = subject.trim();
  const cleanDesc = description.trim();
  if (cleanSubject.length < 3 || cleanSubject.length > 140) {
    throw new Error('Ticket subject must be between 3 and 140 characters.');
  }
  if (cleanDesc.length < 5 || cleanDesc.length > 2000) {
    throw new Error('Please describe your issue (5–2000 characters).');
  }

  const ticketId = generateSafeId('tkt');
  const msgId = generateSafeId('msg');
  const ticketCode = `NV-${ticketId.slice(-6).toUpperCase()}`;
  const now = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'supportTickets', ticketId), {
    id: ticketId,
    ticketCode,
    uid,
    userName: userName.trim().slice(0, 80) || 'NVIDIA Member',
    userEmail: userEmail.trim().slice(0, 160),
    category,
    subject: cleanSubject,
    description: cleanDesc,
    status: 'Open',
    unreadForUser: 0,
    unreadForAdmin: 1,
    lastMessageAt: now,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'supportMessages', msgId), {
    id: msgId,
    ticketId,
    ticketUid: uid,
    senderId: uid,
    senderRole: 'user',
    senderName: userName.trim().slice(0, 80) || 'NVIDIA Member',
    message: cleanDesc,
    readStatus: false,
    createdAt: now,
  });

  try {
    await batch.commit();
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `supportTickets/${ticketId}`);
  }
}

export async function sendSupportMessage(params: {
  ticketId: string;
  ticketUid: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  message: string;
}): Promise<void> {
  const { ticketId, ticketUid, senderId, senderRole, senderName, message } = params;
  const cleanMsg = message.trim();
  if (!cleanMsg || cleanMsg.length > 2000) {
    throw new Error('Message must be between 1 and 2000 characters.');
  }

  const msgId = generateSafeId('msg');
  const ticketRef = doc(db, 'supportTickets', ticketId);
  const now = serverTimestamp();

  try {
    const ticketSnap = await getDoc(ticketRef);
    if (!ticketSnap.exists()) throw new Error('Support ticket not found.');
    const ticket = ticketSnap.data() as SupportTicket;

    const batch = writeBatch(db);
    batch.set(doc(db, 'supportMessages', msgId), {
      id: msgId,
      ticketId,
      ticketUid,
      senderId,
      senderRole,
      senderName: senderName.trim().slice(0, 80) || (senderRole === 'admin' ? 'NVIDIA Support' : 'Member'),
      message: cleanMsg,
      readStatus: false,
      createdAt: now,
    });

    if (senderRole === 'admin') {
      batch.update(ticketRef, {
        status: ticket.status === 'Closed' ? 'Closed' : 'Replied',
        unreadForUser: ticket.unreadForUser + 1,
        lastMessageAt: now,
        updatedAt: now,
      });

      const notifId = generateSafeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: ticketUid,
        category: 'support',
        title: `Support Reply (${ticket.ticketCode})`,
        message: cleanMsg.slice(0, 200),
        read: false,
        createdAt: now,
      });
    } else {
      batch.update(ticketRef, {
        status: ticket.status === 'Closed' || ticket.status === 'Resolved' ? 'Open' : ticket.status,
        unreadForAdmin: ticket.unreadForAdmin + 1,
        lastMessageAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `supportMessages/${msgId}`);
  }
}

export async function markSupportTicketRead(
  ticketId: string,
  viewerRole: 'user' | 'admin',
  messages: SupportMessage[]
): Promise<void> {
  const oppositeRole = viewerRole === 'user' ? 'admin' : 'user';
  const unreadMsgs = messages.filter((m) => m.senderRole === oppositeRole && !m.readStatus);
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'supportTickets', ticketId), {
    ...(viewerRole === 'user' ? { unreadForUser: 0 } : { unreadForAdmin: 0 }),
    updatedAt: now,
  });

  for (const m of unreadMsgs) {
    batch.update(doc(db, 'supportMessages', m.id), { readStatus: true });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${ticketId}`);
  }
}

export async function updateSupportTicketStatus(params: {
  ticketId: string;
  status: SupportTicketStatus;
  actorRole: 'user' | 'admin';
  adminUid?: string;
}): Promise<void> {
  const { ticketId, status, actorRole, adminUid } = params;
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'supportTickets', ticketId), {
    status,
    updatedAt: now,
  });

  if (actorRole === 'admin' && adminUid) {
    const logId = generateSafeId('log');
    batch.set(doc(db, 'adminLogs', logId), {
      id: logId,
      adminUid,
      actionType: 'UPDATE_SUPPORT_TICKET',
      targetUid: ticketId,
      previousValue: 'ticket',
      newValue: `status:${status}`,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${ticketId}`);
  }
}

export async function submitAccountDeletionRequest(params: {
  uid: string;
  userId8: string;
  email: string;
  reason: string;
}): Promise<void> {
  const { uid, userId8, email, reason } = params;
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.set(doc(db, 'accountDeletionRequests', uid), {
    id: uid,
    uid,
    userId8,
    email,
    reason: reason.trim().slice(0, 500),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  });

  batch.update(doc(db, 'users', uid), {
    deletionRequested: true,
    updatedAt: now,
  });

  const notifId = generateSafeId('notif');
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    uid,
    category: 'security',
    title: 'Account Deletion Request Submitted',
    message: 'Your account deletion request has been logged for compliance review.',
    read: false,
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accountDeletionRequests/${uid}`);
  }
}

export async function adminUpdateDeletionRequestStatus(
  uid: string,
  adminUid: string,
  status: 'pending' | 'reviewed' | 'completed'
): Promise<void> {
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.update(doc(db, 'accountDeletionRequests', uid), {
    status,
    updatedAt: now,
  });
  const logId = generateSafeId('log');
  batch.set(doc(db, 'adminLogs', logId), {
    id: logId,
    adminUid,
    actionType: 'UPDATE_DELETION_REQUEST',
    targetUid: uid,
    previousValue: 'deletionRequest',
    newValue: `status:${status}`,
    createdAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accountDeletionRequests/${uid}`);
  }
}

