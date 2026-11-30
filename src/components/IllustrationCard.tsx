import React, { useState } from 'react';
import { Camera, HeartPulse, Mic } from 'lucide-react';

interface IllustrationCardProps {
  src: string;
  alt: string;
  fallbackVariant?: 'welcome' | 'scan' | 'voice';
  className?: string;
}

export const IllustrationCard: React.FC<IllustrationCardProps> = ({
  src,
  alt,
  fallbackVariant = 'welcome',
  className = '',
}) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    const FallbackIcon =
      fallbackVariant === 'scan'
        ? Camera
        : fallbackVariant === 'voice'
          ? Mic
          : HeartPulse;

    return (
      <div
        role="img"
        aria-label={alt}
        className={`bg-gradient-to-br from-[#E6F4F1] via-[#F4F9F7] to-[#FEF3C7] flex flex-col items-center justify-center p-6 text-[#0F766E] ${className}`}
      >
        <div className="w-14 h-14 rounded-2xl bg-white/85 shadow-sm flex items-center justify-center">
          <FallbackIcon className="w-7 h-7" />
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`w-full h-full object-cover select-none ${className}`}
    />
  );
};
