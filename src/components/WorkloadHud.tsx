import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarX2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import type { MissTodayResult, ScheduleResult, Settings } from '../types';
import { formatShortDate, relativeDayLabel } from '../utils/dates';

interface WorkloadHudProps {
  schedule: ScheduleResult;
  settings: Settings;
  todayDate: string;
  missResult: MissTodayResult | null;
  isAnimating: boolean;
  onMissToday: () => void;
  onUndoMissToday: () => void;
  onDailyHoursChange: (hours: number) => void;
  onSelectTask: (taskId: string) => void;
}

export const WorkloadHud: React.FC<WorkloadHudProps> = ({
  schedule,
  settings,
  todayDate,
  missResult,
  isAnimating,
  onMissToday,
  onUndoMissToday,
  onDailyHoursChange,
  onSelectTask,
}) => {
  const [showMovedDetails, setShowMovedDetails] = useState(true);
  const todayAlreadyMissed = settings.missedDates.includes(todayDate);

  const statusMeta = (() => {
    if (!schedule.ok) {
      return {
        label: schedule.errorType === 'cycle' ? 'Cycle Blocked' : 'Hours Needed',
        badgeClass: 'bg-[#FDECEC] text-[#9F2218] border-[#F2C3BF]',
        icon: <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />,
      };
    }
    if (schedule.status === 'Domino Alert') {
      return {
        label: 'Domino Alert',
        badgeClass: 'bg-[#FDECEC] text-[#9F2218] border-[#F2C3BF]',
        icon: <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />,
      };
    }
    if (schedule.status === 'At Risk') {
      return {
        label: 'At Risk',
        badgeClass: 'bg-[#FEF3C7] text-[#92400E] border-[#F6D58E]',
        icon: <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />,
      };
    }
    return {
      label: 'On Track',
      badgeClass: 'bg-[#E7F5EE] text-[#0B543C] border-[#B6E0CC]',
      icon: <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />,
    };
  })();

  const bufferLabel = (() => {
    if (!schedule.ok) return 'Fix error to compute buffer';
    if (schedule.isEmpty) return 'Add tasks or load sample';
    if (schedule.allCompleted) return 'All tasks completed';
    if (schedule.lateTaskIds.length > 0) {
      return `${schedule.lateTaskIds.length} task${schedule.lateTaskIds.length === 1 ? '' : 's'} past deadline`;
    }
    if (schedule.smallestBufferDays === null) return '—';
    if (schedule.smallestBufferDays === 0) return '0 days buffer (tight)';
    return `${schedule.smallestBufferDays} day${schedule.smallestBufferDays === 1 ? '' : 's'} smallest buffer`;
  })();

  return (
    <section
      aria-label="Schedule status and simulation controls"
      className="rounded-2xl border border-[#E2DDD2] bg-white p-4 shadow-[0_2px_10px_rgba(23,22,20,0.04)] sm:p-5"
    >
      {/* Top Row: Status + Finish Date + Primary Miss Today Button */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${statusMeta.badgeClass}`}
            >
              {statusMeta.icon}
              {statusMeta.label}
            </span>
            {settings.missedDates.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E2DDD2] bg-[#F6F4EE] px-2.5 py-1 text-xs font-medium text-[#57534E]">
                <CalendarX2 className="h-3.5 w-3.5" aria-hidden="true" />
                {settings.missedDates.length} missed day{settings.missedDates.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                Projected Finish
              </p>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl font-bold tracking-tight text-[#171614] sm:text-3xl">
                  {schedule.ok && schedule.overallFinishDate
                    ? formatShortDate(schedule.overallFinishDate)
                    : schedule.allCompleted
                      ? 'Done'
                      : '—'}
                </p>
                {schedule.ok && schedule.overallFinishDate && (
                  <span className="font-mono-num text-xs font-semibold text-[#57534E]">
                    {relativeDayLabel(schedule.overallFinishDate, settings.startDate)}
                  </span>
                )}
              </div>
            </div>

            <div className="h-8 w-px bg-[#E2DDD2] hidden sm:block" aria-hidden="true" />

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                Schedule Health
              </p>
              <p
                className={`text-sm font-semibold ${
                  !schedule.ok || schedule.lateTaskIds.length > 0
                    ? 'text-[#C83226]'
                    : schedule.status === 'At Risk'
                      ? 'text-[#B45309]'
                      : 'text-[#0F6B4E]'
                }`}
              >
                {bufferLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Big Miss Today Action */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
          {todayAlreadyMissed ? (
            <button
              type="button"
              onClick={onUndoMissToday}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#171614] bg-[#171614] px-5 py-3.5 text-sm font-bold text-[#F6F4EE] shadow-sm transition active:scale-[0.98] hover:bg-[#2C2A27] sm:w-auto"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              Undo Miss Today
            </button>
          ) : (
            <button
              type="button"
              onClick={onMissToday}
              disabled={!schedule.ok || schedule.isEmpty || schedule.allCompleted || isAnimating}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#C83226] px-6 py-3.5 text-base font-bold text-white shadow-[0_4px_14px_rgba(200,50,38,0.28)] transition hover:bg-[#A9271D] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[200px]"
            >
              <CalendarX2 className="h-5 w-5" aria-hidden="true" />
              {isAnimating ? 'Rippling...' : 'Miss Today'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Simulation Banner */}
      {missResult && !missResult.alreadyMissed && todayAlreadyMissed && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-4 rounded-xl border p-3.5 ${
            missResult.hasBuffer
              ? 'border-[#F6D58E] bg-[#FFFBEB]'
              : 'border-[#F2C3BF] bg-[#FDECEC]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p
                className={`font-display text-base font-bold ${
                  missResult.hasBuffer ? 'text-[#92400E]' : 'text-[#9F2218]'
                }`}
              >
                {missResult.summaryText}
              </p>
              <p className="mt-0.5 text-xs text-[#57534E]">
                {missResult.movedTasks.length === 0
                  ? 'No task finish dates changed.'
                  : `${missResult.movedTasks.length} task${missResult.movedTasks.length === 1 ? '' : 's'} shifted${
                      missResult.newlyLateCount > 0
                        ? ` · ${missResult.newlyLateCount} newly past deadline`
                        : ' · all deadlines still hold'
                    }.`}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {missResult.movedTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMovedDetails((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-[#171614] hover:bg-white"
                >
                  {showMovedDetails ? 'Hide' : 'Details'}
                  {showMovedDetails ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onUndoMissToday}
                className="inline-flex items-center gap-1 rounded-lg border border-black/15 bg-white px-2.5 py-1.5 text-xs font-bold text-[#171614] hover:bg-[#F6F4EE]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Undo
              </button>
            </div>
          </div>

          {showMovedDetails && missResult.movedTasks.length > 0 && (
            <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {missResult.movedTasks.slice(0, 8).map((m) => (
                <li key={m.taskId}>
                  <button
                    type="button"
                    onClick={() => onSelectTask(m.taskId)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-black/8 bg-white/85 px-2.5 py-1.5 text-left text-xs transition hover:bg-white"
                  >
                    <span className="truncate font-semibold text-[#171614]">{m.title}</span>
                    <span className="font-mono-num shrink-0 text-[11px] font-semibold">
                      <span className="text-[#78716C]">{formatShortDate(m.beforeFinishDate)}</span>
                      <span className="mx-1 text-[#78716C]">→</span>
                      <span className={m.becameLate || m.wasAlreadyLate ? 'text-[#C83226]' : 'text-[#B45309]'}>
                        {formatShortDate(m.afterFinishDate)}
                      </span>
                      {m.becameLate && (
                        <span className="ml-1.5 rounded bg-[#C83226] px-1 py-0.5 text-[10px] font-bold text-white">
                          LATE
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {showMovedDetails && missResult.movedTasks.length > 8 && (
            <p className="mt-1.5 text-[11px] text-[#57534E]">
              +{missResult.movedTasks.length - 8} more task{missResult.movedTasks.length - 8 === 1 ? '' : 's'} shifted later.
            </p>
          )}
        </div>
      )}

      {/* Quick Stats & Daily Hours Slider */}
      <div className="mt-4 flex flex-col gap-3 border-t border-[#ECE7DC] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-1.5 sm:max-w-xs">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="daily-hours-slider"
              className="inline-flex items-center gap-1.5 font-semibold text-[#171614]"
            >
              <Clock className="h-3.5 w-3.5 text-[#57534E]" aria-hidden="true" />
              Daily study hours
            </label>
            <span className="font-mono-num font-bold text-[#171614]">
              {settings.dailyStudyHours.toFixed(1)}h / day
            </span>
          </div>
          <input
            id="daily-hours-slider"
            type="range"
            min={0}
            max={10}
            step={0.5}
            value={settings.dailyStudyHours}
            onChange={(e) => onDailyHoursChange(parseFloat(e.target.value))}
            className="hours-slider"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#57534E]">
          <span>
            <strong className="font-mono-num text-[#171614]">{schedule.totalRemainingHours}h</strong> left
          </span>
          <span>
            <strong className="font-mono-num text-[#171614]">{schedule.tasks.length}</strong> task
            {schedule.tasks.length === 1 ? '' : 's'}
          </span>
          {schedule.ok && schedule.criticalPathHours > 0 && (
            <span>
              Critical chain:{' '}
              <strong className="font-mono-num text-[#171614]">{schedule.criticalPathHours}h</strong>
            </span>
          )}
        </div>
      </div>

      {/* Engine Error Banner (Cycle or Zero Hours) */}
      {!schedule.ok && schedule.errorMessage && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#F2C3BF] bg-[#FDECEC] p-3 text-sm text-[#9F2218]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">
              {schedule.errorType === 'cycle' ? 'Dependency cycle rejected' : 'Cannot schedule'}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed">{schedule.errorMessage}</p>
          </div>
        </div>
      )}
    </section>
  );
};
