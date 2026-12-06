import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ImageOff, Loader2 } from 'lucide-react';
import { fetchDepositScreenshotDataUrl } from '../services/nvidiaDb';
import type { CryptoMethod, DepositRequest } from '../types';

export const UsdtBep20Logo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#00D68F" fillOpacity="0.16" stroke="#00D68F" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="17" fill="#00D68F" />
    <path
      d="M15.5 16.25H32.5V19.65H25.9V22.45C29.45 22.7 32.1 23.52 32.1 24.5C32.1 25.48 29.45 26.3 25.9 26.55V33.25H22.1V26.55C18.55 26.3 15.9 25.48 15.9 24.5C15.9 23.52 18.55 22.7 22.1 22.45V19.65H15.5V16.25ZM24 25.68C27.7 25.68 30.35 25.14 30.35 24.5C30.35 23.86 27.7 23.32 24 23.32C20.3 23.32 17.65 23.86 17.65 24.5C17.65 25.14 20.3 25.68 24 25.68Z"
      fill="#080D18"
    />
  </svg>
);

export const BitcoinLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#F7931A" fillOpacity="0.16" stroke="#F7931A" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="17" fill="#F7931A" />
    <path
      d="M27.3 22.9C28.9 22.2 29.8 20.9 29.5 19.1C29.1 16.9 27.2 16.1 24.5 15.9V13.4H22.7V15.8C22.2 15.8 21.7 15.8 21.2 15.8V13.4H19.4V15.9H16V17.9C16 17.9 17.3 17.9 17.3 17.9C18 17.9 18.2 18.4 18.2 18.8V28.9C18.1 29.3 17.9 29.7 17.3 29.7H16V32H19.4V34.6H21.2V32.1H22.7V34.6H24.5V32C28 31.8 30.3 30.6 30.6 27.4C30.8 25.1 29.5 23.6 27.3 22.9ZM21.3 18.1H23.7C25.2 18.1 26.3 18.7 26.3 20C26.3 21.3 25.2 21.9 23.7 21.9H21.3V18.1ZM24.2 29.6H21.3V24.8H24.2C26.1 24.8 27.2 25.6 27.2 27.2C27.2 28.8 26.1 29.6 24.2 29.6Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const LitecoinLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#A6B4C8" fillOpacity="0.16" stroke="#A6B4C8" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="17" fill="#A6B4C8" />
    <path
      d="M21.4 15.2H25.2L23.5 21.8L26.9 20.6L26.2 23.3L22.8 24.5L21.7 28.8H30.2L29.3 32.3H16.6L18.4 25.9L16 26.7L16.7 24L19.1 23.2L21.4 15.2Z"
      fill="#080D18"
    />
  </svg>
);

export const EWalletLogo: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <circle cx="24" cy="24" r="22" fill="#FBBF24" fillOpacity="0.14" stroke="#FBBF24" strokeOpacity="0.55" strokeWidth="1.5" />
    <rect x="13" y="16" width="22" height="16" rx="4" fill="#FBBF24" fillOpacity="0.2" stroke="#FBBF24" strokeWidth="1.8" />
    <path d="M27 24C27 22.9 27.9 22 29 22H35V26H29C27.9 26 27 25.1 27 24Z" fill="#FBBF24" />
    <circle cx="29.5" cy="24" r="1" fill="#080D18" />
  </svg>
);

export const CryptoMethodLogo: React.FC<{ method: CryptoMethod; className?: string }> = ({
  method,
  className = 'w-10 h-10',
}) => {
  if (method === 'USDT BEP20') return <UsdtBep20Logo className={className} />;
  if (method === 'Bitcoin BTC') return <BitcoinLogo className={className} />;
  return <LitecoinLogo className={className} />;
};

export const CryptoQrCode: React.FC<{ value: string; label?: string; size?: number }> = ({
  value,
  label,
  size = 176,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [err, setErr] = useState(false);

  useEffect(() => {
    let active = true;
    setErr(false);
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#080D18',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setErr(true);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (err || !dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-2xl bg-white border border-slate-200 dark:border-[#26364B] flex items-center justify-center text-xs text-slate-500"
      >
        {err ? 'QR unavailable' : 'Generating QR...'}
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-2xl bg-white p-3 border border-slate-200 dark:border-[#26364B] shadow-sm">
      <img
        src={dataUrl}
        alt={label ? `${label} deposit QR code` : 'Deposit wallet QR code'}
        width={size}
        height={size}
        className="rounded-lg block"
      />
      {label && (
        <span className="font-mono text-[11px] font-semibold text-slate-700 tracking-wide">
          {label}
        </span>
      )}
    </div>
  );
};

export const DepositScreenshotPreview: React.FC<{
  deposit: DepositRequest;
  className?: string;
}> = ({ deposit, className = 'w-full max-h-[70vh] object-contain rounded-xl' }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchDepositScreenshotDataUrl(deposit)
      .then((url) => {
        if (active) {
          setSrc(url);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setSrc(deposit.screenshotData || null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [deposit]);

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#00D68F]" />
        <span className="text-xs">Loading payment confirmation screenshot...</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
        <ImageOff className="w-7 h-7" />
        <span className="text-xs">No payment screenshot attached to this deposit record.</span>
      </div>
    );
  }

  return <img src={src} alt={`Payment proof for ${deposit.depositCode || deposit.id}`} className={className} />;
};
