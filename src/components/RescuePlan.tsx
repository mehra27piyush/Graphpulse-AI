import React from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Clock3,
  LifeBuoy,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { RescueAction, RescuePlanResult } from '../types';
import { formatShortDate } from '../utils/dates';

interface RescuePlanProps {
  plan: RescuePlanResult;
  onApplyAction: (action: RescueAction) => void;
}

export const RescuePlan: React.FC<RescuePlanProps> = ({ plan, onApplyAction }) => {
  const iconFor = (type: RescueAction['type']) => {
    switch (type) {
      case 'do-first':
        return <Zap className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />;
      case 'add-hours':
        return <Clock3 className="h-4 w-4 text-[#0F6B4E]" aria-hidden="true" />;
      case 'drop-optional':
        return <Trash2 className="h-4 w-4 text-[#B45309]" aria-hidden="true" />;
    }
  };

  const labelFor = (type: RescueAction['type']) => {
    switch (type) {
      case 'do-first':
        return 'Do First';
      case 'add-hours':
        return 'Add Hours';
      case 'drop-optional':
        return 'Drop Optional';
    }
  };

  return (
    <section
      aria-label="Rescue Plan"
      className="rounded-2xl border border-[#E2DDD2] bg-white p-4 shadow-[0_2px_10px_rgba(23,22,20,0.04)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F6F4EE] text-[#171614]">
            <LifeBuoy className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#171614]">Rescue Plan</h2>
            <p className="text-xs text-[#57534E]">Up to 3 deterministic moves to protect deadlines</p>
          </div>
        </div>
      </div>

      {!plan.needed ? (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#B6E0CC] bg-[#E7F5EE] p-3.5 text-sm text-[#0B543C]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{plan.verdictMessage}</p>
            <p className="mt-0.5 text-xs opacity-90">
              Tap <strong>Miss Today</strong> above to stress-test your syllabus against an unexpected day off.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {/* Verdict Banner */}
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed ${
              plan.canSaveAllDeadlines
                ? 'border-[#E2DDD2] bg-[#F6F4EE] text-[#171614]'
                : 'border-[#F2C3BF] bg-[#FDECEC] text-[#9F2218]'
            }`}
          >
            {plan.canSaveAllDeadlines ? (
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1E40AF]" aria-hidden="true" />
            ) : (
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-[#C83226]" aria-hidden="true" />
            )}
            <p className="font-medium">{plan.verdictMessage}</p>
          </div>

          {/* Action Cards */}
          {plan.actions.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {plan.actions.map((action) => (
                <article
                  key={action.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2DDD2] bg-[#FCFBFA] p-3.5 transition hover:border-[#C7C0B2]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#57534E]">
                        {iconFor(action.type)}
                        {labelFor(action.type)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          action.savesAllDeadlines
                            ? 'bg-[#E7F5EE] text-[#0B543C]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {action.impactLabel}
                      </span>
                    </div>

                    <h3 className="mt-2 font-display text-sm font-bold text-[#171614]">
                      {action.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                      {action.description}
                    </p>
                  </div>

                  <div className="mt-3 space-y-2.5 border-t border-[#ECE7DC] pt-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#78716C]">Finish date</span>
                      <span className="font-mono-num inline-flex items-center gap-1 font-bold text-[#171614]">
                        <span className="text-[#78716C]">
                          {formatShortDate(action.beforeFinishDate)}
                        </span>
                        <ArrowRight className="h-3 w-3 text-[#78716C]" aria-hidden="true" />
                        <span
                          className={
                            action.afterFinishDate !== action.beforeFinishDate
                              ? 'text-[#0F6B4E]'
                              : 'text-[#171614]'
                          }
                        >
                          {formatShortDate(action.afterFinishDate)}
                        </span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyAction(action)}
                      className="w-full rounded-lg border border-[#171614] bg-white px-3 py-2 text-xs font-bold text-[#171614] transition hover:bg-[#171614] hover:text-[#F6F4EE] active:scale-[0.99]"
                    >
                      {action.type === 'do-first'
                        ? 'Inspect Task'
                        : action.type === 'add-hours'
                          ? `Apply ${action.payload.newDailyStudyHours}h/day`
                          : 'Drop Optional Task'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
