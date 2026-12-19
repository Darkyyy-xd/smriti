import React from 'react';
import { Check, ArrowRight, Save, CalendarClock, SearchCode, Trophy } from 'lucide-react';
import { Language } from '../types';
import { copy } from '../i18n';

interface FourStepBannerProps {
  language: Language;
  steps: {
    saved: boolean;
    returned: boolean;
    retrieved: boolean;
    continued: boolean;
  };
  onSimulateReturn?: () => void;
  canSimulateReturn: boolean;
}

export const FourStepBanner: React.FC<FourStepBannerProps> = ({
  language,
  steps,
  onSimulateReturn,
  canSimulateReturn,
}) => {
  const t = copy[language];

  const items = [
    { key: 'saved', title: t.step1Title, desc: t.step1Desc, done: steps.saved, Icon: Save },
    { key: 'returned', title: t.step2Title, desc: t.step2Desc, done: steps.returned, Icon: CalendarClock },
    { key: 'retrieved', title: t.step3Title, desc: t.step3Desc, done: steps.retrieved, Icon: SearchCode },
    { key: 'continued', title: t.step4Title, desc: t.step4Desc, done: steps.continued, Icon: Trophy },
  ];

  return (
    <section className="rounded-2xl border border-[#e6e1d6] bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-amber-500" />
          <span className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
            Geniffy Core Loop · Save → Return → Retrieve → Continue
          </span>
        </div>
        {canSimulateReturn && onSimulateReturn && (
          <button
            onClick={onSimulateReturn}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#b45309] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400e]"
          >
            {t.simulateReturn}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item, idx) => {
          const Icon = item.Icon;
          return (
            <div
              key={item.key}
              className={`relative flex items-start gap-3 rounded-xl border p-3 transition-all ${
                item.done
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-[#ece7dc] bg-[#faf8f4]/70'
              }`}
            >
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  item.done ? 'bg-emerald-600 text-white' : 'bg-[#e6e1d6] text-[#475569]'
                }`}
              >
                {item.done ? <Check className="h-4 w-4" /> : <Icon className="h-3.5 w-3.5" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <p className={`text-xs font-bold ${item.done ? 'text-emerald-900' : 'text-[#1e293b]'}`}>
                    {item.title}
                  </p>
                  {idx < 3 && (
                    <ArrowRight className="hidden h-3 w-3 text-[#cbd5e1] lg:block" />
                  )}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-[#64748b]">{item.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
