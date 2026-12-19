import React from 'react';
import { Brain, Languages, Sparkles, Scale, ShieldCheck, FlaskConical } from 'lucide-react';
import { Language, StudentSummary } from '../types';
import { copy } from '../i18n';

interface TopBarProps {
  language: Language;
  onToggleLanguage: (lang: Language) => void;
  activeTab: 'tutor' | 'teacher' | 'memory';
  onChangeTab: (tab: 'tutor' | 'teacher' | 'memory') => void;
  students: StudentSummary[];
  activeStudentId: string;
  onSelectStudent: (id: string) => void;
  memoryMode: 'live' | 'preview';
  sessionDay: number;
  onOpenImpact: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  language,
  onToggleLanguage,
  activeTab,
  onChangeTab,
  students,
  activeStudentId,
  onSelectStudent,
  memoryMode,
  sessionDay,
  onOpenImpact,
}) => {
  const t = copy[language];

  return (
    <header className="sticky top-0 z-30 border-b border-[#e6e1d6] bg-[#faf8f4]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1e293b] text-[#f8fafc] shadow-sm">
            <Brain className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-lg font-bold tracking-tight text-[#171717]">
                SmritiTutor
              </span>
              <span className="text-sm font-medium text-[#b45309]">স্মৃতি</span>
            </div>
            <p className="hidden text-xs text-[#64748b] sm:block">{t.brandSubtitle}</p>
          </div>
        </div>

        {/* Center Nav Pills */}
        <nav className="flex items-center rounded-xl border border-[#e6e1d6] bg-white p-1 shadow-xs">
          {(['tutor', 'teacher', 'memory'] as const).map((tab) => {
            const label = tab === 'tutor' ? t.tabTutor : tab === 'teacher' ? t.tabTeacher : t.tabMemory;
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => onChangeTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-sm ${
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

        {/* Right controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status badge */}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              memoryMode === 'live'
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border border-amber-200 bg-amber-50 text-amber-800'
            }`}
            title={
              memoryMode === 'live'
                ? 'Connected to live Geniffy Cloud API via server GENIFFY_API_KEY'
                : 'Running with local persistent preview store mirroring Geniffy API contract. Add GENIFFY_API_KEY to .env for live cloud.'
            }
          >
            {memoryMode === 'live' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5" />
            )}
            {memoryMode === 'live' ? t.liveBadge : t.previewBadge}
          </span>

          {/* Student picker */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[#e6e1d6] bg-white px-2.5 py-1 text-xs">
            <span className="hidden text-[#64748b] md:inline">{t.studentLabel}:</span>
            <select
              value={activeStudentId}
              onChange={(e) => onSelectStudent(e.target.value)}
              className="bg-transparent font-semibold text-[#171717] outline-none"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {language === 'bn' ? s.nameBn : s.name} ({s.batch})
                </option>
              ))}
            </select>
          </div>

          {/* Day indicator */}
          <div className="hidden items-center gap-1 rounded-lg border border-[#e6e1d6] bg-[#f5f2eb] px-2.5 py-1 text-xs font-medium text-[#334155] sm:flex">
            <Sparkles className="h-3.5 w-3.5 text-[#b45309]" />
            <span>
              {t.dayPrefix} {sessionDay}
            </span>
          </div>

          {/* Before/After impact */}
          <button
            onClick={onOpenImpact}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8d0c0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] transition hover:border-[#b45309] hover:text-[#b45309]"
          >
            <Scale className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t.impactBtn}</span>
          </button>

          {/* Language toggle */}
          <button
            onClick={() => onToggleLanguage(language === 'en' ? 'bn' : 'en')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1e293b] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1e293b] transition hover:bg-[#1e293b] hover:text-white"
            title="Switch language between English and Bengali"
          >
            <Languages className="h-3.5 w-3.5" />
            {language === 'en' ? 'বাংলা' : 'EN'}
          </button>
        </div>
      </div>
    </header>
  );
};
