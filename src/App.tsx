import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Edit3,
  FileUp,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { createSampleSyllabus } from './data/sampleSyllabus';
import { generateRescuePlan, scheduleTasks, simulateMissToday } from './engine/scheduler';
import type { MissTodayResult, RescueAction, Settings, Task } from './types';
import { formatShortDate, getTodayISO } from './utils/dates';
import {
  exportStateAsJSON,
  loadFromStorage,
  parseAndValidateJSON,
  saveToStorage,
} from './utils/storage';
import { WorkloadHud } from './components/WorkloadHud';
import { TaskGraphCanvas } from './components/TaskGraphCanvas';
import { RescuePlan } from './components/RescuePlan';
import { TaskManager } from './components/TaskManager';
import { ShareCard } from './components/ShareCard';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
  undoAction?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function App() {
  const todayDate = useMemo(() => getTodayISO(), []);

  const initialData = useMemo(() => {
    const saved = loadFromStorage();
    if (saved) return saved;
    const sample = createSampleSyllabus(todayDate);
    return { version: 1, tasks: sample.tasks, settings: sample.settings };
  }, [todayDate]);

  const [tasks, setTasks] = useState<Task[]>(initialData.tasks);
  const [settings, setSettings] = useState<Settings>(initialData.settings);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [missResult, setMissResult] = useState<MissTodayResult | null>(null);
  const [rippledSlips, setRippledSlips] = useState<Record<string, number>>({});
  const [activeRippleEdgeKeys, setActiveRippleEdgeKeys] = useState<Set<string>>(new Set());
  const [isAnimating, setIsAnimating] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [taskFilter, setTaskFilter] = useState<'all' | 'critical' | 'late' | 'optional'>('all');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: ToastState['tone'] = 'info', undoAction?: () => void) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ message, tone, undoAction });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, undoAction ? 6000 : 3500);
    },
    []
  );

  const clearAnimationTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    setIsAnimating(false);
  }, []);

  useEffect(() => {
    return () => {
      clearAnimationTimers();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [clearAnimationTimers]);

  // Persist to localStorage automatically
  useEffect(() => {
    saveToStorage(tasks, settings);
  }, [tasks, settings]);

  // Core deterministic calculations
  const schedule = useMemo(() => scheduleTasks(tasks, settings), [tasks, settings]);
  const rescuePlan = useMemo(
    () => generateRescuePlan(tasks, settings, schedule),
    [tasks, settings, schedule]
  );

  const editingTask = useMemo(
    () => (editingTaskId ? tasks.find((t) => t.id === editingTaskId) ?? null : null),
    [editingTaskId, tasks]
  );

  const clearMissHighlight = useCallback(() => {
    clearAnimationTimers();
    setRippledSlips({});
    setActiveRippleEdgeKeys(new Set());
  }, [clearAnimationTimers]);

  const handleMissToday = useCallback(() => {
    const result = simulateMissToday(tasks, settings, todayDate);
    if (result.alreadyMissed) {
      showToast('Today is already marked as missed.', 'info');
      return;
    }

    clearAnimationTimers();
    setSettings(result.nextSettings);
    setMissResult(result);

    const moved = result.movedTasks;
    if (moved.length === 0) {
      setRippledSlips({});
      setActiveRippleEdgeKeys(new Set());
      showToast(result.summaryText, 'success');
      return;
    }

    if (prefersReducedMotion()) {
      const slipMap: Record<string, number> = {};
      for (const m of moved) slipMap[m.taskId] = m.slipDays;
      setRippledSlips(slipMap);
      showToast(result.summaryText, result.hasBuffer ? 'info' : 'error');
      return;
    }

    // Node-by-node domino cascade animation
    setIsAnimating(true);
    setRippledSlips({});
    setActiveRippleEdgeKeys(new Set());

    const stepMs = Math.min(200, Math.max(110, Math.floor(1500 / moved.length)));
    moved.forEach((m, idx) => {
      const tid = window.setTimeout(() => {
        setRippledSlips((prev) => ({ ...prev, [m.taskId]: m.slipDays }));
        // Light up incoming edges from prerequisites that also moved
        const task = tasks.find((t) => t.id === m.taskId);
        if (task && task.prerequisiteIds.length > 0) {
          setActiveRippleEdgeKeys((prev) => {
            const next = new Set(prev);
            for (const pid of task.prerequisiteIds) {
              next.add(`${pid}->${m.taskId}`);
            }
            return next;
          });
        }
        if (idx === moved.length - 1) {
          setIsAnimating(false);
          // Fade out flowing dash animation after cascade settles
          const fadeId = window.setTimeout(() => {
            setActiveRippleEdgeKeys(new Set());
          }, 1200);
          timersRef.current.push(fadeId);
        }
      }, idx * stepMs);
      timersRef.current.push(tid);
    });
  }, [tasks, settings, todayDate, clearAnimationTimers, showToast]);

  const handleUndoMissToday = useCallback(() => {
    clearMissHighlight();
    setSettings((prev) => ({
      ...prev,
      missedDates: prev.missedDates.filter((d) => d !== todayDate),
    }));
    setMissResult(null);
    showToast('Restored today as an active study day.', 'success');
  }, [todayDate, clearMissHighlight, showToast]);

  const handleDailyHoursChange = useCallback(
    (hours: number) => {
      const clamped = Math.max(0, Math.min(14, Math.round(hours * 2) / 2));
      setSettings((prev) => ({ ...prev, dailyStudyHours: clamped }));
      clearMissHighlight();
    },
    [clearMissHighlight]
  );

  const handleSaveTask = useCallback(
    (task: Task, isNew: boolean) => {
      setTasks((prev) => {
        if (isNew) return [...prev, task];
        return prev.map((t) => (t.id === task.id ? task : t));
      });
      setSelectedTaskId(task.id);
      clearMissHighlight();
      showToast(isNew ? `Added "${task.title}".` : `Updated "${task.title}".`, 'success');
    },
    [clearMissHighlight, showToast]
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const snapshot = tasks;
      setTasks((prev) =>
        prev
          .filter((t) => t.id !== taskId)
          .map((t) => ({
            ...t,
            prerequisiteIds: t.prerequisiteIds.filter((pid) => pid !== taskId),
          }))
      );
      if (selectedTaskId === taskId) setSelectedTaskId(null);
      clearMissHighlight();
      showToast(`Deleted "${target.title}".`, 'info', () => {
        setTasks(snapshot);
        showToast(`Restored "${target.title}".`, 'success');
      });
    },
    [tasks, selectedTaskId, clearMissHighlight, showToast]
  );

  const handleToggleComplete = useCallback(
    (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;
      const isCurrentlyDone = target.completedHours >= target.estimatedHours;
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                completedHours: isCurrentlyDone ? 0 : t.estimatedHours,
              }
            : t
        )
      );
      clearMissHighlight();
      showToast(
        isCurrentlyDone ? `Reopened "${target.title}".` : `Completed "${target.title}".`,
        'success'
      );
    },
    [tasks, clearMissHighlight, showToast]
  );

  const handleApplyRescueAction = useCallback(
    (action: RescueAction) => {
      if (action.type === 'do-first' && action.payload.taskId) {
        setSelectedTaskId(action.payload.taskId);
        showToast(`Highlighted "${action.title}".`, 'info');
        window.scrollTo({ top: 180, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        return;
      }

      if (action.type === 'add-hours' && typeof action.payload.newDailyStudyHours === 'number') {
        const prevHours = settings.dailyStudyHours;
        const nextHours = action.payload.newDailyStudyHours;
        setSettings((prev) => ({ ...prev, dailyStudyHours: nextHours }));
        clearMissHighlight();
        showToast(`Updated daily study hours to ${nextHours}h/day.`, 'success', () => {
          setSettings((prev) => ({ ...prev, dailyStudyHours: prevHours }));
        });
        return;
      }

      if (action.type === 'drop-optional' && action.payload.dropTaskId) {
        handleDeleteTask(action.payload.dropTaskId);
      }
    },
    [settings.dailyStudyHours, clearMissHighlight, handleDeleteTask, showToast]
  );

  const handleLoadSample = useCallback(() => {
    const sample = createSampleSyllabus(todayDate);
    setTasks(sample.tasks);
    setSettings(sample.settings);
    setSelectedTaskId(null);
    setMissResult(null);
    clearMissHighlight();
    setConfirmReset(false);
    showToast('Loaded 10 sample college tasks.', 'success');
  }, [todayDate, clearMissHighlight, showToast]);

  const handleResetConfirmed = useCallback(() => {
    const prevTasks = tasks;
    const prevSettings = settings;
    setTasks([]);
    setSettings({ startDate: todayDate, dailyStudyHours: 3.5, missedDates: [] });
    setSelectedTaskId(null);
    setMissResult(null);
    clearMissHighlight();
    setConfirmReset(false);
    showToast('Cleared all tasks.', 'info', () => {
      setTasks(prevTasks);
      setSettings(prevSettings);
      showToast('Restored previous workspace.', 'success');
    });
  }, [tasks, settings, todayDate, clearMissHighlight, showToast]);

  const handleExportJSON = useCallback(() => {
    const json = exportStateAsJSON(tasks, settings);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `graphpulse-ai-${settings.startDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported schedule JSON.', 'success');
  }, [tasks, settings, showToast]);

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const result = parseAndValidateJSON(text);
        if (!result.ok || !result.data) {
          showToast(result.error ?? 'Invalid JSON file.', 'error');
          return;
        }
        // Check if imported tasks contain cycles before accepting
        const check = scheduleTasks(result.data.tasks, {
          ...result.data.settings,
          dailyStudyHours: Math.max(0.5, result.data.settings.dailyStudyHours),
        });
        if (!check.ok && check.errorType === 'cycle') {
          showToast(check.errorMessage ?? 'Imported file has a dependency cycle.', 'error');
          return;
        }
        setTasks(result.data.tasks);
        setSettings(result.data.settings);
        setSelectedTaskId(null);
        setMissResult(null);
        clearMissHighlight();
        showToast(`Imported ${result.data.tasks.length} tasks.`, 'success');
      } catch {
        showToast('Could not read the selected file.', 'error');
      }
    },
    [clearMissHighlight, showToast]
  );

  const filteredTasks = useMemo(() => {
    const list = schedule.ok
      ? schedule.tasks
      : tasks.map((t) => ({
          task: t,
          remainingHours: Math.max(0, t.estimatedHours - t.completedHours),
          isCompleted: t.completedHours >= t.estimatedHours,
          finishDate: null,
          bufferDays: null,
          isLate: false,
          isAtRisk: false,
          isOnCriticalPath: false,
          bottleneckReason: 'Fix schedule error to compute bottleneck.',
        }));
    if (taskFilter === 'critical') return list.filter((st) => st.isOnCriticalPath);
    if (taskFilter === 'late') return list.filter((st) => st.isLate || st.isAtRisk);
    if (taskFilter === 'optional') return list.filter((st) => st.task.optional);
    return list;
  }, [schedule, tasks, taskFilter]);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F6F4EE] text-[#171614]">
      {/* Hidden JSON import input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E2DDD2] bg-[#F6F4EE]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#171614] text-[#F6F4EE] shadow-sm"
              aria-hidden="true"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <circle cx="5" cy="6" r="2.6" fill="#F6F4EE" />
                <circle cx="19" cy="6" r="2.6" fill="#93C5FD" />
                <circle cx="12" cy="18" r="2.9" fill="#EF4444" />
                <path
                  d="M7.2 7.5 L10.6 15.4 M16.8 7.5 L13.4 15.4"
                  stroke="#F6F4EE"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold leading-tight text-[#171614] sm:text-lg">
                GraphPulse AI
              </h1>
              <p className="truncate text-[11px] font-medium text-[#57534E]">
                Missed one day? See what falls next.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEC1] bg-white px-2.5 py-2 text-xs font-bold text-[#171614] transition hover:border-[#171614] sm:px-3"
              aria-label="Open share card"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingTaskId(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#171614] px-3 py-2 text-xs font-bold text-[#F6F4EE] transition hover:bg-[#2C2A27]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Task</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl space-y-4 px-3 pb-20 pt-3.5 sm:space-y-5 sm:px-5 sm:pt-5">
        {/* 1. First-screen HUD: Status, Finish Date, Big Miss Today Button, Hours Slider */}
        <WorkloadHud
          schedule={schedule}
          settings={settings}
          todayDate={todayDate}
          missResult={missResult}
          isAnimating={isAnimating}
          onMissToday={handleMissToday}
          onUndoMissToday={handleUndoMissToday}
          onDailyHoursChange={handleDailyHoursChange}
          onSelectTask={(id) => setSelectedTaskId(id)}
        />

        {/* 2. Custom SVG Dependency Graph */}
        <TaskGraphCanvas
          schedule={schedule}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
          onEditTask={(id) => {
            setEditingTaskId(id);
            setDrawerOpen(true);
          }}
          onToggleComplete={handleToggleComplete}
          onDeleteTask={handleDeleteTask}
          rippledSlips={rippledSlips}
          activeRippleEdgeKeys={activeRippleEdgeKeys}
        />

        {/* 3. Rescue Plan */}
        <RescuePlan plan={rescuePlan} onApplyAction={handleApplyRescueAction} />

        {/* 4. Task List & Bottleneck Explanations */}
        <section
          aria-label="All tasks and bottleneck explanations"
          className="rounded-2xl border border-[#E2DDD2] bg-white p-4 shadow-[0_2px_10px_rgba(23,22,20,0.04)] sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#171614]">
                Tasks &amp; Bottlenecks
              </h2>
              <p className="text-xs text-[#57534E]">
                One plain sentence explaining every task&apos;s risk or dependency impact
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'critical', label: 'Critical' },
                  { id: 'late', label: 'At Risk / Late' },
                  { id: 'optional', label: 'Optional' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTaskFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    taskFilter === tab.id
                      ? 'bg-[#171614] text-[#F6F4EE]'
                      : 'border border-[#E2DDD2] bg-[#FCFBFA] text-[#57534E] hover:text-[#171614]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#D4CEC1] px-4 py-8 text-center text-xs text-[#78716C]">
              {tasks.length === 0
                ? 'Your task list is empty. Add a task or load the sample syllabus.'
                : 'No tasks match this filter.'}
            </div>
          ) : (
            <ul className="mt-3.5 divide-y divide-[#ECE7DC]">
              {filteredTasks.map((st) => (
                <li
                  key={st.task.id}
                  className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    selectedTaskId === st.task.id ? 'rounded-xl bg-[#F6F4EE]/70 px-2.5 -mx-2.5' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedTaskId(st.task.id)}
                        className={`text-left font-display text-sm font-bold hover:underline ${
                          st.isCompleted ? 'text-[#78716C] line-through' : 'text-[#171614]'
                        }`}
                      >
                        {st.task.title}
                      </button>
                      <span className="font-mono-num rounded bg-[#F2EFE8] px-1.5 py-0.5 text-[10px] font-bold text-[#57534E]">
                        {st.task.subject}
                      </span>
                      {st.isOnCriticalPath && (
                        <span className="font-mono-num rounded bg-[#1E40AF] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          CRITICAL
                        </span>
                      )}
                      {st.task.optional && (
                        <span className="font-mono-num rounded border border-[#C7C0B2] px-1.5 py-0.5 text-[10px] font-bold text-[#57534E]">
                          OPT
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#57534E]">
                      {st.bottleneckReason}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="font-mono-num text-xs font-bold text-[#171614]">
                        {st.isCompleted ? 'Done' : formatShortDate(st.finishDate)}
                      </p>
                      <p className="font-mono-num text-[11px] text-[#78716C]">
                        Due {formatShortDate(st.task.deadline)} · {st.remainingHours}h left
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(st.task.id)}
                        aria-label={st.isCompleted ? `Reopen ${st.task.title}` : `Mark ${st.task.title} done`}
                        className={`rounded-lg border p-1.5 transition ${
                          st.isCompleted
                            ? 'border-[#0F6B4E] bg-[#E7F5EE] text-[#0F6B4E]'
                            : 'border-[#E2DDD2] bg-white text-[#57534E] hover:border-[#0F6B4E] hover:text-[#0F6B4E]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTaskId(st.task.id);
                          setDrawerOpen(true);
                        }}
                        aria-label={`Edit ${st.task.title}`}
                        className="rounded-lg border border-[#E2DDD2] bg-white p-1.5 text-[#57534E] hover:border-[#171614] hover:text-[#171614]"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 5. Data & Workspace Controls (Load Sample, Export, Import, Reset with in-page confirm) */}
        <section
          aria-label="Data controls"
          className="flex flex-col gap-3 rounded-2xl border border-[#E2DDD2] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEC1] bg-[#FCFBFA] px-3 py-2 text-xs font-bold text-[#171614] hover:border-[#171614]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Load Sample
            </button>
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEC1] bg-[#FCFBFA] px-3 py-2 text-xs font-bold text-[#171614] hover:border-[#171614]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CEC1] bg-[#FCFBFA] px-3 py-2 text-xs font-bold text-[#171614] hover:border-[#171614]"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              Import JSON
            </button>
          </div>

          <div className="flex items-center gap-2">
            {confirmReset ? (
              <>
                <span className="text-xs font-semibold text-[#9F2218]">Clear all tasks?</span>
                <button
                  type="button"
                  onClick={handleResetConfirmed}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#C83226] px-3 py-2 text-xs font-bold text-white hover:bg-[#A9271D]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Yes, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-[#D4CEC1] bg-white px-3 py-2 text-xs font-semibold text-[#57534E]"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F2C3BF] bg-[#FDECEC] px-3 py-2 text-xs font-bold text-[#9F2218] hover:bg-[#FBD9D6]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </section>

        {/* Honest Footer Disclosure */}
        <footer className="px-1 pt-1 text-center text-[11px] leading-relaxed text-[#78716C]">
          <p>
            <strong>GraphPulse AI</strong> uses a deterministic heuristic dependency scheduler
            running entirely in your browser — no AI model, backend, or API keys are used. All data
            stays in <code className="font-mono-num">localStorage</code>.
          </p>
        </footer>
      </main>

      {/* Add / Edit Task Drawer */}
      <TaskManager
        open={drawerOpen}
        editingTask={editingTask}
        allTasks={tasks}
        startDate={settings.startDate}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />

      {/* 1080×1920 Share Card Modal */}
      <ShareCard
        open={shareOpen}
        schedule={schedule}
        settings={settings}
        missResult={missResult}
        rescuePlan={rescuePlan}
        onClose={() => setShareOpen(false)}
      />

      {/* Toast Notification with Optional Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#171614]/15 bg-[#171614] px-4 py-3 text-xs font-medium text-[#F6F4EE] shadow-xl"
        >
          <span className="flex items-center gap-2">
            {toast.tone === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#FCA5A5]" aria-hidden="true" />
            ) : toast.tone === 'success' ? (
              <Check className="h-4 w-4 shrink-0 text-[#86EFAC]" aria-hidden="true" />
            ) : null}
            <span>{toast.message}</span>
          </span>
          {toast.undoAction && (
            <button
              type="button"
              onClick={() => {
                toast.undoAction?.();
                setToast(null);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#F6F4EE] px-2.5 py-1 text-[11px] font-bold text-[#171614] hover:bg-white"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
