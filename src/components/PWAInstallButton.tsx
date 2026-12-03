import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/chess';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'sidebar' | 'drawer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang, variant = 'sidebar' }) => {
  const { isInstallable, promptInstall } = usePWAInstall();

  if (!isInstallable) return null;

  const label = lang === 'ar' ? 'تثبيت التطبيق' : 'Install SilentMate';

  return (
    <button
      type="button"
      onClick={promptInstall}
      className={
        variant === 'drawer'
          ? 'w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold cursor-pointer'
          : 'w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#D4A853] hover:bg-[#E2BA6A] text-[#0B0D11] text-xs font-bold transition-colors cursor-pointer'
      }
    >
      <Download className="w-4 h-4 shrink-0" />
      <span>{label}</span>
    </button>
  );
};
