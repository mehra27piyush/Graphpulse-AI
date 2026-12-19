import type {
  DayPlan,
  MissTodayResult,
  MovedTask,
  RescueAction,
  RescuePlanResult,
  ScheduleResult,
  ScheduledTask,
  ScheduleStatus,
  Settings,
  Task,
} from '../types';
import { addDaysISO, diffDaysISO, formatShortDate } from '../utils/dates';

const EPS = 1e-6;
const MAX_SIMULATION_DAYS = 3650;

export interface ScheduleOptions {
  /** Optional task ID to prioritize ahead of normal EEDF order when ready. */
  priorityTaskId?: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildEmptyResult(tasks: Task[], status: ScheduleStatus = 'On Track'): ScheduleResult {
  const totalEstimated = round2(tasks.reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0));
  const totalCompleted = round2(
    tasks.reduce((sum, t) => sum + Math.max(0, Math.min(t.estimatedHours, t.completedHours)), 0)
  );
  return {
    ok: true,
    warnings: [],
    status,
    tasks: [],
    taskMap: {},
    orderedTaskIds: [],
    dayPlans: [],
    overallFinishDate: null,
    overallFinishDayIndex: null,
    totalRemainingHours: 0,
    totalEstimatedHours: totalEstimated,
    totalCompletedHours: totalCompleted,
    smallestBufferDays: null,
    lateTaskIds: [],
    atRiskTaskIds: [],
    criticalPathIds: [],
    criticalPathHours: 0,
    criticalEdgeKeys: [],
    isEmpty: tasks.length === 0,
    allCompleted: tasks.length > 0,
  };
}

/**
 * Detects a cycle in the task prerequisite graph and returns the cycle node IDs in path order
 * (closing back to the starting node), or null if acyclic.
 */
export function findDependencyCycle(tasks: Task[]): string[] | null {
  const taskSet = new Set(tasks.map((t) => t.id));
  const prereqMap = new Map<string, string[]>();
  for (const t of tasks) {
    // Self-loop check
    if (t.prerequisiteIds.includes(t.id)) {
      return [t.id, t.id];
    }
    prereqMap.set(
      t.id,
      t.prerequisiteIds.filter((pid) => taskSet.has(pid))
    );
  }

  // Build adjacency: prereq -> dependent for intuitive path reading (A -> B -> A)
  const dependents = new Map<string, string[]>();
  for (const t of tasks) {
    dependents.set(t.id, []);
  }
  for (const t of tasks) {
    for (const pid of prereqMap.get(t.id) ?? []) {
      dependents.get(pid)?.push(t.id);
    }
  }

  // 0 = unvisited, 1 = visiting, 2 = visited
  const state = new Map<string, number>();
  const stack: string[] = [];

  const dfs = (nodeId: string): string[] | null => {
    state.set(nodeId, 1);
    stack.push(nodeId);

    const nextNodes = (dependents.get(nodeId) ?? []).slice().sort();
    for (const next of nextNodes) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        const idx = stack.indexOf(next);
        return [...stack.slice(idx), next];
      }
      if (nextState === 0) {
        const found = dfs(next);
        if (found) return found;
      }
    }

    stack.pop();
    state.set(nodeId, 2);
    return null;
  };

  const sortedIds = tasks.map((t) => t.id).sort();
  for (const id of sortedIds) {
    if ((state.get(id) ?? 0) === 0) {
      const found = dfs(id);
      if (found) return found;
    }
  }

  return null;
}

/**
 * Checks whether setting `candidatePrereqs` for `taskId` would introduce a cycle.
 */
export function wouldCreateCycle(
  tasks: Task[],
  taskId: string,
  candidatePrereqs: string[]
): { createsCycle: boolean; message?: string } {
  const existing = tasks.find((t) => t.id === taskId);
  const simulated: Task[] = existing
    ? tasks.map((t) => (t.id === taskId ? { ...t, prerequisiteIds: candidatePrereqs } : t))
    : [
        ...tasks,
        {
          id: taskId,
          title: 'This task',
          subject: '',
          estimatedHours: 1,
          completedHours: 0,
          deadline: '2099-01-01',
          prerequisiteIds: candidatePrereqs,
          optional: false,
        },
      ];

  const cycle = findDependencyCycle(simulated);
  if (!cycle) return { createsCycle: false };
  const titleMap = new Map(simulated.map((t) => [t.id, t.title]));
  const readable = cycle.map((id) => titleMap.get(id) ?? id).join(' → ');
  return {
    createsCycle: true,
    message: `Dependency cycle detected: ${readable}. Remove one link to save.`,
  };
}

/**
 * Returns topological order (prerequisites before dependents), or null if a cycle exists.
 */
export function topologicalSort(tasks: Task[]): {
  ok: boolean;
  orderedIds: string[];
  cycleIds?: string[];
} {
  const cycle = findDependencyCycle(tasks);
  if (cycle) {
    return { ok: false, orderedIds: [], cycleIds: cycle };
  }

  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const t of tasks) {
    inDegree.set(t.id, 0);
    dependents.set(t.id, []);
  }

  for (const t of tasks) {
    const validPrereqs = Array.from(new Set(t.prerequisiteIds.filter((pid) => taskMap.has(pid))));
    inDegree.set(t.id, validPrereqs.length);
    for (const pid of validPrereqs) {
      dependents.get(pid)?.push(t.id);
    }
  }

  const queue: string[] = [];
  for (const t of tasks) {
    if ((inDegree.get(t.id) ?? 0) === 0) {
      queue.push(t.id);
    }
  }

  const compareTie = (a: string, b: string) => {
    const ta = taskMap.get(a)!;
    const tb = taskMap.get(b)!;
    if (ta.deadline !== tb.deadline) return ta.deadline.localeCompare(tb.deadline);
    if (ta.title !== tb.title) return ta.title.localeCompare(tb.title);
    return a.localeCompare(b);
  };

  const orderedIds: string[] = [];
  while (queue.length > 0) {
    queue.sort(compareTie);
    const current = queue.shift()!;
    orderedIds.push(current);

    for (const dep of dependents.get(current) ?? []) {
      const nextDeg = (inDegree.get(dep) ?? 1) - 1;
      inDegree.set(dep, nextDeg);
      if (nextDeg === 0) {
        queue.push(dep);
      }
    }
  }

  return { ok: true, orderedIds };
}

function buildBottleneckReason(params: {
  task: Task;
  remainingHours: number;
  isCompleted: boolean;
  isLate: boolean;
  bufferDays: number | null;
  isOnCriticalPath: boolean;
  downstreamCount: number;
  firstDependentTitle: string | null;
  firstPrereqTitle: string | null;
  dailyStudyHours: number;
  effectiveDeadline: string;
}): string {
  const {
    task,
    remainingHours,
    isCompleted,
    isLate,
    bufferDays,
    isOnCriticalPath,
    downstreamCount,
    firstDependentTitle,
    firstPrereqTitle,
    dailyStudyHours,
    effectiveDeadline,
  } = params;

  if (isCompleted) {
    if (downstreamCount > 0) {
      return `Done — unlocks ${downstreamCount} downstream task${downstreamCount === 1 ? '' : 's'} with no delay.`;
    }
    return 'Already finished; no remaining study hours required.';
  }

  if (isLate && bufferDays !== null) {
    const lateBy = Math.abs(bufferDays);
    if (downstreamCount > 0 && firstDependentTitle) {
      return `Late by ${lateBy} day${lateBy === 1 ? '' : 's'} and holding up ${downstreamCount} task${downstreamCount === 1 ? '' : 's'} (starting with ${firstDependentTitle}).`;
    }
    return `Finishes ${lateBy} day${lateBy === 1 ? '' : 's'} after its ${formatShortDate(task.deadline)} deadline at ${round2(dailyStudyHours)} hrs/day.`;
  }

  if (isOnCriticalPath && downstreamCount > 0) {
    return `On the longest chain — any slip pushes ${downstreamCount} dependent task${downstreamCount === 1 ? '' : 's'} later.`;
  }

  if (bufferDays !== null && bufferDays === 0) {
    if (downstreamCount > 0 && firstDependentTitle) {
      return `Zero buffer left; missing one day pushes this and ${firstDependentTitle} past deadline.`;
    }
    return `Zero buffer left; finishes right on its ${formatShortDate(task.deadline)} deadline.`;
  }

  if (bufferDays !== null && bufferDays === 1) {
    return `Only 1 day of buffer left before its ${formatShortDate(task.deadline)} deadline.`;
  }

  if (effectiveDeadline < task.deadline && firstDependentTitle) {
    return `Must finish early by ${formatShortDate(effectiveDeadline)} so ${firstDependentTitle} stays on time.`;
  }

  if (task.optional) {
    return `Optional task using ${round2(remainingHours)} hr${remainingHours === 1 ? '' : 's'} of capacity; safe candidate to drop if squeezed.`;
  }

  if (firstPrereqTitle) {
    return `Waits for ${firstPrereqTitle} to finish, then lands with ${bufferDays ?? 0} day${bufferDays === 1 ? '' : 's'} of buffer.`;
  }

  return `On track with ${bufferDays ?? 0} day${bufferDays === 1 ? '' : 's'} of buffer before ${formatShortDate(task.deadline)}.`;
}

/**
 * Core deterministic scheduler. Pure function — never mutates inputs.
 */
export function scheduleTasks(
  tasks: Task[],
  settings: Settings,
  options: ScheduleOptions = {}
): ScheduleResult {
  const warnings: string[] = [];

  if (tasks.length === 0) {
    return buildEmptyResult([], 'On Track');
  }

  if (!Number.isFinite(settings.dailyStudyHours) || settings.dailyStudyHours <= 0) {
    return {
      ...buildEmptyResult(tasks, 'Domino Alert'),
      ok: false,
      errorType: 'invalid-hours',
      errorMessage: 'Daily study hours must be greater than 0 to schedule tasks.',
      isEmpty: false,
      allCompleted: false,
    };
  }

  const taskMap = new Map<string, Task>(tasks.map((t) => [t.id, t]));
  const totalEstimatedHours = round2(
    tasks.reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0)
  );
  const totalCompletedHours = round2(
    tasks.reduce((sum, t) => sum + Math.max(0, Math.min(t.estimatedHours, t.completedHours)), 0)
  );

  // Clean dangling prerequisites and collect warnings
  const validPrereqs = new Map<string, string[]>();
  const directDependents = new Map<string, string[]>();
  for (const t of tasks) {
    directDependents.set(t.id, []);
  }

  for (const t of tasks) {
    const clean: string[] = [];
    for (const pid of t.prerequisiteIds) {
      if (pid === t.id) {
        clean.push(pid); // preserve self-loop for cycle detection
      } else if (taskMap.has(pid)) {
        if (!clean.includes(pid)) clean.push(pid);
      } else {
        warnings.push(`Ignored missing prerequisite "${pid}" on "${t.title}".`);
      }
    }
    validPrereqs.set(t.id, clean);
    for (const pid of clean) {
      if (pid !== t.id) directDependents.get(pid)?.push(t.id);
    }
  }

  // Topological sort + cycle check
  const topo = topologicalSort(tasks);
  if (!topo.ok) {
    const cycleIds = topo.cycleIds ?? [];
    const readable = cycleIds.map((id) => taskMap.get(id)?.title ?? id).join(' → ');
    return {
      ...buildEmptyResult(tasks, 'Domino Alert'),
      ok: false,
      errorType: 'cycle',
      errorMessage: `Dependency cycle detected: ${readable}. Remove one prerequisite link to resume scheduling.`,
      cycleTaskIds: Array.from(new Set(cycleIds)),
      warnings,
      isEmpty: false,
      allCompleted: false,
    };
  }

  const orderedIds = topo.orderedIds;

  // Remaining hours per task
  const initialRemaining = new Map<string, number>();
  let totalRemainingHours = 0;
  for (const t of tasks) {
    const est = Math.max(0, t.estimatedHours);
    const done = Math.max(0, Math.min(est, t.completedHours));
    const rem = round2(Math.max(0, est - done));
    initialRemaining.set(t.id, rem);
    totalRemainingHours += rem;
  }
  totalRemainingHours = round2(totalRemainingHours);

  // Effective deadline in reverse topological order
  const effectiveDeadline = new Map<string, string>();
  for (let i = orderedIds.length - 1; i >= 0; i--) {
    const id = orderedIds[i];
    const task = taskMap.get(id)!;
    let eff = task.deadline;
    for (const depId of directDependents.get(id) ?? []) {
      const depEff = effectiveDeadline.get(depId);
      if (depEff && depEff < eff) {
        eff = depEff;
      }
    }
    effectiveDeadline.set(id, eff);
  }

  // Graph depth (for vertical layer auto-layout)
  const depthMap = new Map<string, number>();
  for (const id of orderedIds) {
    const prereqs = validPrereqs.get(id) ?? [];
    let d = 0;
    for (const pid of prereqs) {
      const pd = depthMap.get(pid) ?? 0;
      if (pd + 1 > d) d = pd + 1;
    }
    depthMap.set(id, d);
  }

  // Transitive downstream dependents count
  const downstreamSetMap = new Map<string, Set<string>>();
  for (let i = orderedIds.length - 1; i >= 0; i--) {
    const id = orderedIds[i];
    const set = new Set<string>();
    for (const depId of directDependents.get(id) ?? []) {
      set.add(depId);
      const childSet = downstreamSetMap.get(depId);
      if (childSet) {
        for (const grand of childSet) set.add(grand);
      }
    }
    downstreamSetMap.set(id, set);
  }

  // Critical path (longest dependent chain of remaining hours)
  const dpHours = new Map<string, number>();
  const dpPrev = new Map<string, string | null>();
  for (const id of orderedIds) {
    const rem = initialRemaining.get(id) ?? 0;
    const prereqs = validPrereqs.get(id) ?? [];
    let bestPrev: string | null = null;
    let bestPrevHours = 0;

    for (const pid of prereqs) {
      const ph = dpHours.get(pid) ?? 0;
      if (ph > bestPrevHours + EPS) {
        bestPrevHours = ph;
        bestPrev = pid;
      } else if (ph > EPS && Math.abs(ph - bestPrevHours) <= EPS && bestPrev !== null) {
        const effA = effectiveDeadline.get(pid)!;
        const effB = effectiveDeadline.get(bestPrev)!;
        if (effA < effB || (effA === effB && pid < bestPrev)) {
          bestPrev = pid;
        }
      }
    }

    dpHours.set(id, round2(rem + bestPrevHours));
    dpPrev.set(id, bestPrevHours > EPS ? bestPrev : null);
  }

  let criticalEndId: string | null = null;
  let criticalPathHours = 0;
  for (const id of orderedIds) {
    const val = dpHours.get(id) ?? 0;
    if (val > criticalPathHours + EPS) {
      criticalPathHours = val;
      criticalEndId = id;
    } else if (val > EPS && Math.abs(val - criticalPathHours) <= EPS && criticalEndId !== null) {
      const effA = effectiveDeadline.get(id)!;
      const effB = effectiveDeadline.get(criticalEndId)!;
      if (effA < effB || (effA === effB && id < criticalEndId)) {
        criticalEndId = id;
      }
    }
  }

  const criticalPathIds: string[] = [];
  const criticalEdgeKeys: string[] = [];
  if (criticalEndId && criticalPathHours > EPS) {
    let cursor: string | null = criticalEndId;
    while (cursor !== null) {
      criticalPathIds.push(cursor);
      const prev: string | null = dpPrev.get(cursor) ?? null;
      if (prev !== null) {
        criticalEdgeKeys.push(`${prev}->${cursor}`);
      }
      cursor = prev;
    }
    criticalPathIds.reverse();
    criticalEdgeKeys.reverse();
  }
  const criticalSet = new Set(criticalPathIds);

  // Also compute longest outgoing chain remaining hours (for deterministic tie-breaking)
  const outgoingChainHours = new Map<string, number>();
  for (let i = orderedIds.length - 1; i >= 0; i--) {
    const id = orderedIds[i];
    const rem = initialRemaining.get(id) ?? 0;
    let bestChild = 0;
    for (const depId of directDependents.get(id) ?? []) {
      const ch = outgoingChainHours.get(depId) ?? 0;
      if (ch > bestChild) bestChild = ch;
    }
    outgoingChainHours.set(id, round2(rem + bestChild));
  }

  // Day-by-day scheduling
  const remaining = new Map<string, number>();
  const isDone = new Map<string, boolean>();
  const startDateMap = new Map<string, string | null>();
  const finishDateMap = new Map<string, string | null>();
  const finishDayIndexMap = new Map<string, number | null>();

  for (const t of tasks) {
    const rem = initialRemaining.get(t.id) ?? 0;
    remaining.set(t.id, rem);
    isDone.set(t.id, rem <= EPS);
    startDateMap.set(t.id, null);
    finishDateMap.set(t.id, null);
    finishDayIndexMap.set(t.id, null);
  }

  const missedSet = new Set(settings.missedDates);
  const dayPlans: DayPlan[] = [];
  const unfinishedCount = () => {
    let count = 0;
    for (const t of tasks) {
      if (!isDone.get(t.id)) count++;
    }
    return count;
  };

  let dayIndex = 0;
  while (unfinishedCount() > 0 && dayIndex < MAX_SIMULATION_DAYS) {
    const date = addDaysISO(settings.startDate, dayIndex);
    const isMissed = missedSet.has(date);

    if (isMissed) {
      dayPlans.push({
        date,
        dayIndex,
        isMissed: true,
        capacityHours: 0,
        allocatedHours: 0,
        allocations: [],
      });
      dayIndex++;
      continue;
    }

    let available = settings.dailyStudyHours;
    const allocations: { taskId: string; hours: number }[] = [];

    while (available > EPS) {
      const ready = orderedIds.filter((id) => {
        if (isDone.get(id)) return false;
        const prereqs = validPrereqs.get(id) ?? [];
        return prereqs.every((pid) => isDone.get(pid));
      });

      if (ready.length === 0) break;

      ready.sort((a, b) => {
        // Optional Do-First priority override
        if (options.priorityTaskId) {
          if (a === options.priorityTaskId && b !== options.priorityTaskId) return -1;
          if (b === options.priorityTaskId && a !== options.priorityTaskId) return 1;
        }
        const effA = effectiveDeadline.get(a)!;
        const effB = effectiveDeadline.get(b)!;
        if (effA !== effB) return effA.localeCompare(effB);

        const ta = taskMap.get(a)!;
        const tb = taskMap.get(b)!;
        if (ta.deadline !== tb.deadline) return ta.deadline.localeCompare(tb.deadline);

        const chainA = outgoingChainHours.get(a) ?? 0;
        const chainB = outgoingChainHours.get(b) ?? 0;
        if (Math.abs(chainA - chainB) > EPS) return chainB - chainA;

        if (ta.title !== tb.title) return ta.title.localeCompare(tb.title);
        return a.localeCompare(b);
      });

      const chosenId = ready[0];
      const rem = remaining.get(chosenId) ?? 0;
      const chunk = Math.min(available, rem);

      if (startDateMap.get(chosenId) === null) {
        startDateMap.set(chosenId, date);
      }

      const nextRem = Math.max(0, rem - chunk);
      remaining.set(chosenId, nextRem);
      available = Math.max(0, available - chunk);

      allocations.push({ taskId: chosenId, hours: round2(chunk) });

      if (nextRem <= EPS) {
        remaining.set(chosenId, 0);
        isDone.set(chosenId, true);
        finishDateMap.set(chosenId, date);
        finishDayIndexMap.set(chosenId, dayIndex);
      }
    }

    const allocatedHours = round2(settings.dailyStudyHours - available);
    dayPlans.push({
      date,
      dayIndex,
      isMissed: false,
      capacityHours: round2(settings.dailyStudyHours),
      allocatedHours,
      allocations,
    });

    dayIndex++;
  }

  // Build ScheduledTask entries
  const scheduledTasks: ScheduledTask[] = [];
  const scheduledTaskMap: Record<string, ScheduledTask> = {};
  const lateTaskIds: string[] = [];
  const atRiskTaskIds: string[] = [];
  let smallestBufferDays: number | null = null;
  let overallFinishDate: string | null = null;
  let overallFinishDayIndex: number | null = null;

  for (const id of orderedIds) {
    const task = taskMap.get(id)!;
    const rem = initialRemaining.get(id) ?? 0;
    const isCompleted = rem <= EPS;
    const effDeadline = effectiveDeadline.get(id)!;
    const startDate = startDateMap.get(id) ?? null;
    const finishDate = finishDateMap.get(id) ?? null;
    const finishDayIndex = finishDayIndexMap.get(id) ?? null;

    let bufferDays: number | null = null;
    let isLate = false;
    let isAtRisk = false;

    if (!isCompleted && finishDate !== null) {
      bufferDays = diffDaysISO(task.deadline, finishDate);
      isLate = bufferDays < 0;
      isAtRisk = !isLate && bufferDays <= 1;

      if (smallestBufferDays === null || bufferDays < smallestBufferDays) {
        smallestBufferDays = bufferDays;
      }
      if (isLate) lateTaskIds.push(id);
      if (isAtRisk) atRiskTaskIds.push(id);

      if (overallFinishDate === null || finishDate > overallFinishDate) {
        overallFinishDate = finishDate;
        overallFinishDayIndex = finishDayIndex;
      }
    }

    const deps = directDependents.get(id) ?? [];
    const downstreamCount = downstreamSetMap.get(id)?.size ?? 0;
    const sortedDeps = deps.slice().sort((a, b) => {
      const da = effectiveDeadline.get(a)!;
      const db = effectiveDeadline.get(b)!;
      return da.localeCompare(db);
    });
    const firstDependentTitle = sortedDeps.length > 0 ? taskMap.get(sortedDeps[0])?.title ?? null : null;
    const prereqs = validPrereqs.get(id) ?? [];
    const firstPrereqTitle =
      prereqs.length > 0 ? taskMap.get(prereqs[0])?.title ?? null : null;

    const scheduled: ScheduledTask = {
      task,
      remainingHours: rem,
      isCompleted,
      effectiveDeadline: effDeadline,
      startDate,
      finishDate,
      finishDayIndex,
      bufferDays,
      isLate,
      isAtRisk,
      isOnCriticalPath: criticalSet.has(id) && !isCompleted,
      criticalChainHours: outgoingChainHours.get(id) ?? 0,
      downstreamCount,
      directDependentIds: sortedDeps,
      bottleneckReason: buildBottleneckReason({
        task,
        remainingHours: rem,
        isCompleted,
        isLate,
        bufferDays,
        isOnCriticalPath: criticalSet.has(id) && !isCompleted,
        downstreamCount,
        firstDependentTitle,
        firstPrereqTitle,
        dailyStudyHours: settings.dailyStudyHours,
        effectiveDeadline: effDeadline,
      }),
      depth: depthMap.get(id) ?? 0,
    };

    scheduledTasks.push(scheduled);
    scheduledTaskMap[id] = scheduled;
  }

  let status: ScheduleStatus = 'On Track';
  if (lateTaskIds.length > 0) {
    status = 'Domino Alert';
  } else if (smallestBufferDays !== null && smallestBufferDays <= 1) {
    status = 'At Risk';
  }

  const allCompleted = tasks.length > 0 && totalRemainingHours <= EPS;

  return {
    ok: true,
    warnings,
    status,
    tasks: scheduledTasks,
    taskMap: scheduledTaskMap,
    orderedTaskIds: orderedIds,
    dayPlans,
    overallFinishDate,
    overallFinishDayIndex,
    totalRemainingHours,
    totalEstimatedHours,
    totalCompletedHours,
    smallestBufferDays,
    lateTaskIds,
    atRiskTaskIds,
    criticalPathIds,
    criticalPathHours,
    criticalEdgeKeys,
    isEmpty: false,
    allCompleted,
  };
}

/**
 * Simulates missing `todayDate` once, returning moved tasks and summary copy.
 */
export function simulateMissToday(
  tasks: Task[],
  settings: Settings,
  todayDate: string
): MissTodayResult {
  const before = scheduleTasks(tasks, settings);
  const alreadyMissed = settings.missedDates.includes(todayDate);

  if (alreadyMissed) {
    return {
      alreadyMissed: true,
      todayDate,
      nextSettings: settings,
      before,
      after: before,
      movedTasks: [],
      slipDays: 0,
      newlyLateCount: 0,
      hasBuffer: before.status !== 'Domino Alert',
      summaryText: 'Today is already marked as missed.',
    };
  }

  const nextSettings: Settings = {
    ...settings,
    missedDates: [...settings.missedDates, todayDate].sort(),
  };

  const after = scheduleTasks(tasks, nextSettings);
  const movedTasks: MovedTask[] = [];

  if (before.ok && after.ok) {
    for (const id of after.orderedTaskIds) {
      const b = before.taskMap[id];
      const a = after.taskMap[id];
      if (!b || !a || b.isCompleted || a.isCompleted) continue;
      if (b.finishDate && a.finishDate && a.finishDate !== b.finishDate) {
        const slip = diffDaysISO(a.finishDate, b.finishDate);
        if (slip > 0) {
          movedTasks.push({
            taskId: id,
            title: a.task.title,
            subject: a.task.subject,
            beforeFinishDate: b.finishDate,
            afterFinishDate: a.finishDate,
            slipDays: slip,
            becameLate: !b.isLate && a.isLate,
            wasAlreadyLate: b.isLate,
            newBufferDays: a.bufferDays ?? 0,
          });
        }
      }
    }
  }

  const slipDays =
    before.overallFinishDate && after.overallFinishDate
      ? Math.max(0, diffDaysISO(after.overallFinishDate, before.overallFinishDate))
      : 0;

  const newlyLateCount = movedTasks.filter((m) => m.becameLate).length;
  const hasBuffer = after.status !== 'Domino Alert';

  let summaryText: string;
  if (movedTasks.length === 0) {
    summaryText = 'You still have buffer — no task finish dates shifted.';
  } else if (hasBuffer) {
    summaryText =
      slipDays > 0
        ? `You still have buffer (finish date moves ${slipDays} day${slipDays === 1 ? '' : 's'}, zero deadlines broken).`
        : 'You still have buffer — all deadlines hold.';
  } else {
    summaryText = `Finish date slips by ${slipDays || 1} day${(slipDays || 1) === 1 ? '' : 's'}`;
  }

  return {
    alreadyMissed: false,
    todayDate,
    nextSettings,
    before,
    after,
    movedTasks,
    slipDays,
    newlyLateCount,
    hasBuffer,
    summaryText,
  };
}

function totalLateness(result: ScheduleResult): number {
  let sum = 0;
  for (const st of result.tasks) {
    if (st.isLate && st.bufferDays !== null) {
      sum += Math.abs(st.bufferDays);
    }
  }
  return sum;
}

/**
 * Generates up to 3 concrete rescue actions:
 * 1. Do First (prioritize a ready high-impact task)
 * 2. Add Daily Hours
 * 3. Drop an Optional Task
 * Explicitly reports if deadlines cannot be saved.
 */
export function generateRescuePlan(
  tasks: Task[],
  settings: Settings,
  currentResult?: ScheduleResult
): RescuePlanResult {
  const base = currentResult ?? scheduleTasks(tasks, settings);

  if (!base.ok || base.isEmpty || base.allCompleted) {
    return {
      needed: false,
      actions: [],
      canSaveAllDeadlines: true,
      verdictMessage: base.ok
        ? 'No rescue needed right now.'
        : base.errorMessage ?? 'Fix schedule errors first.',
    };
  }

  if (base.status === 'On Track') {
    return {
      needed: false,
      actions: [],
      canSaveAllDeadlines: true,
      verdictMessage: 'Every deadline has comfortable buffer right now.',
    };
  }

  const actions: RescueAction[] = [];
  const baseLate = base.lateTaskIds.length;
  const baseLateness = totalLateness(base);
  const baseFinish = base.overallFinishDate;

  // 1. DO FIRST action: test prioritizing each ready uncompleted task
  const completedIds = new Set(base.tasks.filter((t) => t.isCompleted).map((t) => t.task.id));
  const taskIdSet = new Set(tasks.map((t) => t.id));
  const readyTasks = base.tasks.filter(
    (st) =>
      !st.isCompleted &&
      st.task.prerequisiteIds
        .filter((pid) => taskIdSet.has(pid))
        .every((pid) => completedIds.has(pid))
  );

  let bestDoFirst: {
    task: ScheduledTask;
    result: ScheduleResult;
    improved: boolean;
    score: number;
  } | null = null;

  for (const candidate of readyTasks) {
    const sim = scheduleTasks(tasks, settings, { priorityTaskId: candidate.task.id });
    if (!sim.ok) continue;
    const lateDiff = baseLate - sim.lateTaskIds.length;
    const latenessDiff = baseLateness - totalLateness(sim);
    const finishDiff =
      baseFinish && sim.overallFinishDate ? diffDaysISO(baseFinish, sim.overallFinishDate) : 0;
    const improved = lateDiff > 0 || latenessDiff > 0 || finishDiff > 0;
    const score = lateDiff * 100 + latenessDiff * 10 + finishDiff + candidate.downstreamCount * 0.5;
    if (!bestDoFirst || score > bestDoFirst.score) {
      bestDoFirst = { task: candidate, result: sim, improved, score };
    }
  }

  if (bestDoFirst) {
    const target = bestDoFirst.task;
    const sim = bestDoFirst.result;
    const savesAll = sim.lateTaskIds.length === 0;
    if (bestDoFirst.improved) {
      actions.push({
        id: `do-first-${target.task.id}`,
        type: 'do-first',
        title: `Do "${target.task.title}" first`,
        description: `Prioritizing this ready task unblocks ${target.downstreamCount} downstream task${target.downstreamCount === 1 ? '' : 's'} sooner.`,
        impactLabel: savesAll
          ? 'Saves all deadlines'
          : `Cuts late tasks ${baseLate} → ${sim.lateTaskIds.length}`,
        beforeFinishDate: baseFinish,
        afterFinishDate: sim.overallFinishDate,
        beforeLateCount: baseLate,
        afterLateCount: sim.lateTaskIds.length,
        savesAllDeadlines: savesAll,
        payload: { taskId: target.task.id },
      });
    } else {
      // Pick the highest-leverage ready task (most downstream or earliest effective deadline)
      const topReady = readyTasks
        .slice()
        .sort((a, b) => {
          if (a.effectiveDeadline !== b.effectiveDeadline) {
            return a.effectiveDeadline.localeCompare(b.effectiveDeadline);
          }
          return b.downstreamCount - a.downstreamCount;
        })[0];

      if (topReady) {
        actions.push({
          id: `do-first-${topReady.task.id}`,
          type: 'do-first',
          title: `Focus on "${topReady.task.title}" first`,
          description:
            topReady.downstreamCount > 0
              ? `Order is already optimal; knocking out this ${topReady.remainingHours}h blocker first protects ${topReady.downstreamCount} dependent task${topReady.downstreamCount === 1 ? '' : 's'}.`
              : `Order is already optimal; start this ${topReady.remainingHours}h task immediately so nothing slips further.`,
          impactLabel: 'Best immediate move',
          beforeFinishDate: baseFinish,
          afterFinishDate: baseFinish,
          beforeLateCount: baseLate,
          afterLateCount: baseLate,
          savesAllDeadlines: baseLate === 0,
          payload: { taskId: topReady.task.id },
        });
      }
    }
  }

  // 2. ADD DAILY HOURS action
  const deltas = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
  let bestHoursAction: RescueAction | null = null;
  let fallbackHoursAction: { action: RescueAction; score: number } | null = null;

  for (const delta of deltas) {
    const newHours = round2(Math.min(14, settings.dailyStudyHours + delta));
    if (newHours <= settings.dailyStudyHours) continue;
    const sim = scheduleTasks(tasks, { ...settings, dailyStudyHours: newHours });
    if (!sim.ok) continue;

    const lateDiff = baseLate - sim.lateTaskIds.length;
    const latenessDiff = baseLateness - totalLateness(sim);
    const finishDiff =
      baseFinish && sim.overallFinishDate ? diffDaysISO(baseFinish, sim.overallFinishDate) : 0;

    if (sim.status === 'On Track' || (baseLate > 0 && sim.lateTaskIds.length === 0)) {
      const actualDelta = round2(newHours - settings.dailyStudyHours);
      bestHoursAction = {
        id: `add-hours-${newHours}`,
        type: 'add-hours',
        title: `Add +${actualDelta}h/day (${newHours}h total)`,
        description: `Raising daily study capacity from ${round2(settings.dailyStudyHours)}h to ${newHours}h absorbs the slip.`,
        impactLabel:
          sim.status === 'On Track' ? 'Back On Track' : 'Saves all deadlines (tight buffer)',
        beforeFinishDate: baseFinish,
        afterFinishDate: sim.overallFinishDate,
        beforeLateCount: baseLate,
        afterLateCount: sim.lateTaskIds.length,
        savesAllDeadlines: true,
        payload: { newDailyStudyHours: newHours, hoursDelta: actualDelta },
      };
      break;
    }

    const score = lateDiff * 100 + latenessDiff * 10 + finishDiff;
    if (score > 0 && (!fallbackHoursAction || score > fallbackHoursAction.score)) {
      const actualDelta = round2(newHours - settings.dailyStudyHours);
      fallbackHoursAction = {
        score,
        action: {
          id: `add-hours-${newHours}`,
          type: 'add-hours',
          title: `Add +${actualDelta}h/day (${newHours}h total)`,
          description: `Reduces delay, though extra hours alone cannot clear every deadline.`,
          impactLabel:
            lateDiff > 0
              ? `Late tasks ${baseLate} → ${sim.lateTaskIds.length}`
              : `Finishes ${finishDiff}d sooner`,
          beforeFinishDate: baseFinish,
          afterFinishDate: sim.overallFinishDate,
          beforeLateCount: baseLate,
          afterLateCount: sim.lateTaskIds.length,
          savesAllDeadlines: false,
          payload: { newDailyStudyHours: newHours, hoursDelta: actualDelta },
        },
      };
    }
  }

  if (bestHoursAction) {
    actions.push(bestHoursAction);
  } else if (fallbackHoursAction) {
    actions.push(fallbackHoursAction.action);
  }

  // 3. DROP AN OPTIONAL TASK action
  const optionalTasks = base.tasks.filter((st) => st.task.optional && !st.isCompleted);
  let bestDrop: { action: RescueAction; score: number } | null = null;

  for (const opt of optionalTasks) {
    const remainingTasks = tasks
      .filter((t) => t.id !== opt.task.id)
      .map((t) => ({
        ...t,
        prerequisiteIds: t.prerequisiteIds.filter((pid) => pid !== opt.task.id),
      }));
    const sim = scheduleTasks(remainingTasks, settings);
    if (!sim.ok) continue;

    const lateDiff = baseLate - sim.lateTaskIds.length;
    const latenessDiff = baseLateness - totalLateness(sim);
    const finishDiff =
      baseFinish && sim.overallFinishDate ? diffDaysISO(baseFinish, sim.overallFinishDate) : 0;
    const savesAll = sim.lateTaskIds.length === 0;
    const score = lateDiff * 100 + latenessDiff * 10 + finishDiff * 2 + opt.remainingHours * 0.1;

    if (!bestDrop || score > bestDrop.score) {
      bestDrop = {
        score,
        action: {
          id: `drop-${opt.task.id}`,
          type: 'drop-optional',
          title: `Drop "${opt.task.title}"`,
          description: `Optional ${opt.task.subject} task frees ${opt.remainingHours}h of study capacity immediately.`,
          impactLabel: savesAll
            ? 'Saves all deadlines'
            : lateDiff > 0
              ? `Late tasks ${baseLate} → ${sim.lateTaskIds.length}`
              : finishDiff > 0
                ? `Finishes ${finishDiff}d sooner`
                : `Frees ${opt.remainingHours}h`,
          beforeFinishDate: baseFinish,
          afterFinishDate: sim.overallFinishDate,
          beforeLateCount: baseLate,
          afterLateCount: sim.lateTaskIds.length,
          savesAllDeadlines: savesAll,
          payload: { dropTaskId: opt.task.id, hoursSaved: opt.remainingHours },
        },
      };
    }
  }

  if (bestDrop) {
    actions.push(bestDrop.action);
  }

  // Check if combining max reasonable hours (+5h, capped at 14) AND dropping all optional tasks can save all deadlines
  const requiredOnly = tasks
    .filter((t) => !t.optional)
    .map((t) => ({
      ...t,
      prerequisiteIds: t.prerequisiteIds.filter((pid) =>
        tasks.some((other) => other.id === pid && !other.optional)
      ),
    }));
  const maxRescueSim = scheduleTasks(requiredOnly, {
    ...settings,
    dailyStudyHours: Math.min(14, settings.dailyStudyHours + 5),
  });
  const canSaveAllDeadlines =
    base.lateTaskIds.length === 0 ||
    actions.some((a) => a.savesAllDeadlines) ||
    (maxRescueSim.ok && maxRescueSim.lateTaskIds.length === 0);

  let verdictMessage: string;
  if (!canSaveAllDeadlines) {
    verdictMessage =
      'Deadline cannot be fully saved with schedule adjustments alone — at least one required deadline is already past or mathematically unreachable. Consider requesting an extension or moving the deadline.';
  } else if (base.lateTaskIds.length > 0 && actions.some((a) => a.savesAllDeadlines)) {
    verdictMessage = 'You can recover every deadline with one of the actions below.';
  } else if (base.lateTaskIds.length > 0) {
    verdictMessage =
      'No single move saves every deadline alone. Combine adding hours and dropping optional work.';
  } else {
    verdictMessage =
      'You are not late yet, but buffer is tight (≤1 day). Use any move below to create breathing room.';
  }

  return {
    needed: true,
    actions: actions.slice(0, 3),
    canSaveAllDeadlines,
    verdictMessage,
  };
}
