export interface Task {
  id: string;
  title: string;
  subject: string;
  estimatedHours: number;
  completedHours: number;
  deadline: string; // YYYY-MM-DD
  prerequisiteIds: string[];
  optional: boolean;
}

export interface Settings {
  startDate: string; // YYYY-MM-DD
  dailyStudyHours: number;
  missedDates: string[]; // YYYY-MM-DD[]
}

export type ScheduleStatus = 'On Track' | 'At Risk' | 'Domino Alert';

export interface ScheduledAllocation {
  taskId: string;
  hours: number;
}

export interface DayPlan {
  date: string; // YYYY-MM-DD
  dayIndex: number;
  isMissed: boolean;
  capacityHours: number;
  allocatedHours: number;
  allocations: ScheduledAllocation[];
}

export interface ScheduledTask {
  task: Task;
  remainingHours: number;
  isCompleted: boolean;
  effectiveDeadline: string;
  startDate: string | null;
  finishDate: string | null;
  finishDayIndex: number | null;
  bufferDays: number | null; // deadline - finishDate; negative = late
  isLate: boolean;
  isAtRisk: boolean; // 0 <= bufferDays <= 1
  isOnCriticalPath: boolean;
  criticalChainHours: number;
  downstreamCount: number; // transitive dependents
  directDependentIds: string[];
  bottleneckReason: string;
  depth: number; // layout layer from topo order
}

export type ScheduleErrorType = 'cycle' | 'invalid-hours';

export interface ScheduleResult {
  ok: boolean;
  errorType?: ScheduleErrorType;
  errorMessage?: string;
  cycleTaskIds?: string[];
  warnings: string[];
  status: ScheduleStatus;
  tasks: ScheduledTask[];
  taskMap: Record<string, ScheduledTask>;
  orderedTaskIds: string[];
  dayPlans: DayPlan[];
  overallFinishDate: string | null;
  overallFinishDayIndex: number | null;
  totalRemainingHours: number;
  totalEstimatedHours: number;
  totalCompletedHours: number;
  smallestBufferDays: number | null;
  lateTaskIds: string[];
  atRiskTaskIds: string[];
  criticalPathIds: string[];
  criticalPathHours: number;
  criticalEdgeKeys: string[]; // `${fromId}->${toId}`
  isEmpty: boolean;
  allCompleted: boolean;
}

export interface MovedTask {
  taskId: string;
  title: string;
  subject: string;
  beforeFinishDate: string;
  afterFinishDate: string;
  slipDays: number;
  becameLate: boolean;
  wasAlreadyLate: boolean;
  newBufferDays: number;
}

export interface MissTodayResult {
  alreadyMissed: boolean;
  todayDate: string;
  nextSettings: Settings;
  before: ScheduleResult;
  after: ScheduleResult;
  movedTasks: MovedTask[];
  slipDays: number;
  newlyLateCount: number;
  hasBuffer: boolean;
  summaryText: string;
}

export type RescueActionType = 'do-first' | 'add-hours' | 'drop-optional';

export interface RescueAction {
  id: string;
  type: RescueActionType;
  title: string;
  description: string;
  impactLabel: string;
  beforeFinishDate: string | null;
  afterFinishDate: string | null;
  beforeLateCount: number;
  afterLateCount: number;
  savesAllDeadlines: boolean;
  payload: {
    taskId?: string;
    newDailyStudyHours?: number;
    hoursDelta?: number;
    dropTaskId?: string;
    hoursSaved?: number;
  };
}

export interface RescuePlanResult {
  needed: boolean;
  actions: RescueAction[];
  canSaveAllDeadlines: boolean;
  verdictMessage: string;
}

export interface PersistedState {
  version: number;
  tasks: Task[];
  settings: Settings;
}
