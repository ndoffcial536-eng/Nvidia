import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

// Load Firebase projectId & databaseId cleanly from provisioned config
interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}
const firebaseAppletConfig = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8')
) as FirebaseAppletConfig;
const FIREBASE_PROJECT_ID = firebaseAppletConfig.projectId;
const FIREBASE_DATABASE_ID = firebaseAppletConfig.firestoreDatabaseId || '(default)';
const ADMIN_PRIMARY_EMAIL = 'nabinmahara171@gmail.com';

// Secure screenshot storage directory
const SCREENSHOT_ROOT = path.resolve(__dirname, 'storage', 'deposit-screenshots');
fs.mkdirSync(SCREENSHOT_ROOT, { recursive: true });

// Server-side HMAC secrets for attestation
const DEPOSIT_VERIFY_SECRET =
  process.env.DEPOSIT_VERIFY_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const WITHDRAWAL_SIGN_SECRET =
  process.env.WITHDRAWAL_SIGN_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const DEFAULT_USDT_BEP20_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const OFFICIAL_PLATFORM_DEPOSIT_ADDRESSES = [
  '0xb61541bfb9e56f49d0554c9cf46842eabb2cd40a',
  '1FCQANExjavSoTNW4YUQ5TksxND1YSaSzh',
  'LgkEFVKuDVw9zKQAY1m7KYvPe8CSovkhJf',
];

// =============================================================================
// LIVE MARKET TICKER FEED
// =============================================================================

interface MarketTicker {
  symbol: string;
  pair: string;
  name: string;
  price: number;
  change24h: number;
  volume24h: number;
  source: string;
  updatedAt: string;
}

interface MarketCache {
  data: MarketTicker[];
  fetchedAt: number;
}

let marketCache: MarketCache | null = null;
const CACHE_TTL_MS = 15_000;

async function fetchFromBinance(): Promise<MarketTicker[]> {
  const symbols = encodeURIComponent(JSON.stringify(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'LTCUSDT']));
  const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbols=${symbols}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`Binance HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Array<{
    symbol: string;
    lastPrice: string;
    priceChangePercent: string;
    quoteVolume: string;
  }>;

  const meta: Record<string, { symbol: string; pair: string; name: string }> = {
    BTCUSDT: { symbol: 'BTC', pair: 'BTC/USDT', name: 'Bitcoin' },
    ETHUSDT: { symbol: 'ETH', pair: 'ETH/USDT', name: 'Ethereum' },
    BNBUSDT: { symbol: 'BNB', pair: 'BNB/USDT', name: 'BNB' },
    LTCUSDT: { symbol: 'LTC', pair: 'LTC/USDT', name: 'Litecoin' },
  };

  const now = new Date().toISOString();
  const order = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'LTCUSDT'];
  const map = new Map(rows.map((r) => [r.symbol, r]));

  return order
    .map((key) => {
      const row = map.get(key);
      if (!row) return null;
      return {
        symbol: meta[key].symbol,
        pair: meta[key].pair,
        name: meta[key].name,
        price: Number.parseFloat(row.lastPrice),
        change24h: Number.parseFloat(row.priceChangePercent),
        volume24h: Number.parseFloat(row.quoteVolume),
        source: 'Binance',
        updatedAt: now,
      };
    })
    .filter((item): item is MarketTicker => item !== null && Number.isFinite(item.price));
}

async function fetchFromCoinGecko(): Promise<MarketTicker[]> {
  const url =
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,binancecoin,litecoin&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true';
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }
  const json = (await res.json()) as Record<
    string,
    { usd?: number; usd_24h_change?: number; usd_24h_vol?: number }
  >;

  const now = new Date().toISOString();
  const mapping: Array<{ id: string; symbol: string; pair: string; name: string }> = [
    { id: 'bitcoin', symbol: 'BTC', pair: 'BTC/USDT', name: 'Bitcoin' },
    { id: 'ethereum', symbol: 'ETH', pair: 'ETH/USDT', name: 'Ethereum' },
    { id: 'binancecoin', symbol: 'BNB', pair: 'BNB/USDT', name: 'BNB' },
    { id: 'litecoin', symbol: 'LTC', pair: 'LTC/USDT', name: 'Litecoin' },
  ];

  const items: MarketTicker[] = [];
  for (const m of mapping) {
    const entry = json[m.id];
    if (entry && typeof entry.usd === 'number') {
      items.push({
        symbol: m.symbol,
        pair: m.pair,
        name: m.name,
        price: entry.usd,
        change24h: typeof entry.usd_24h_change === 'number' ? entry.usd_24h_change : 0,
        volume24h: typeof entry.usd_24h_vol === 'number' ? entry.usd_24h_vol : 0,
        source: 'CoinGecko',
        updatedAt: now,
      });
    }
  }
  if (items.length === 0) {
    throw new Error('CoinGecko empty payload');
  }
  return items;
}

async function fetchFromCryptoCompare(): Promise<MarketTicker[]> {
  const url = 'https://min-api.cryptocompare.com/data/pricemultifull?fsyms=BTC,ETH,BNB,LTC&tsyms=USDT';
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`CryptoCompare HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    RAW?: Record<string, { USDT?: { PRICE?: number; CHANGEPCT24HOUR?: number; VOLUME24HOURTO?: number } }>;
  };

  const now = new Date().toISOString();
  const mapping: Array<{ symbol: string; pair: string; name: string }> = [
    { symbol: 'BTC', pair: 'BTC/USDT', name: 'Bitcoin' },
    { symbol: 'ETH', pair: 'ETH/USDT', name: 'Ethereum' },
    { symbol: 'BNB', pair: 'BNB/USDT', name: 'BNB' },
    { symbol: 'LTC', pair: 'LTC/USDT', name: 'Litecoin' },
  ];

  const items: MarketTicker[] = [];
  for (const m of mapping) {
    const raw = json.RAW?.[m.symbol]?.USDT;
    if (raw && typeof raw.PRICE === 'number') {
      items.push({
        symbol: m.symbol,
        pair: m.pair,
        name: m.name,
        price: raw.PRICE,
        change24h: typeof raw.CHANGEPCT24HOUR === 'number' ? raw.CHANGEPCT24HOUR : 0,
        volume24h: typeof raw.VOLUME24HOURTO === 'number' ? raw.VOLUME24HOURTO : 0,
        source: 'CryptoCompare',
        updatedAt: now,
      });
    }
  }
  if (items.length === 0) {
    throw new Error('CryptoCompare empty payload');
  }
  return items;
}

async function getLiveMarketTickers(): Promise<MarketTicker[]> {
  const now = Date.now();
  if (marketCache && now - marketCache.fetchedAt < CACHE_TTL_MS) {
    return marketCache.data;
  }

  const providers = [fetchFromCoinGecko, fetchFromBinance, fetchFromCryptoCompare];
  for (const provider of providers) {
    try {
      const data = await provider();
      if (data.length > 0) {
        marketCache = { data, fetchedAt: now };
        return data;
      }
    } catch {
      // Try next configured public market API
    }
  }

  throw new Error('All configured cryptocurrency market APIs are currently unreachable.');
}

// =============================================================================
// FIREBASE AUTH ID TOKEN VERIFICATION (RS256 against Google SecureToken x509)
// =============================================================================

interface VerifiedAuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}

let googleCertCache: CertCacheEntry | null = null;

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && now < googleCertCache.expiresAt) {
    return googleCertCache.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) {
    throw new Error('Unable to fetch Firebase token verification certificates.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Number.parseInt(maxAgeMatch[1], 10) : 3600;
  googleCertCache = {
    certs,
    expiresAt: now + Math.max(60, ttlSec) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

async function verifyFirebaseIdToken(req: Request): Promise<VerifiedAuthUser> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Bearer authorization token.');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signature algorithm.');
  }

  const certs = await getGoogleSecureTokenCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Token signing key not recognized.');
  }

  const signature = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Firebase session token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issued-at timestamp.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: Boolean(payload.email_verified),
  };
}

function isPrimaryAdmin(user: VerifiedAuthUser): boolean {
  return Boolean(user.emailVerified && user.email?.toLowerCase() === ADMIN_PRIMARY_EMAIL.toLowerCase());
}

// =============================================================================
// FIRESTORE REST HELPERS (Respecting firestore.rules via Caller Bearer Token)
// =============================================================================

type FirestoreRawValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreRawValue> };
  arrayValue?: { values?: FirestoreRawValue[] };
};

function parseFirestoreValue(val: FirestoreRawValue | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue ?? null;
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = parseFirestoreValue(v);
    }
    return out;
  }
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => parseFirestoreValue(v));
  }
  return null;
}

async function fetchFirestoreDocWithToken(
  docPath: string,
  bearerToken: string
): Promise<Record<string, unknown> | null> {
  const cleanPath = docPath.replace(/^\/+/, '');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${cleanPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${bearerToken}` },
    signal: AbortSignal.timeout(6000),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status}) for ${cleanPath}`);
  }
  const json = (await res.json()) as { fields?: Record<string, FirestoreRawValue> };
  if (!json.fields) return null;
  const parsed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(json.fields)) {
    parsed[k] = parseFirestoreValue(v);
  }
  return parsed;
}

async function isAuthorizedAdmin(authUser: VerifiedAuthUser, bearerToken: string): Promise<boolean> {
  if (isPrimaryAdmin(authUser)) return true;
  try {
    const adminDoc = await fetchFirestoreDocWithToken(`admins/${authUser.uid}`, bearerToken);
    return Boolean(adminDoc);
  } catch {
    return false;
  }
}

interface ServerWithdrawalMethodConfig {
  enabled: boolean;
  minWithdrawal: number;
  maxWithdrawal: number;
  networkFee: number;
  serviceFee: number;
  requiredConfirmations: number;
  payoutProvider: string;
}

function resolveWithdrawalMethodConfig(
  cfg: Record<string, unknown> | null,
  method: CryptoMethod
): { config: ServerWithdrawalMethodConfig; canonicalNetwork: string; addressRegex: RegExp } {
  const ws = (cfg?.withdrawalSettings as Record<string, unknown> | undefined) || {};
  const fallbackMin = Math.max(1, Number(cfg?.minWithdrawal) || 10);

  if (method === 'USDT BEP20') {
    const raw = (ws.usdtBep20 as Record<string, unknown> | undefined) || {};
    return {
      canonicalNetwork: 'BNB Smart Chain',
      addressRegex: /^0x[a-fA-F0-9]{40}$/,
      config: {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
        minWithdrawal: Math.max(1, Number(raw.minWithdrawal) || fallbackMin),
        maxWithdrawal: Math.max(10, Number(raw.maxWithdrawal) || 50000),
        networkFee: Math.max(0, Number(raw.networkFee ?? 1)),
        serviceFee: Math.max(0, Number(raw.serviceFee ?? 0)),
        requiredConfirmations: Math.max(1, Number(raw.requiredConfirmations) || 12),
        payoutProvider: String(raw.payoutProvider || 'BNB Smart Chain RPC'),
      },
    };
  }
  if (method === 'Bitcoin BTC') {
    const raw = (ws.bitcoin as Record<string, unknown> | undefined) || {};
    return {
      canonicalNetwork: 'BTC Network',
      addressRegex: /^(bc1[a-zA-HJ-NP-Z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/,
      config: {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
        minWithdrawal: Math.max(1, Number(raw.minWithdrawal) || Math.max(fallbackMin, 20)),
        maxWithdrawal: Math.max(10, Number(raw.maxWithdrawal) || 50000),
        networkFee: Math.max(0, Number(raw.networkFee ?? 5)),
        serviceFee: Math.max(0, Number(raw.serviceFee ?? 0)),
        requiredConfirmations: Math.max(1, Number(raw.requiredConfirmations) || 2),
        payoutProvider: String(raw.payoutProvider || 'BTC Network Gateway'),
      },
    };
  }
  const raw = (ws.litecoin as Record<string, unknown> | undefined) || {};
  return {
    canonicalNetwork: 'LTC Network',
    addressRegex: /^(ltc1[a-zA-HJ-NP-Z0-9]{25,59}|[LM3][a-km-zA-HJ-NP-Z1-9]{25,34})$/,
    config: {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      minWithdrawal: Math.max(1, Number(raw.minWithdrawal) || fallbackMin),
      maxWithdrawal: Math.max(10, Number(raw.maxWithdrawal) || 50000),
      networkFee: Math.max(0, Number(raw.networkFee ?? 0.5)),
      serviceFee: Math.max(0, Number(raw.serviceFee ?? 0)),
      requiredConfirmations: Math.max(1, Number(raw.requiredConfirmations) || 6),
      payoutProvider: String(raw.payoutProvider || 'LTC Network Gateway'),
    },
  };
}

// =============================================================================
// SCREENSHOT MAGIC-BYTE VALIDATION & STORAGE
// =============================================================================

function detectImageMimeFromMagicBytes(buf: Buffer): { mimeType: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

// =============================================================================
// GENUINE SERVER-SIDE BLOCKCHAIN VERIFICATION
// =============================================================================

type CryptoMethod = 'USDT BEP20' | 'Bitcoin BTC' | 'Litecoin LTC';

interface VerificationChecks {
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

interface VerificationResponsePayload {
  checkedAt: string;
  method: CryptoMethod;
  network: string;
  txHash: string;
  receivingAddress: string;
  contractAddress: string | null;
  detectedCryptoAmount: number;
  detectedCryptoSymbol: string;
  spotPriceUsd: number;
  verifiedUsdAmount: number;
  confirmations: number;
  requiredConfirmations: number;
  passed: boolean;
  summary: string;
  checks: VerificationChecks;
  verificationSignature: string;
}

function assertSafePublicHttpsUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid blockchain API endpoint URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Blockchain endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.startsWith('0.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private or internal blockchain endpoints are blocked.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function signVerificationResult(depositId: string, result: Omit<VerificationResponsePayload, 'verificationSignature'>): string {
  const canonical = JSON.stringify({
    depositId,
    method: result.method,
    txHash: result.txHash.toLowerCase(),
    receivingAddress: result.receivingAddress.toLowerCase(),
    verifiedUsdAmount: result.verifiedUsdAmount,
    confirmations: result.confirmations,
    passed: result.passed,
    checkedAt: result.checkedAt,
  });
  return crypto.createHmac('sha256', DEPOSIT_VERIFY_SECRET).update(canonical).digest('hex');
}

async function rpcCall<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`);
  }
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) {
    throw new Error(json.error.message || 'RPC error');
  }
  return json.result as T;
}

function formatUnits(rawValue: bigint, decimals: number): number {
  if (rawValue <= 0n) return 0;
  const divisor = 10n ** BigInt(decimals);
  const whole = rawValue / divisor;
  const frac = rawValue % divisor;
  const fracStr = frac.toString().padStart(decimals, '0').slice(0, 6);
  return Number.parseFloat(`${whole.toString()}.${fracStr}`);
}

async function verifyBscUsdtDeposit(params: {
  txHash: string;
  receivingAddress: string;
  contractAddress: string;
  minDeposit: number;
  requiredConfirmations: number;
  screenshotAttached: boolean;
  customEndpoint?: string;
}): Promise<Omit<VerificationResponsePayload, 'verificationSignature'> & { unavailable?: boolean }> {
  const txHashClean = params.txHash.trim().toLowerCase();
  const recvClean = params.receivingAddress.trim().toLowerCase();
  const contractClean = (params.contractAddress || DEFAULT_USDT_BEP20_CONTRACT).trim().toLowerCase();
  const nowIso = new Date().toISOString();

  const checks: VerificationChecks = {
    txHashFormatValid: /^0x[a-f0-9]{64}$/.test(txHashClean),
    blockchainApiAvailable: true,
    transactionExists: false,
    correctNetwork: false,
    correctReceivingAddress: false,
    correctTokenContract: false,
    amountVerified: false,
    confirmationsMet: false,
    screenshotAttached: params.screenshotAttached,
  };

  if (!checks.txHashFormatValid) {
    return {
      checkedAt: nowIso,
      method: 'USDT BEP20',
      network: 'BNB Smart Chain',
      txHash: txHashClean,
      receivingAddress: params.receivingAddress,
      contractAddress: contractClean,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: 'USDT',
      spotPriceUsd: 1,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Invalid BEP20 transaction hash format. Expected 0x followed by 64 hex characters.',
      checks,
    };
  }

  const candidateEndpoints: string[] = [];
  if (params.customEndpoint) {
    candidateEndpoints.push(assertSafePublicHttpsUrl(params.customEndpoint));
  }
  if (process.env.BSC_RPC_URL?.trim()) {
    candidateEndpoints.push(assertSafePublicHttpsUrl(process.env.BSC_RPC_URL));
  }
  candidateEndpoints.push(
    'https://bsc-dataseed.bnbchain.org',
    'https://bsc-dataseed1.bnbchain.org',
    'https://bsc-rpc.publicnode.com'
  );
  const endpoints = Array.from(new Set(candidateEndpoints));

  let chainIdHex: string | null = null;
  let blockNumHex: string | null = null;
  let receipt: {
    status?: string;
    blockNumber?: string;
    logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
  } | null = null;
  let rpcReached = false;

  for (const endpoint of endpoints) {
    try {
      const [cid, blk, rcpt] = await Promise.all([
        rpcCall<string>(endpoint, 'eth_chainId', []),
        rpcCall<string>(endpoint, 'eth_blockNumber', []),
        rpcCall<{
          status?: string;
          blockNumber?: string;
          logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
        } | null>(endpoint, 'eth_getTransactionReceipt', [txHashClean]),
      ]);
      chainIdHex = cid;
      blockNumHex = blk;
      receipt = rcpt;
      rpcReached = true;
      break;
    } catch {
      // Try next configured BSC RPC endpoint
    }
  }

  if (!rpcReached || !chainIdHex || !blockNumHex) {
    checks.blockchainApiAvailable = false;
    return {
      unavailable: true,
      checkedAt: nowIso,
      method: 'USDT BEP20',
      network: 'BNB Smart Chain',
      txHash: txHashClean,
      receivingAddress: params.receivingAddress,
      contractAddress: contractClean,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: 'USDT',
      spotPriceUsd: 1,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Blockchain Integration Unavailable – Deposit verification is currently unavailable.',
      checks,
    };
  }

  checks.correctNetwork = chainIdHex.toLowerCase() === '0x38' || Number.parseInt(chainIdHex, 16) === 56;
  if (!receipt) {
    return {
      checkedAt: nowIso,
      method: 'USDT BEP20',
      network: 'BNB Smart Chain',
      txHash: txHashClean,
      receivingAddress: params.receivingAddress,
      contractAddress: contractClean,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: 'USDT',
      spotPriceUsd: 1,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Transaction not found or not yet confirmed on BNB Smart Chain.',
      checks,
    };
  }

  checks.transactionExists = receipt.status === '0x1';
  const currentBlock = Number.parseInt(blockNumHex, 16);
  const txBlock = receipt.blockNumber ? Number.parseInt(receipt.blockNumber, 16) : currentBlock;
  const confirmations = Number.isFinite(currentBlock) && Number.isFinite(txBlock)
    ? Math.max(1, currentBlock - txBlock + 1)
    : 0;
  checks.confirmationsMet = confirmations >= params.requiredConfirmations;

  if (!checks.transactionExists) {
    return {
      checkedAt: nowIso,
      method: 'USDT BEP20',
      network: 'BNB Smart Chain',
      txHash: txHashClean,
      receivingAddress: params.receivingAddress,
      contractAddress: contractClean,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: 'USDT',
      spotPriceUsd: 1,
      verifiedUsdAmount: 0,
      confirmations,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Transaction reverted / failed on BNB Smart Chain.',
      checks,
    };
  }

  const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
  let matchingTokenRaw = 0n;
  let foundAddressTransferAnyToken = false;
  let foundOfficialContractTransfer = false;

  for (const log of logs) {
    const topic0 = log.topics?.[0]?.toLowerCase();
    if (topic0 !== ERC20_TRANSFER_TOPIC || !log.topics?.[2]) continue;
    const toAddr = `0x${log.topics[2].slice(-40).toLowerCase()}`;
    const logAddr = (log.address || '').toLowerCase();

    if (logAddr === contractClean) {
      foundOfficialContractTransfer = true;
    }
    if (toAddr === recvClean) {
      foundAddressTransferAnyToken = true;
      if (logAddr === contractClean && log.data && /^0x[0-9a-fA-F]+$/.test(log.data)) {
        matchingTokenRaw += BigInt(log.data);
      }
    }
  }

  checks.correctReceivingAddress = foundAddressTransferAnyToken;
  checks.correctTokenContract = matchingTokenRaw > 0n || foundOfficialContractTransfer;

  // BSC-USD official contract (0x55d398326f99059fF775485246999027B3197955) uses 18 decimals
  const detectedUsdt = formatUnits(matchingTokenRaw, 18);
  const verifiedUsdAmount = Number(detectedUsdt.toFixed(2));
  checks.amountVerified = verifiedUsdAmount >= params.minDeposit && verifiedUsdAmount > 0;

  const passed =
    checks.txHashFormatValid &&
    checks.blockchainApiAvailable &&
    checks.transactionExists &&
    checks.correctNetwork &&
    checks.correctReceivingAddress &&
    checks.correctTokenContract &&
    checks.amountVerified &&
    checks.confirmationsMet &&
    checks.screenshotAttached;

  let summary = 'All on-chain BNB Smart Chain USDT BEP20 verification checks passed.';
  if (!checks.correctReceivingAddress) {
    summary = 'Transaction does not send tokens to the configured NVIDIA USDT BEP20 receiving address.';
  } else if (!checks.correctTokenContract || matchingTokenRaw === 0n) {
    summary = `Token transfer contract does not match verified USDT BEP20 (${contractClean}).`;
  } else if (!checks.amountVerified) {
    summary = `Verified on-chain amount ($${verifiedUsdAmount.toFixed(2)}) is below minimum deposit ($${params.minDeposit.toFixed(2)}).`;
  } else if (!checks.confirmationsMet) {
    summary = `Waiting for confirmations: ${confirmations} / ${params.requiredConfirmations} blocks confirmed.`;
  } else if (!checks.screenshotAttached) {
    summary = 'Payment proof screenshot is missing.';
  }

  return {
    checkedAt: nowIso,
    method: 'USDT BEP20',
    network: 'BNB Smart Chain',
    txHash: txHashClean,
    receivingAddress: params.receivingAddress,
    contractAddress: contractClean,
    detectedCryptoAmount: detectedUsdt,
    detectedCryptoSymbol: 'USDT',
    spotPriceUsd: 1,
    verifiedUsdAmount,
    confirmations,
    requiredConfirmations: params.requiredConfirmations,
    passed,
    summary,
    checks,
  };
}

interface EsploraTxResponse {
  txid?: string;
  vout?: Array<{
    value?: number;
    scriptpubkey_address?: string;
  }>;
  status?: {
    confirmed?: boolean;
    block_height?: number;
  };
}

async function verifyUtxoDeposit(params: {
  method: 'Bitcoin BTC' | 'Litecoin LTC';
  txHash: string;
  receivingAddress: string;
  minDeposit: number;
  requiredConfirmations: number;
  screenshotAttached: boolean;
  customEndpoint?: string;
}): Promise<Omit<VerificationResponsePayload, 'verificationSignature'> & { unavailable?: boolean }> {
  const isBtc = params.method === 'Bitcoin BTC';
  const symbol = isBtc ? 'BTC' : 'LTC';
  const network = isBtc ? 'Bitcoin Mainnet' : 'Litecoin Mainnet';
  const txHashClean = params.txHash.trim().toLowerCase();
  const recvClean = params.receivingAddress.trim();
  const nowIso = new Date().toISOString();

  const checks: VerificationChecks = {
    txHashFormatValid: /^[a-f0-9]{64}$/.test(txHashClean),
    blockchainApiAvailable: true,
    transactionExists: false,
    correctNetwork: true,
    correctReceivingAddress: false,
    correctTokenContract: true,
    amountVerified: false,
    confirmationsMet: false,
    screenshotAttached: params.screenshotAttached,
  };

  if (!checks.txHashFormatValid) {
    return {
      checkedAt: nowIso,
      method: params.method,
      network,
      txHash: txHashClean,
      receivingAddress: recvClean,
      contractAddress: null,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: symbol,
      spotPriceUsd: 0,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: `Invalid ${symbol} transaction ID format. Expected 64 hex characters.`,
      checks,
    };
  }

  const candidateBases: string[] = [];
  if (params.customEndpoint) {
    candidateBases.push(assertSafePublicHttpsUrl(params.customEndpoint));
  }
  if (isBtc) {
    if (process.env.BTC_API_BASE_URL?.trim()) {
      candidateBases.push(assertSafePublicHttpsUrl(process.env.BTC_API_BASE_URL));
    }
    candidateBases.push('https://mempool.space/api', 'https://blockstream.info/api');
  } else {
    if (process.env.LTC_API_BASE_URL?.trim()) {
      candidateBases.push(assertSafePublicHttpsUrl(process.env.LTC_API_BASE_URL));
    }
    candidateBases.push('https://litecoinspace.org/api');
  }
  const bases = Array.from(new Set(candidateBases));

  let txData: EsploraTxResponse | null = null;
  let tipHeight: number | null = null;
  let txNotFound = false;
  let apiReachable = false;

  for (const base of bases) {
    try {
      const [txRes, tipRes] = await Promise.all([
        fetch(`${base}/tx/${txHashClean}`, { signal: AbortSignal.timeout(8000) }),
        fetch(`${base}/blocks/tip/height`, { signal: AbortSignal.timeout(8000) }),
      ]);
      if (txRes.status === 404 || txRes.status === 400) {
        apiReachable = true;
        txNotFound = true;
        break;
      }
      if (!txRes.ok || !tipRes.ok) {
        continue;
      }
      txData = (await txRes.json()) as EsploraTxResponse;
      const tipText = await tipRes.text();
      const parsedTip = Number.parseInt(tipText.trim(), 10);
      tipHeight = Number.isFinite(parsedTip) ? parsedTip : null;
      apiReachable = true;
      break;
    } catch {
      // Try next public blockchain explorer API
    }
  }

  if (!apiReachable) {
    checks.blockchainApiAvailable = false;
    return {
      unavailable: true,
      checkedAt: nowIso,
      method: params.method,
      network,
      txHash: txHashClean,
      receivingAddress: recvClean,
      contractAddress: null,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: symbol,
      spotPriceUsd: 0,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Blockchain Integration Unavailable – Deposit verification is currently unavailable.',
      checks,
    };
  }

  if (txNotFound || !txData) {
    return {
      checkedAt: nowIso,
      method: params.method,
      network,
      txHash: txHashClean,
      receivingAddress: recvClean,
      contractAddress: null,
      detectedCryptoAmount: 0,
      detectedCryptoSymbol: symbol,
      spotPriceUsd: 0,
      verifiedUsdAmount: 0,
      confirmations: 0,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: `Transaction not found on ${network}.`,
      checks,
    };
  }

  checks.transactionExists = true;
  const vouts = Array.isArray(txData.vout) ? txData.vout : [];
  let totalSatoshis = 0;
  for (const out of vouts) {
    if (out.scriptpubkey_address === recvClean && typeof out.value === 'number' && out.value > 0) {
      totalSatoshis += out.value;
    }
  }

  checks.correctReceivingAddress = totalSatoshis > 0;
  const detectedCryptoAmount = Number((totalSatoshis / 1e8).toFixed(8));

  const blockHeight = txData.status?.block_height;
  const confirmations =
    txData.status?.confirmed && typeof blockHeight === 'number' && tipHeight !== null
      ? Math.max(1, tipHeight - blockHeight + 1)
      : 0;
  checks.confirmationsMet = confirmations >= params.requiredConfirmations;

  // Fetch live spot price from real crypto market APIs
  let spotPriceUsd = 0;
  try {
    const tickers = await getLiveMarketTickers();
    const ticker = tickers.find((t) => t.symbol === symbol);
    if (!ticker || !Number.isFinite(ticker.price) || ticker.price <= 0) {
      throw new Error(`Live ${symbol}/USD rate unavailable`);
    }
    spotPriceUsd = ticker.price;
  } catch {
    checks.blockchainApiAvailable = false;
    return {
      unavailable: true,
      checkedAt: nowIso,
      method: params.method,
      network,
      txHash: txHashClean,
      receivingAddress: recvClean,
      contractAddress: null,
      detectedCryptoAmount,
      detectedCryptoSymbol: symbol,
      spotPriceUsd: 0,
      verifiedUsdAmount: 0,
      confirmations,
      requiredConfirmations: params.requiredConfirmations,
      passed: false,
      summary: 'Blockchain Integration Unavailable – Live spot valuation service is currently unavailable.',
      checks,
    };
  }

  const verifiedUsdAmount = Number((detectedCryptoAmount * spotPriceUsd).toFixed(2));
  checks.amountVerified = verifiedUsdAmount >= params.minDeposit && detectedCryptoAmount > 0;

  const passed =
    checks.txHashFormatValid &&
    checks.blockchainApiAvailable &&
    checks.transactionExists &&
    checks.correctNetwork &&
    checks.correctReceivingAddress &&
    checks.correctTokenContract &&
    checks.amountVerified &&
    checks.confirmationsMet &&
    checks.screenshotAttached;

  let summary = `All on-chain ${network} verification checks passed.`;
  if (!checks.correctReceivingAddress) {
    summary = `Transaction outputs do not pay the configured NVIDIA ${symbol} receiving address.`;
  } else if (!checks.amountVerified) {
    summary = `Verified on-chain value ($${verifiedUsdAmount.toFixed(2)}) is below minimum deposit ($${params.minDeposit.toFixed(2)}).`;
  } else if (!checks.confirmationsMet) {
    summary = `Waiting for confirmations: ${confirmations} / ${params.requiredConfirmations} blocks confirmed.`;
  } else if (!checks.screenshotAttached) {
    summary = 'Payment proof screenshot is missing.';
  }

  return {
    checkedAt: nowIso,
    method: params.method,
    network,
    txHash: txHashClean,
    receivingAddress: recvClean,
    contractAddress: null,
    detectedCryptoAmount,
    detectedCryptoSymbol: symbol,
    spotPriceUsd,
    verifiedUsdAmount,
    confirmations,
    requiredConfirmations: params.requiredConfirmations,
    passed,
    summary,
    checks,
  };
}

// =============================================================================
// EXPRESS APP & ROUTES
// =============================================================================

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'NVIDIA' });
  });

  app.get('/api/market', async (_req, res) => {
    try {
      const tickers = await getLiveMarketTickers();
      res.json({ ok: true, tickers });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Market API unavailable';
      res.status(503).json({ ok: false, error: message, tickers: [] });
    }
  });

  // Upload & magic-byte validate payment screenshot (authenticated user)
  app.post(
    '/api/deposits/upload-screenshot',
    express.json({ limit: '22mb' }),
    async (req: Request, res: Response) => {
      let authUser: VerifiedAuthUser;
      try {
        authUser = await verifyFirebaseIdToken(req);
      } catch (err) {
        res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
        return;
      }

      try {
        const { depositId, dataUrl, maxSizeMb } = req.body as {
          depositId?: string;
          dataUrl?: string;
          maxSizeMb?: number;
        };

        if (!depositId || !/^[a-zA-Z0-9_-]{4,64}$/.test(depositId)) {
          res.status(400).json({ ok: false, error: 'Invalid deposit identifier.' });
          return;
        }
        if (!dataUrl || typeof dataUrl !== 'string') {
          res.status(400).json({ ok: false, error: 'Screenshot file data is required.' });
          return;
        }

        const match = /^data:image\/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
        if (!match) {
          res.status(400).json({ ok: false, error: 'Only JPG, JPEG, PNG, and WEBP images are permitted.' });
          return;
        }

        const buf = Buffer.from(match[1], 'base64');
        const clampedMaxMb = Math.min(15, Math.max(1, Number(maxSizeMb) || 5));
        const maxBytes = clampedMaxMb * 1024 * 1024;
        if (buf.length === 0 || buf.length > maxBytes) {
          res.status(400).json({
            ok: false,
            error: `Screenshot file exceeds maximum allowed size (${clampedMaxMb} MB).`,
          });
          return;
        }

        const detected = detectImageMimeFromMagicBytes(buf);
        if (!detected) {
          res.status(400).json({
            ok: false,
            error: 'Invalid or corrupted image binary. Please select a genuine JPG, PNG, or WEBP image.',
          });
          return;
        }

        const safeUid = authUser.uid.replace(/[^a-zA-Z0-9_-]/g, '');
        if (!safeUid) {
          res.status(400).json({ ok: false, error: 'Invalid user identifier.' });
          return;
        }

        const userDir = path.resolve(SCREENSHOT_ROOT, safeUid);
        if (!userDir.startsWith(SCREENSHOT_ROOT + path.sep)) {
          res.status(403).json({ ok: false, error: 'Invalid screenshot directory.' });
          return;
        }
        fs.mkdirSync(userDir, { recursive: true });

        const fileName = `${depositId}.${detected.ext}`;
        const destPath = path.resolve(userDir, fileName);
        if (!destPath.startsWith(userDir + path.sep)) {
          res.status(403).json({ ok: false, error: 'Invalid screenshot path.' });
          return;
        }

        fs.writeFileSync(destPath, buf);

        res.json({
          ok: true,
          screenshotRef: `/api/deposits/screenshot/${safeUid}/${fileName}`,
          mimeType: detected.mimeType,
          sizeBytes: buf.length,
        });
      } catch (error) {
        res.status(500).json({
          ok: false,
          error: error instanceof Error ? error.message : 'Unable to store screenshot.',
        });
      }
    }
  );

  // Authenticated download of deposit screenshot (owner or primary admin only)
  app.get('/api/deposits/screenshot/:uid/:filename', async (req: Request, res: Response) => {
    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(req);
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      return;
    }

    const uid = String(req.params.uid || '');
    const filename = String(req.params.filename || '');

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid) || !/^[a-zA-Z0-9_-]{4,64}\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).json({ ok: false, error: 'Invalid screenshot parameters.' });
      return;
    }

    if (authUser.uid !== uid && !isPrimaryAdmin(authUser)) {
      res.status(403).json({ ok: false, error: 'You are not authorized to view this screenshot.' });
      return;
    }

    const targetPath = path.resolve(SCREENSHOT_ROOT, uid, filename);
    if (!targetPath.startsWith(SCREENSHOT_ROOT + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ ok: false, error: 'Screenshot file not found on disk.' });
      return;
    }

    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(targetPath);
  });

  // Real server-side blockchain verification (Admin-authorized)
  app.post('/api/deposits/verify-blockchain', async (req: Request, res: Response) => {
    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(req);
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      return;
    }

    if (!isPrimaryAdmin(authUser)) {
      res.status(403).json({ ok: false, error: 'Administrator verification required for blockchain audit.' });
      return;
    }

    try {
      const {
        depositId,
        method,
        txHash,
        receivingAddress,
        contractAddress,
        minDeposit,
        requiredConfirmations,
        screenshotAttached,
        apiEndpoint,
        methodEnabled,
      } = req.body as {
        depositId?: string;
        method?: CryptoMethod;
        txHash?: string;
        receivingAddress?: string;
        contractAddress?: string;
        minDeposit?: number;
        requiredConfirmations?: number;
        screenshotAttached?: boolean;
        apiEndpoint?: string;
        methodEnabled?: boolean;
      };

      if (!depositId || !method || !txHash || !receivingAddress) {
        res.status(400).json({ ok: false, error: 'Missing required blockchain verification parameters.' });
        return;
      }

      if (methodEnabled === false) {
        res.status(503).json({
          ok: false,
          unavailable: true,
          error: 'Blockchain Integration Unavailable – Deposit verification is currently unavailable.',
        });
        return;
      }

      let outcome: Omit<VerificationResponsePayload, 'verificationSignature'> & { unavailable?: boolean };

      if (method === 'USDT BEP20') {
        outcome = await verifyBscUsdtDeposit({
          txHash,
          receivingAddress,
          contractAddress: contractAddress || DEFAULT_USDT_BEP20_CONTRACT,
          minDeposit: Math.max(1, Number(minDeposit) || 10),
          requiredConfirmations: Math.max(1, Number(requiredConfirmations) || 12),
          screenshotAttached: Boolean(screenshotAttached),
          customEndpoint: apiEndpoint,
        });
      } else if (method === 'Bitcoin BTC' || method === 'Litecoin LTC') {
        outcome = await verifyUtxoDeposit({
          method,
          txHash,
          receivingAddress,
          minDeposit: Math.max(1, Number(minDeposit) || 10),
          requiredConfirmations: Math.max(1, Number(requiredConfirmations) || (method === 'Bitcoin BTC' ? 2 : 6)),
          screenshotAttached: Boolean(screenshotAttached),
          customEndpoint: apiEndpoint,
        });
      } else {
        res.status(400).json({ ok: false, error: `Unsupported deposit method: ${String(method)}` });
        return;
      }

      if (outcome.unavailable) {
        res.status(503).json({
          ok: false,
          unavailable: true,
          error: outcome.summary,
          result: {
            ...outcome,
            verificationSignature: '',
          },
        });
        return;
      }

      const { unavailable: _ignored, ...cleanOutcome } = outcome;
      const verificationSignature = signVerificationResult(depositId, cleanOutcome);

      res.json({
        ok: true,
        result: {
          ...cleanOutcome,
          verificationSignature,
        },
      });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Blockchain verification failed.',
      });
    }
  });

  // ===========================================================================
  // WITHDRAWAL VALIDATION, PAYOUT EXECUTION & ON-CHAIN PAYOUT VERIFICATION
  // ===========================================================================

  // Server-side authoritative validation & fee calculation (Authenticated user)
  app.post('/api/withdrawals/validate', async (req: Request, res: Response) => {
    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(req);
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      return;
    }

    const bearerToken = (req.headers.authorization || '').slice(7).trim();

    try {
      const { method, network, amount, walletAddress, confirmAddress, idempotencyKey } = req.body as {
        method?: string;
        network?: string;
        amount?: number;
        walletAddress?: string;
        confirmAddress?: string;
        idempotencyKey?: string;
      };

      if (method === 'e-Wallet' || method === 'eWallet' || method === 'Mobile Top Up') {
        res.status(400).json({
          ok: false,
          error: 'e-Wallet withdrawals are coming soon and currently disabled.',
        });
        return;
      }

      if (method !== 'USDT BEP20' && method !== 'Bitcoin BTC' && method !== 'Litecoin LTC') {
        res.status(400).json({ ok: false, error: 'Unsupported withdrawal cryptocurrency.' });
        return;
      }

      const cleanAddr = String(walletAddress || '').trim();
      const cleanConfirm = String(confirmAddress || '').trim();
      if (!cleanAddr || cleanAddr !== cleanConfirm) {
        res.status(400).json({
          ok: false,
          error: 'Receiving wallet address and confirmation address do not match.',
        });
        return;
      }

      const cleanIdem = String(idempotencyKey || '').trim();
      if (!/^[a-zA-Z0-9_-]{8,100}$/.test(cleanIdem)) {
        res.status(400).json({ ok: false, error: 'Invalid withdrawal idempotency token.' });
        return;
      }

      const [cfgDoc, walletDoc, existingWdr] = await Promise.all([
        fetchFirestoreDocWithToken('appConfig/settings', bearerToken),
        fetchFirestoreDocWithToken(`wallets/${authUser.uid}`, bearerToken),
        fetchFirestoreDocWithToken(`withdrawals/${cleanIdem}`, bearerToken).catch(() => null),
      ]);

      if (existingWdr) {
        res.status(409).json({
          ok: false,
          error: 'Duplicate withdrawal request detected. This submission has already been recorded.',
        });
        return;
      }

      if (!walletDoc) {
        res.status(404).json({ ok: false, error: 'User wallet record not found.' });
        return;
      }

      const { config: methodCfg, canonicalNetwork, addressRegex } = resolveWithdrawalMethodConfig(
        cfgDoc,
        method
      );

      if (!methodCfg.enabled) {
        res.status(403).json({
          ok: false,
          error: `${method} withdrawals are currently disabled by platform administration.`,
        });
        return;
      }

      if (network && network.trim() && network.trim() !== canonicalNetwork) {
        res.status(400).json({
          ok: false,
          error: `Network mismatch. ${method} requires ${canonicalNetwork}.`,
        });
        return;
      }

      if (!addressRegex.test(cleanAddr)) {
        res.status(400).json({
          ok: false,
          error: `Invalid ${method} (${canonicalNetwork}) receiving wallet address format.`,
        });
        return;
      }

      const depositSettings = (cfgDoc?.depositSettings as Record<string, Record<string, unknown>> | undefined) || {};
      const blockedAddresses = new Set(
        [
          ...OFFICIAL_PLATFORM_DEPOSIT_ADDRESSES,
          String(cfgDoc?.usdtBep20Address || ''),
          String(cfgDoc?.btcAddress || ''),
          String(cfgDoc?.ltcAddress || ''),
          String(depositSettings.usdtBep20?.address || ''),
          String(depositSettings.bitcoin?.address || ''),
          String(depositSettings.litecoin?.address || ''),
        ]
          .map((a) => a.trim().toLowerCase())
          .filter(Boolean)
      );

      if (blockedAddresses.has(cleanAddr.toLowerCase())) {
        res.status(400).json({
          ok: false,
          error:
            'Platform deposit addresses cannot be used as your personal withdrawal receiving address.',
        });
        return;
      }

      const parsedAmount = Number(Number(amount).toFixed(2));
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        res.status(400).json({ ok: false, error: 'Enter a valid positive withdrawal amount.' });
        return;
      }

      if (parsedAmount < methodCfg.minWithdrawal) {
        res.status(400).json({
          ok: false,
          error: `Minimum ${method} withdrawal is $${methodCfg.minWithdrawal.toFixed(2)}.`,
        });
        return;
      }

      if (parsedAmount > methodCfg.maxWithdrawal) {
        res.status(400).json({
          ok: false,
          error: `Maximum ${method} withdrawal is $${methodCfg.maxWithdrawal.toFixed(2)}.`,
        });
        return;
      }

      const networkFee = Number(methodCfg.networkFee.toFixed(2));
      const serviceFee = Number(methodCfg.serviceFee.toFixed(2));
      const totalDeduction = parsedAmount;
      const expectedReceivedAmount = Number((totalDeduction - networkFee - serviceFee).toFixed(2));

      if (expectedReceivedAmount <= 0) {
        res.status(400).json({
          ok: false,
          error: `Withdrawal amount must exceed combined network & service fees ($${(
            networkFee + serviceFee
          ).toFixed(2)}).`,
        });
        return;
      }

      const earnBalance = Number(Number(walletDoc.earnBalance || 0).toFixed(2));
      if (earnBalance < totalDeduction) {
        res.status(400).json({
          ok: false,
          error: `Insufficient Earn Wallet balance. Available: $${earnBalance.toFixed(2)}.`,
        });
        return;
      }

      const checkedAt = new Date().toISOString();
      const canonical = JSON.stringify({
        uid: authUser.uid,
        idempotencyKey: cleanIdem,
        method,
        network: canonicalNetwork,
        walletAddress: cleanAddr,
        totalDeduction,
        expectedReceivedAmount,
        checkedAt,
      });
      const validationSignature = crypto
        .createHmac('sha256', WITHDRAWAL_SIGN_SECRET)
        .update(canonical)
        .digest('hex');

      res.json({
        ok: true,
        validation: {
          method,
          network: canonicalNetwork,
          walletAddress: cleanAddr,
          amount: parsedAmount,
          networkFee,
          serviceFee,
          totalDeduction,
          expectedReceivedAmount,
          minWithdrawal: methodCfg.minWithdrawal,
          maxWithdrawal: methodCfg.maxWithdrawal,
          requiredConfirmations: methodCfg.requiredConfirmations,
          payoutProvider: methodCfg.payoutProvider,
          idempotencyKey: cleanIdem,
          checkedAt,
          validationSignature,
        },
      });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to validate withdrawal request.',
      });
    }
  });

  // Execute automated blockchain payout (Admin-only; never fakes transactions when unconfigured)
  app.post('/api/withdrawals/execute-payout', async (req: Request, res: Response) => {
    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(req);
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      return;
    }

    const bearerToken = (req.headers.authorization || '').slice(7).trim();
    if (!(await isAuthorizedAdmin(authUser, bearerToken))) {
      res.status(403).json({ ok: false, error: 'Administrator authorization required.' });
      return;
    }

    const { withdrawalId } = req.body as { withdrawalId?: string };
    if (!withdrawalId || !/^[a-zA-Z0-9_-]{4,128}$/.test(withdrawalId)) {
      res.status(400).json({ ok: false, error: 'Invalid withdrawal ID.' });
      return;
    }

    const providerUrlRaw = process.env.PAYOUT_PROVIDER_URL?.trim();
    const providerApiKey = process.env.PAYOUT_PROVIDER_API_KEY?.trim();

    if (!providerUrlRaw || !providerApiKey) {
      res.status(503).json({
        ok: false,
        unavailable: true,
        error: 'Withdrawal Processing Unavailable – Blockchain payout integration is not configured.',
      });
      return;
    }

    try {
      const safeProviderUrl = assertSafePublicHttpsUrl(providerUrlRaw);
      const wdrDoc = await fetchFirestoreDocWithToken(`withdrawals/${withdrawalId}`, bearerToken);
      if (!wdrDoc) {
        res.status(404).json({ ok: false, error: 'Withdrawal record not found.' });
        return;
      }

      const method = String(wdrDoc.method || '') as CryptoMethod;
      const destinationAddress = String(wdrDoc.walletAddress || '');
      const expectedUsd = Number(wdrDoc.expectedReceivedAmount ?? wdrDoc.amount ?? 0);

      const gatewayRes = await fetch(safeProviderUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${providerApiKey}`,
          'Idempotency-Key': withdrawalId,
        },
        body: JSON.stringify({
          withdrawalId,
          method,
          network: String(wdrDoc.network || ''),
          destinationAddress,
          amountUsd: expectedUsd,
        }),
        signal: AbortSignal.timeout(12000),
      });

      const gatewayJson = (await gatewayRes.json()) as {
        ok?: boolean;
        txHash?: string;
        provider?: string;
        error?: string;
      };

      if (!gatewayRes.ok || !gatewayJson.ok || !gatewayJson.txHash) {
        res.status(502).json({
          ok: false,
          error:
            gatewayJson.error ||
            'Automated payout gateway rejected the transfer. Please verify gateway status.',
        });
        return;
      }

      res.json({
        ok: true,
        txHash: gatewayJson.txHash,
        provider: gatewayJson.provider || 'Configured Payout Gateway',
      });
    } catch (error) {
      res.status(502).json({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Unable to communicate with blockchain payout gateway.',
      });
    }
  });

  // Verify live on-chain payout TX hash before marking withdrawal COMPLETED (Admin-only)
  app.post('/api/withdrawals/verify-payout', async (req: Request, res: Response) => {
    let authUser: VerifiedAuthUser;
    try {
      authUser = await verifyFirebaseIdToken(req);
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      return;
    }

    const bearerToken = (req.headers.authorization || '').slice(7).trim();
    if (!(await isAuthorizedAdmin(authUser, bearerToken))) {
      res.status(403).json({ ok: false, error: 'Administrator authorization required.' });
      return;
    }

    try {
      const { withdrawalId, txHash } = req.body as {
        withdrawalId?: string;
        txHash?: string;
      };

      if (!withdrawalId || !txHash) {
        res.status(400).json({ ok: false, error: 'Withdrawal ID and payout transaction hash are required.' });
        return;
      }

      const [wdrDoc, cfgDoc] = await Promise.all([
        fetchFirestoreDocWithToken(`withdrawals/${withdrawalId}`, bearerToken),
        fetchFirestoreDocWithToken('appConfig/settings', bearerToken),
      ]);

      if (!wdrDoc) {
        res.status(404).json({ ok: false, error: 'Withdrawal request not found.' });
        return;
      }

      const method = String(wdrDoc.method || '') as CryptoMethod;
      const receivingAddress = String(wdrDoc.walletAddress || '');
      if (method !== 'USDT BEP20' && method !== 'Bitcoin BTC' && method !== 'Litecoin LTC') {
        res.status(400).json({ ok: false, error: `Unsupported payout method: ${method}` });
        return;
      }

      const ds = (cfgDoc?.depositSettings as Record<string, Record<string, unknown>> | undefined) || {};
      const { config: wdrMethodCfg } = resolveWithdrawalMethodConfig(cfgDoc, method);
      const requiredConfirmations = Number(
        wdrDoc.requiredConfirmations ?? wdrMethodCfg.requiredConfirmations
      );

      let outcome: Omit<VerificationResponsePayload, 'verificationSignature'> & { unavailable?: boolean };

      if (method === 'USDT BEP20') {
        outcome = await verifyBscUsdtDeposit({
          txHash,
          receivingAddress,
          contractAddress: String(ds.usdtBep20?.tokenContract || DEFAULT_USDT_BEP20_CONTRACT),
          minDeposit: 0.01,
          requiredConfirmations,
          screenshotAttached: true, // Withdrawals never use screenshots
          customEndpoint: ds.usdtBep20?.apiEndpoint ? String(ds.usdtBep20.apiEndpoint) : undefined,
        });
      } else {
        const depKey = method === 'Bitcoin BTC' ? 'bitcoin' : 'litecoin';
        outcome = await verifyUtxoDeposit({
          method,
          txHash,
          receivingAddress,
          minDeposit: 0.01,
          requiredConfirmations,
          screenshotAttached: true,
          customEndpoint: ds[depKey]?.apiEndpoint ? String(ds[depKey].apiEndpoint) : undefined,
        });
      }

      if (outcome.unavailable) {
        res.status(503).json({
          ok: false,
          unavailable: true,
          error: 'Blockchain Integration Unavailable – Payout verification is currently unavailable.',
          result: outcome,
        });
        return;
      }

      res.json({
        ok: true,
        result: {
          ...outcome,
          summary: outcome.passed
            ? `Payout TX confirmed on ${outcome.network} (${outcome.confirmations}/${outcome.requiredConfirmations} confirmations) to ${receivingAddress}.`
            : outcome.summary,
        },
      });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to verify payout transaction.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NVIDIA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
