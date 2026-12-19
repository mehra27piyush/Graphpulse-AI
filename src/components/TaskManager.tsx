import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Plus, Trash2, X } from 'lucide-react';
import type { Task } from '../types';
import { wouldCreateCycle } from '../engine/scheduler';
import { addDaysISO, getTodayISO, isValidDateString } from '../utils/dates';

interface TaskManagerProps {
  open: boolean;
  editingTask: Task | null;
  allTasks: Task[];
  startDate: string;
  onClose: () => void;
  onSave: (task: Task, isNew: boolean) => void;
  onDelete: (taskId: string) => void;
}

function makeSlugId(title: string, existingIds: Set<string>): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'task';
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export const TaskManager: React.FC<TaskManagerProps> = ({
  open,
  editingTask,
  allTasks,
  startDate,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('2');
  const [completedHours, setCompletedHours] = useState('0');
  const [deadline, setDeadline] = useState(() => addDaysISO(startDate || getTodayISO(), 3));
  const [prerequisiteIds, setPrerequisiteIds] = useState<string[]>([]);
  const [optional, setOptional] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingTask) {
      setTitle(editingTask.title);
      setSubject(editingTask.subject);
      setEstimatedHours(String(editingTask.estimatedHours));
      setCompletedHours(String(editingTask.completedHours));
      setDeadline(editingTask.deadline);
      setPrerequisiteIds(editingTask.prerequisiteIds);
      setOptional(editingTask.optional);
    } else {
      setTitle('');
      setSubject('');
      setEstimatedHours('2');
      setCompletedHours('0');
      setDeadline(addDaysISO(startDate || getTodayISO(), 4));
      setPrerequisiteIds([]);
      setOptional(false);
    }
  }, [open, editingTask, startDate]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentId = editingTask?.id ?? '__draft_task__';
  const availablePrereqs = allTasks.filter((t) => t.id !== editingTask?.id);

  const togglePrereq = (prereqId: string) => {
    setError(null);
    if (prerequisiteIds.includes(prereqId)) {
      setPrerequisiteIds((prev) => prev.filter((id) => id !== prereqId));
      return;
    }
    const candidate = [...prerequisiteIds, prereqId];
    const check = wouldCreateCycle(allTasks, currentId, candidate);
    if (check.createsCycle) {
      setError(check.message ?? 'Adding this prerequisite would create a dependency cycle.');
      return;
    }
    setPrerequisiteIds(candidate);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a task title.');
      return;
    }

    const est = parseFloat(estimatedHours);
    if (!Number.isFinite(est) || est < 0) {
      setError('Estimated hours must be 0 or greater.');
      return;
    }

    const compRaw = parseFloat(completedHours);
    const comp = Number.isFinite(compRaw) ? Math.max(0, Math.min(est, compRaw)) : 0;

    if (!isValidDateString(deadline)) {
      setError('Please select a valid deadline date.');
      return;
    }

    const existingIds = new Set(allTasks.map((t) => t.id));
    const finalId = editingTask ? editingTask.id : makeSlugId(trimmedTitle, existingIds);

    const cycleCheck = wouldCreateCycle(allTasks, finalId, prerequisiteIds);
    if (cycleCheck.createsCycle) {
      setError(cycleCheck.message ?? 'Dependency cycle detected.');
      return;
    }

    onSave(
      {
        id: finalId,
        title: trimmedTitle,
        subject: subject.trim() || 'GENERAL',
        estimatedHours: Math.round(est * 100) / 100,
        completedHours: Math.round(comp * 100) / 100,
        deadline,
        prerequisiteIds,
        optional,
      },
      !editingTask
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#171614]/45 backdrop-blur-[2px] sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={editingTask ? 'Edit task' : 'Add task'}
      onClick={onClose}
    >
      <div
        className="animate-sheet-in flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E2DDD2] bg-[#FCFBFA] shadow-2xl sm:max-h-none sm:h-full sm:max-w-md sm:rounded-none sm:rounded-l-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ECE7DC] bg-white px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#171614]">
              {editingTask ? 'Edit Task' : 'Add Task'}
            </h2>
            <p className="text-xs text-[#57534E]">
              {editingTask
                ? 'Changes immediately recalculate the dependency graph.'
                : 'Add an assignment and link any prerequisites.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg border border-[#E2DDD2] bg-white p-1.5 text-[#57534E] hover:bg-[#F6F4EE] hover:text-[#171614]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto px-5 py-4">
          <div className="space-y-4 flex-1">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#F2C3BF] bg-[#FDECEC] p-3 text-xs font-medium text-[#9F2218]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="task-title" className="block text-xs font-bold text-[#171614]">
                Task title *
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Operating Systems Lab 3"
                className="mt-1 w-full rounded-xl border border-[#D4CEC1] bg-white px-3 py-2.5 text-sm text-[#171614] outline-none focus:border-[#171614] focus:ring-2 focus:ring-[#171614]/10"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-subject" className="block text-xs font-bold text-[#171614]">
                  Course / Subject
                </label>
                <input
                  id="task-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="CS201"
                  className="mt-1 w-full rounded-xl border border-[#D4CEC1] bg-white px-3 py-2.5 text-sm text-[#171614] outline-none focus:border-[#171614] focus:ring-2 focus:ring-[#171614]/10"
                />
              </div>

              <div>
                <label htmlFor="task-deadline" className="block text-xs font-bold text-[#171614]">
                  Deadline *
                </label>
                <input
                  id="task-deadline"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-[#D4CEC1] bg-white px-3 py-2.5 text-sm text-[#171614] outline-none focus:border-[#171614] focus:ring-2 focus:ring-[#171614]/10"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-est" className="block text-xs font-bold text-[#171614]">
                  Estimated hours
                </label>
                <input
                  id="task-est"
                  type="number"
                  min={0}
                  max={200}
                  step={0.5}
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-[#D4CEC1] bg-white px-3 py-2.5 text-sm text-[#171614] outline-none focus:border-[#171614] focus:ring-2 focus:ring-[#171614]/10"
                />
              </div>

              <div>
                <label htmlFor="task-done" className="block text-xs font-bold text-[#171614]">
                  Completed hours
                </label>
                <input
                  id="task-done"
                  type="number"
                  min={0}
                  max={200}
                  step={0.5}
                  value={completedHours}
                  onChange={(e) => setCompletedHours(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-xl border border-[#D4CEC1] bg-white px-3 py-2.5 text-sm text-[#171614] outline-none focus:border-[#171614] focus:ring-2 focus:ring-[#171614]/10"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E2DDD2] bg-white px-3.5 py-3">
              <div>
                <p className="text-xs font-bold text-[#171614]">Optional task</p>
                <p className="text-[11px] text-[#57534E]">
                  Rescue Plan can recommend dropping this if deadlines slip.
                </p>
              </div>
              <input
                type="checkbox"
                checked={optional}
                onChange={(e) => setOptional(e.target.checked)}
                className="h-4 w-4 accent-[#171614]"
              />
            </label>

            <div>
              <p className="text-xs font-bold text-[#171614]">
                Prerequisites{' '}
                <span className="font-normal text-[#78716C]">(must finish before this task)</span>
              </p>
              {availablePrereqs.length === 0 ? (
                <p className="mt-1.5 rounded-xl border border-dashed border-[#D4CEC1] px-3 py-2.5 text-xs text-[#78716C]">
                  No other tasks available to link yet.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {availablePrereqs.map((t) => {
                    const active = prerequisiteIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => togglePrereq(t.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-[#171614] bg-[#171614] text-[#F6F4EE]'
                            : 'border-[#D4CEC1] bg-white text-[#171614] hover:border-[#171614]'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" aria-hidden="true" />}
                        <span className="max-w-[180px] truncate">{t.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="mt-6 flex flex-col gap-2 border-t border-[#ECE7DC] pt-4">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#171614] px-4 py-3 text-sm font-bold text-[#F6F4EE] transition hover:bg-[#2C2A27]"
            >
              {editingTask ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {editingTask ? 'Save Changes' : 'Add Task'}
            </button>

            {editingTask && (
              <div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(editingTask.id);
                        onClose();
                      }}
                      className="flex-1 rounded-xl bg-[#C83226] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A9271D]"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-[#D4CEC1] bg-white px-4 py-2.5 text-xs font-semibold text-[#57534E]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#F2C3BF] bg-[#FDECEC] px-4 py-2.5 text-xs font-bold text-[#9F2218] hover:bg-[#FBD9D6]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete Task
                  </button>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
