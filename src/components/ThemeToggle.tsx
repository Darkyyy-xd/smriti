import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { ThemeMode } from '../hooks/useTheme';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: (event: React.MouseEvent<HTMLButtonElement>) => void;
  showLabel?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme,
  onToggle,
  showLabel = false,
  className = '',
}) => {
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`theme-toggle-btn group relative inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-[#d8d0c0] bg-[#fffdf9] px-2.5 py-1.5 text-xs font-semibold text-[#334155] shadow-xs transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] hover:border-[#b45309]/60 hover:text-[#b45309] active:scale-95 dark:border-white/12 dark:bg-[#1a2230] dark:text-amber-300 dark:hover:border-amber-400/50 dark:hover:bg-[#222c3d] ${className}`}
    >
      <span className="relative h-4 w-4">
        <Sun
          className={`absolute inset-0 h-4 w-4 text-amber-500 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            isDark
              ? 'rotate-90 scale-0 opacity-0'
              : 'rotate-0 scale-100 opacity-100'
          }`}
        />
        <Moon
          className={`absolute inset-0 h-4 w-4 text-amber-300 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            isDark
              ? 'rotate-0 scale-100 opacity-100'
              : '-rotate-90 scale-0 opacity-0'
          }`}
        />
      </span>
      {showLabel && (
        <span className="whitespace-nowrap text-[11px] font-semibold">
          {isDark ? 'Light' : 'Dark'}
        </span>
      )}
    </button>
  );
};
