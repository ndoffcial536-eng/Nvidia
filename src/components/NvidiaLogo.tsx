import React from 'react';

interface NvidiaLogoProps {
  compact?: boolean;
  className?: string;
}

export const NvidiaLogo: React.FC<NvidiaLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      {/* Original Geometric Prism Vault Emblem — distinct from NVIDIA Corporation */}
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="2" width="28" height="28" rx="7" className="fill-[#0B1221] dark:fill-[#0E1729]" stroke="#10B981" strokeWidth="1.5" />
        <path
          d="M10 22V10L22 22V10"
          stroke="#10B981"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 6.5L25.5 16L16 25.5"
          stroke="#34D399"
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.65"
        />
      </svg>
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          NVIDIA
        </span>
      )}
    </div>
  );
};
