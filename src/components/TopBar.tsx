import React from 'react';
import { Brain, Languages, Sparkles, Scale, ShieldCheck, FlaskConical, LogOut } from 'lucide-react';
import { AuthUser, Language } from '../types';
import { copy } from '../i18n';
import BorderGlow from './BorderGlow';
import { ThemeToggle } from './ThemeToggle';
import { ThemeMode } from '../hooks/useTheme';

interface TopBarProps {
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  language: Language;
  onToggleLanguage: (lang: Language) => void;
  activeTab: 'tutor' | 'teacher' | 'memory';
  onChangeTab: (tab: 'tutor' | 'teacher' | 'memory') => void;
  user: AuthUser;
  memoryMode: 'live' | 'preview';
  sessionDay: number;
  onOpenImpact: () => void;
  onLogout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  onToggleTheme,
  language,
  onToggleLanguage,
  activeTab,
  onChangeTab,
  user,
  memoryMode,
  sessionDay,
  onOpenImpact,
  onLogout,
}) => {
  const t = copy[language];
  const tabs: Array<'tutor' | 'teacher' | 'memory'> =
    user.role === 'student' ? ['tutor', 'memory'] : ['teacher'];

  return (
    <header className="sticky top-0 z-30 border-b border-[#e6e1d6] bg-[#faf8f4]/96 transition-colors duration-200 dark:border-white/10 dark:bg-[#0c1017]/96">
      <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BorderGlow
              edgeSensitivity={30}
              glowColor="40 80 80"
              backgroundColor="#1e293b"
              borderRadius={12}
              glowRadius={24}
              glowIntensity={1}
              coneSpread={28}
              animated={false}
              colors={['#c084fc', '#f472b6', '#38bdf8']}
              className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.1]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10.5px] bg-[#1e293b] text-[#f8fafc] shadow-sm sm:h-10 sm:w-10">
                <Brain className="h-4 w-4 text-amber-300 sm:h-5 sm:w-5" />
              </div>
            </BorderGlow>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display truncate text-base font-bold tracking-tight text-[#171717] sm:text-lg">
                  Smriti
                </span>
                <span className="text-sm font-medium text-[#b45309]">স্মৃতি</span>
              </div>
              <p className="hidden text-xs text-[#64748b] md:block">{t.brandSubtitle}</p>
            </div>
          </div>

          {/* Desktop Center Nav */}
          <nav className="hidden items-center rounded-xl border border-[#e6e1d6] bg-white p-1 shadow-xs md:flex">
            {tabs.map((tab) => {
              const label =
                tab === 'tutor' ? t.tabTutor : tab === 'teacher' ? 'Teacher Dashboard' : t.tabMemory;
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangeTab(tab)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[#1e293b] text-white shadow-xs'
                      : 'text-[#475569] hover:bg-[#f5f2eb] hover:text-[#171717]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold lg:inline-flex ${
                memoryMode === 'live'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {memoryMode === 'live' ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              {memoryMode === 'live' ? t.liveBadge : t.previewBadge}
            </span>

            <div className="hidden items-center gap-1.5 rounded-lg border border-[#e6e1d6] bg-white px-2.5 py-1 text-xs sm:flex">
              <span className="max-w-[120px] truncate font-semibold text-[#171717]">
                {language === 'bn' ? user.nameBn : user.name}
              </span>
              <span className="rounded bg-[#f5f2eb] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#b45309]">
                {user.role}
              </span>
            </div>

            {user.role === 'student' && (
              <div className="hidden items-center gap-1 rounded-lg border border-[#e6e1d6] bg-[#f5f2eb] px-2.5 py-1 text-xs font-medium text-[#334155] xl:flex">
                <Sparkles className="h-3.5 w-3.5 text-[#b45309]" />
                <span>
                  {t.dayPrefix} {sessionDay}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenImpact}
              aria-label={t.impactBtn}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#d8d0c0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] transition hover:border-[#b45309] hover:text-[#b45309]"
            >
              <Scale className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{t.impactBtn}</span>
            </button>

            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={() => onToggleLanguage(language === 'en' ? 'bn' : 'en')}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#1e293b]/20 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e293b] shadow-xs transition hover:bg-[#1e293b] hover:text-white dark:border-white/12 dark:bg-[#1a2230] dark:text-slate-100 dark:hover:bg-[#273449]"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{language === 'en' ? 'বাংলা' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Second Row: Tabs + Compact Identity */}
        <div className="no-scrollbar mt-2 flex items-center justify-between gap-2 overflow-x-auto border-t border-[#ece7dc] pt-2 md:hidden">
          <nav className="flex shrink-0 items-center rounded-lg border border-[#e6e1d6] bg-white p-0.5 shadow-xs">
            {tabs.map((tab) => {
              const label =
                tab === 'tutor' ? t.tabTutor : tab === 'teacher' ? 'Teacher' : t.tabMemory;
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangeTab(tab)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-all ${
                    active ? 'bg-[#1e293b] text-white' : 'text-[#475569]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
            <span className="max-w-[115px] truncate font-semibold text-[#171717]">
              {language === 'bn' ? user.nameBn : user.name}
            </span>
            {user.role === 'student' && (
              <span className="rounded-md bg-[#f5f2eb] px-1.5 py-0.5 font-semibold text-[#334155]">
                {t.dayPrefix} {sessionDay}
              </span>
            )}
            <span
              className={`rounded-full px-2 py-0.5 font-bold ${
                memoryMode === 'live'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {memoryMode === 'live' ? 'Live' : 'Demo'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
