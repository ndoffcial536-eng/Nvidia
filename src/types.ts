import type { Timestamp } from 'firebase/firestore';

export type AppPage =
  | 'home'
  | 'invest'
  | 'wallet'
  | 'rank'
  | 'profile'
  | 'settings'
  | 'support'
  | 'deposit'
  | 'withdraw'
  | 'refer'
  | 'transactions'
  | 'notifications'
  | 'admin';

export type SettingsSection =
  | 'hub'
  | 'profile'
  | 'account'
  | 'security'
  | 'wallets'
  | 'notifications'
  | 'language'
  | 'appearance'
  | 'support'
  | 'privacy'
  | 'about';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type LanguageCode = 'en' | 'ne';
export type CryptoMethod = 'USDT BEP20' | 'Bitcoin BTC' | 'Litecoin LTC';

export type TransactionType =
  | 'Deposit'
  | 'Withdrawal'
  | 'Investment'
  | 'Investment Profit'
  | 'Referral Income'
  | 'Weekly Reward'
  | 'Wallet Transfer'
  | 'Admin Adjustment';

export interface NotificationCategoryPrefs {
  depositSuccessful: boolean;
  depositPending: boolean;
  depositRejected: boolean;
  withdrawalSuccessful: boolean;
  withdrawalPending: boolean;
  withdrawalRejected: boolean;
  investmentUpdates: boolean;
  dailyEarnings: boolean;
  referralRewards: boolean;
  rankingUpdates: boolean;
  adminAnnouncements: boolean;
  securityAlerts: boolean;
  promotionalNotifications: boolean;
}

export const DEFAULT_NOTIFICATION_CATEGORIES: NotificationCategoryPrefs = {
  depositSuccessful: true,
  depositPending: true,
  depositRejected: true,
  withdrawalSuccessful: true,
  withdrawalPending: true,
  withdrawalRejected: true,
  investmentUpdates: true,
  dailyEarnings: true,
  referralRewards: true,
  rankingUpdates: true,
  adminAnnouncements: true,
  securityAlerts: true,
  promotionalNotifications: false,
};

export interface UserProfile {
  uid: string;
  userId8: string;
  fullName: string;
  username?: string | null;
  email: string;
  phone?: string | null;
  country?: string | null;
  referralCode: string;
  referredByUid?: string | null;
  referredByCode?: string | null;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  avatarUrl?: string | null;
  profileVisible?: boolean;
  deletionRequested?: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PublicProfile {
  uid: string;
  userId8: string;
  fullName: string;
  username?: string | null;
  referralCode: string;
  avatarUrl?: string | null;
  updatedAt: Timestamp;
}

export interface UserPreference {
  uid: string;
  theme: ThemeMode;
  language: LanguageCode | string;
  notificationsEnabled: boolean;
  hideBalances: boolean;
  profileVisible?: boolean;
  notificationCategories?: NotificationCategoryPrefs;
  updatedAt: Timestamp;
}

export interface UserSavedWallet {
  id: string;
  uid: string;
  currency: CryptoMethod;
  network: 'BEP20' | 'BTC' | 'LTC';
  label?: string | null;
  walletAddress: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserSecurity {
  uid: string;
  twoFactorEnabled: boolean;
  twoFactorMethod: 'totp' | 'email';
  lastLoginAt: Timestamp;
  lastLoginDevice: string;
  sessionVersion: number;
  updatedAt: Timestamp;
}

export interface UserSecuritySecret {
  uid: string;
  totpSecret: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserSession {
  id: string;
  uid: string;
  deviceName: string;
  browser: string;
  os: string;
  status: 'active' | 'revoked';
  lastActiveAt: Timestamp;
  createdAt: Timestamp;
}

export type SupportTicketStatus = 'Open' | 'In Progress' | 'Replied' | 'Resolved' | 'Closed';
export type SupportTicketCategory = 'General' | 'Deposit' | 'Withdrawal' | 'Investment' | 'Security' | 'Account';

export interface SupportTicket {
  id: string;
  ticketCode: string;
  uid: string;
  userName: string;
  userEmail: string;
  category: SupportTicketCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  unreadForUser: number;
  unreadForAdmin: number;
  lastMessageAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  ticketUid: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  message: string;
  readStatus: boolean;
  createdAt: Timestamp;
}

export interface AccountDeletionRequest {
  id: string;
  uid: string;
  userId8: string;
  email: string;
  reason: string;
  status: 'pending' | 'reviewed' | 'completed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Wallet {
  uid: string;
  depositBalance: number;
  earnBalance: number;
  activeInvestment: number;
  completedInvestment: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalInvested: number;
  totalInvestmentIncome: number;
  totalReferralEarnings: number;
  totalWeeklyRewards: number;
  lastOperationId?: string | null;
  updatedAt: Timestamp;
}

export interface InvestmentPlan {
  id: string;
  code: 'SPOT' | 'FUTURES';
  name: string;
  minAmount: number;
  holdDays: number;
  advertisedDailyRate: number;
  principalLocked: boolean;
  feePercent: number;
  riskDisclosure: string;
  active: boolean;
  updatedAt: Timestamp;
}

export interface Investment {
  id: string;
  investmentCode: string;
  uid: string;
  planId: string;
  planName: string;
  planCode: 'SPOT' | 'FUTURES';
  amount: number;
  advertisedDailyRate: number;
  holdDays: number;
  actualCreditedIncome: number;
  status: 'active' | 'completed' | 'suspended';
  acceptedTerms: boolean;
  startDate: Timestamp;
  maturityDate: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Transaction {
  id: string;
  txCode: string;
  uid: string;
  type: TransactionType;
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'rejected';
  description: string;
  referenceId?: string | null;
  createdAt: Timestamp;
}

export type DepositStatus =
  | 'PENDING REVIEW'
  | 'DETECTING'
  | 'CONFIRMING'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED'
  | 'pending'
  | 'approved'
  | 'rejected';

export interface VerificationCheckFlags {
  txHashFormatValid: boolean;
  blockchainApiAvailable: boolean;
  transactionExists: boolean;
  correctNetwork: boolean;
  correctReceivingAddress: boolean;
  correctTokenContract: boolean;
  amountVerified: boolean;
  confirmationsMet: boolean;
  screenshotAttached: boolean;
}

export interface BlockchainVerificationResult {
  checkedAt: string;
  method: CryptoMethod;
  network: string;
  txHash: string;
  receivingAddress: string;
  contractAddress?: string | null;
  detectedCryptoAmount: number;
  detectedCryptoSymbol: string;
  spotPriceUsd: number;
  verifiedUsdAmount: number;
  confirmations: number;
  requiredConfirmations: number;
  passed: boolean;
  summary: string;
  checks: VerificationCheckFlags;
  verificationSignature?: string | null;
}

export interface DepositRequest {
  id: string;
  depositCode?: string | null;
  uid: string;
  userId8?: string | null;
  username?: string | null;
  amount: number;
  verifiedAmount?: number | null;
  verifiedCryptoAmount?: number | null;
  verifiedCryptoSymbol?: string | null;
  method: CryptoMethod;
  network?: string | null;
  depositAddress: string;
  paymentTxId: string;
  screenshotData?: string | null;
  screenshotRef?: string | null;
  status: DepositStatus;
  blockchainVerified?: boolean;
  txHashVerified?: boolean;
  confirmations?: number;
  requiredConfirmations?: number;
  verificationResult?: BlockchainVerificationResult | null;
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  approvedAt?: Timestamp | null;
  rejectedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DepositScreenshotDoc {
  id: string;
  uid: string;
  mimeType: string;
  dataUrl: string;
  createdAt: Timestamp;
}

export interface DepositTxHashLock {
  txKey: string;
  depositId: string;
  uid: string;
  method: CryptoMethod;
  paymentTxId: string;
  createdAt: Timestamp;
}

export type WithdrawalStatus =
  | 'PENDING REVIEW'
  | 'APPROVED'
  | 'PROCESSING'
  | 'BROADCASTED'
  | 'COMPLETED'
  | 'FAILED'
  | 'REJECTED'
  | 'pending'
  | 'completed'
  | 'rejected';

export interface WithdrawalRequest {
  id: string;
  withdrawalCode?: string | null;
  uid: string;
  userId8?: string | null;
  username?: string | null;
  amount: number;
  method: CryptoMethod;
  network?: string | null;
  walletAddress: string;
  networkFee?: number | null;
  serviceFee?: number | null;
  totalDeduction?: number | null;
  expectedReceivedAmount?: number | null;
  idempotencyKey?: string | null;
  status: WithdrawalStatus;
  payoutTxRef?: string | null;
  payoutProvider?: string | null;
  blockchainVerified?: boolean;
  confirmations?: number | null;
  requiredConfirmations?: number | null;
  refunded?: boolean;
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  approvedAt?: Timestamp | null;
  broadcastedAt?: Timestamp | null;
  rejectedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referralCode: string;
  status: 'registered' | 'active';
  totalRewardEarned: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RankingEntry {
  id: string;
  weekId: string;
  uid: string;
  eligibleAmount: number;
  rank: number;
  rewardAmount: number;
  rewardPaid: boolean;
  updatedAt: Timestamp;
}

export interface WeeklyRewardRecord {
  id: string;
  weekId: string;
  uid: string;
  rank: number;
  amount: number;
  distributedBy: string;
  createdAt: Timestamp;
}

export interface AppNotification {
  id: string;
  uid: string;
  category: 'deposit' | 'withdrawal' | 'investment' | 'referral' | 'rank' | 'announcement' | 'security' | 'support';
  title: string;
  message: string;
  read: boolean;
  createdAt: Timestamp;
}

export interface AdminLog {
  id: string;
  adminUid: string;
  actionType: string;
  targetUid: string;
  previousValue: string;
  newValue: string;
  createdAt: Timestamp;
}

export interface DepositMethodConfig {
  enabled: boolean;
  address: string;
  minDeposit: number;
  requiredConfirmations: number;
  apiEndpoint: string;
  tokenContract?: string | null;
}

export interface DepositSettingsConfig {
  usdtBep20: DepositMethodConfig;
  bitcoin: DepositMethodConfig;
  litecoin: DepositMethodConfig;
  eWalletEnabled: boolean;
  maxScreenshotSizeMb: number;
}

export interface WithdrawalMethodConfig {
  enabled: boolean;
  minWithdrawal: number;
  maxWithdrawal: number;
  networkFee: number;
  serviceFee: number;
  requiredConfirmations: number;
  payoutProvider: string;
}

export interface WithdrawalSettingsConfig {
  usdtBep20: WithdrawalMethodConfig;
  bitcoin: WithdrawalMethodConfig;
  litecoin: WithdrawalMethodConfig;
  eWalletEnabled: boolean;
}

export interface AppConfig {
  id: string;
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
  depositSettings?: DepositSettingsConfig;
  withdrawalSettings?: WithdrawalSettingsConfig;
  updatedAt: Timestamp;
}

export interface MarketTicker {
  symbol: string;
  pair: string;
  name: string;
  price: number;
  change24h: number;
  volume24h: number;
  source: string;
  updatedAt: string;
}

