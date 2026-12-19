import type { PersistedState, Settings, Task } from '../types';
import { getTodayISO, isValidDateString } from './dates';

const STORAGE_KEY = 'graphpulse-ai-state-v1';

export interface ValidationResult {
  ok: boolean;
  data?: PersistedState;
  error?: string;
}

export function validatePersistedState(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'JSON root must be an object with "tasks" and "settings".' };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.tasks)) {
    return { ok: false, error: 'Missing or invalid "tasks" array.' };
  }

  if (!obj.settings || typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
    return { ok: false, error: 'Missing or invalid "settings" object.' };
  }

  const seenIds = new Set<string>();
  const validatedTasks: Task[] = [];

  for (let i = 0; i < obj.tasks.length; i++) {
    const item = obj.tasks[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `Task at index ${i} must be an object.` };
    }
    const t = item as Record<string, unknown>;

    if (typeof t.id !== 'string' || t.id.trim().length === 0) {
      return { ok: false, error: `Task at index ${i} is missing a valid string "id".` };
    }
    const id = t.id.trim();
    if (seenIds.has(id)) {
      return { ok: false, error: `Duplicate task id "${id}".` };
    }
    seenIds.add(id);

    if (typeof t.title !== 'string' || t.title.trim().length === 0) {
      return { ok: false, error: `Task "${id}" is missing a valid "title".` };
    }

    const subject = typeof t.subject === 'string' && t.subject.trim() ? t.subject.trim() : 'General';

    if (
      typeof t.estimatedHours !== 'number' ||
      !Number.isFinite(t.estimatedHours) ||
      t.estimatedHours < 0
    ) {
      return {
        ok: false,
        error: `Task "${t.title}" must have a non-negative number for "estimatedHours".`,
      };
    }

    const completedHours =
      typeof t.completedHours === 'number' && Number.isFinite(t.completedHours)
        ? Math.max(0, Math.min(t.estimatedHours, t.completedHours))
        : 0;

    if (typeof t.deadline !== 'string' || !isValidDateString(t.deadline)) {
      return {
        ok: false,
        error: `Task "${t.title}" has an invalid "deadline" (expected YYYY-MM-DD).`,
      };
    }

    let prerequisiteIds: string[] = [];
    if (Array.isArray(t.prerequisiteIds)) {
      if (!t.prerequisiteIds.every((p) => typeof p === 'string')) {
        return {
          ok: false,
          error: `Task "${t.title}" has non-string entries in "prerequisiteIds".`,
        };
      }
      prerequisiteIds = Array.from(
        new Set(t.prerequisiteIds.map((p) => p.trim()).filter((p) => p.length > 0 && p !== id))
      );
    }

    validatedTasks.push({
      id,
      title: t.title.trim(),
      subject,
      estimatedHours: Math.round(t.estimatedHours * 100) / 100,
      completedHours: Math.round(completedHours * 100) / 100,
      deadline: t.deadline,
      prerequisiteIds,
      optional: Boolean(t.optional),
    });
  }

  // Strip prerequisite IDs that don't exist in the imported task list
  const validIdSet = new Set(validatedTasks.map((t) => t.id));
  const cleanedTasks = validatedTasks.map((t) => ({
    ...t,
    prerequisiteIds: t.prerequisiteIds.filter((pid) => validIdSet.has(pid)),
  }));

  const s = obj.settings as Record<string, unknown>;
  const startDate =
    typeof s.startDate === 'string' && isValidDateString(s.startDate)
      ? s.startDate
      : getTodayISO();

  if (
    typeof s.dailyStudyHours !== 'number' ||
    !Number.isFinite(s.dailyStudyHours) ||
    s.dailyStudyHours < 0 ||
    s.dailyStudyHours > 24
  ) {
    return {
      ok: false,
      error: 'Settings "dailyStudyHours" must be a number between 0 and 24.',
    };
  }

  let missedDates: string[] = [];
  if (Array.isArray(s.missedDates)) {
    const validMissed = s.missedDates.filter(
      (d): d is string => typeof d === 'string' && isValidDateString(d)
    );
    missedDates = Array.from(new Set(validMissed)).sort();
  }

  const settings: Settings = {
    startDate,
    dailyStudyHours: Math.round(s.dailyStudyHours * 100) / 100,
    missedDates,
  };

  return {
    ok: true,
    data: {
      version: 1,
      tasks: cleanedTasks,
      settings,
    },
  };
}

export function loadFromStorage(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const validated = validatePersistedState(parsed);
    return validated.ok && validated.data ? validated.data : null;
  } catch {
    return null;
  }
}

export function saveToStorage(tasks: Task[], settings: Settings): void {
  try {
    const payload: PersistedState = {
      version: 1,
      tasks,
      settings,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function exportStateAsJSON(tasks: Task[], settings: Settings): string {
  const payload: PersistedState = {
    version: 1,
    tasks,
    settings,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateJSON(text: string): ValidationResult {
  try {
    const parsed: unknown = JSON.parse(text);
    return validatePersistedState(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    return { ok: false, error: `Could not parse JSON: ${message}` };
  }
}
