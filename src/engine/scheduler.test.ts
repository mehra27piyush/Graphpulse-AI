import { describe, expect, it } from 'vitest';
import {
  findDependencyCycle,
  generateRescuePlan,
  scheduleTasks,
  simulateMissToday,
  topologicalSort,
  wouldCreateCycle,
} from './scheduler';
import { createSampleSyllabus } from '../data/sampleSyllabus';
import type { Settings, Task } from '../types';

const BASE_SETTINGS: Settings = {
  startDate: '2026-12-19',
  dailyStudyHours: 4,
  missedDates: [],
};

describe('scheduler engine', () => {
  it('handles empty task lists cleanly', () => {
    const res = scheduleTasks([], BASE_SETTINGS);
    expect(res.ok).toBe(true);
    expect(res.isEmpty).toBe(true);
    expect(res.status).toBe('On Track');
    expect(res.overallFinishDate).toBeNull();
    expect(res.criticalPathIds).toEqual([]);
  });

  it('rejects zero or negative daily study hours', () => {
    const { tasks } = createSampleSyllabus('2026-12-19');
    const res = scheduleTasks(tasks, { ...BASE_SETTINGS, dailyStudyHours: 0 });
    expect(res.ok).toBe(false);
    expect(res.errorType).toBe('invalid-hours');
  });

  it('detects dependency cycles and returns readable error', () => {
    const tasks: Task[] = [
      {
        id: 'a',
        title: 'Task A',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-22',
        prerequisiteIds: ['c'],
        optional: false,
      },
      {
        id: 'b',
        title: 'Task B',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-23',
        prerequisiteIds: ['a'],
        optional: false,
      },
      {
        id: 'c',
        title: 'Task C',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-24',
        prerequisiteIds: ['b'],
        optional: false,
      },
    ];

    expect(findDependencyCycle(tasks)).not.toBeNull();
    const res = scheduleTasks(tasks, BASE_SETTINGS);
    expect(res.ok).toBe(false);
    expect(res.errorType).toBe('cycle');
    expect(res.errorMessage).toContain('Dependency cycle detected');
    expect(res.errorMessage).toContain('Task A');
  });

  it('detects self-dependency cycle via wouldCreateCycle', () => {
    const tasks: Task[] = [
      {
        id: 'a',
        title: 'Task A',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-22',
        prerequisiteIds: [],
        optional: false,
      },
    ];
    expect(wouldCreateCycle(tasks, 'a', ['a']).createsCycle).toBe(true);
  });

  it('produces valid topological order', () => {
    const { tasks } = createSampleSyllabus('2026-12-19');
    const topo = topologicalSort(tasks);
    expect(topo.ok).toBe(true);
    const pos = new Map(topo.orderedIds.map((id, i) => [id, i]));
    for (const t of tasks) {
      for (const pid of t.prerequisiteIds) {
        expect(pos.get(pid)!).toBeLessThan(pos.get(t.id)!);
      }
    }
  });

  it('respects prerequisites and earliest effective deadline first', () => {
    const tasks: Task[] = [
      {
        id: 'prereq-late-own',
        title: 'Prereq',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-30', // late own deadline
        prerequisiteIds: [],
        optional: false,
      },
      {
        id: 'child-urgent',
        title: 'Urgent Child',
        subject: 'CS',
        estimatedHours: 2,
        completedHours: 0,
        deadline: '2026-12-20', // pulls prereq effective deadline to 2026-12-20
        prerequisiteIds: ['prereq-late-own'],
        optional: false,
      },
      {
        id: 'other-mid',
        title: 'Mid Task',
        subject: 'ENG',
        estimatedHours: 4,
        completedHours: 0,
        deadline: '2026-12-23',
        prerequisiteIds: [],
        optional: false,
      },
    ];

    const res = scheduleTasks(tasks, { ...BASE_SETTINGS, dailyStudyHours: 4 });
    expect(res.ok).toBe(true);
    expect(res.taskMap['prereq-late-own'].effectiveDeadline).toBe('2026-12-20');
    // Day 0 should complete prereq (2h) + child-urgent (2h) before touching other-mid
    expect(res.taskMap['prereq-late-own'].finishDate).toBe('2026-12-19');
    expect(res.taskMap['child-urgent'].finishDate).toBe('2026-12-19');
    expect(res.taskMap['other-mid'].finishDate).toBe('2026-12-20');
  });

  it('computes the critical path as longest dependent chain of remaining hours', () => {
    const { tasks } = createSampleSyllabus('2026-12-19');
    const res = scheduleTasks(tasks, {
      startDate: '2026-12-19',
      dailyStudyHours: 3.5,
      missedDates: [],
    });
    expect(res.ok).toBe(true);
    // dsa-notes(2) -> tree-lab(4) -> graph-hw(4.5) -> lab-report(3) -> capstone-deck(3) = 16.5h
    expect(res.criticalPathIds).toEqual([
      'dsa-notes',
      'tree-lab',
      'graph-hw',
      'lab-report',
      'capstone-deck',
    ]);
    expect(res.criticalPathHours).toBe(16.5);
  });

  it('transitions sample syllabus from At Risk to Domino Alert on Miss Today and is idempotent', () => {
    const { tasks, settings } = createSampleSyllabus('2026-12-19');
    const initial = scheduleTasks(tasks, settings);
    expect(initial.ok).toBe(true);
    expect(initial.status).toBe('At Risk');

    const miss = simulateMissToday(tasks, settings, '2026-12-19');
    expect(miss.alreadyMissed).toBe(false);
    expect(miss.after.status).toBe('Domino Alert');
    expect(miss.movedTasks.length).toBeGreaterThan(5);
    expect(miss.slipDays).toBe(1);
    expect(miss.summaryText).toContain('Finish date slips by 1 day');

    // Calling again on the same date does not double-count
    const missAgain = simulateMissToday(tasks, miss.nextSettings, '2026-12-19');
    expect(missAgain.alreadyMissed).toBe(true);
    expect(missAgain.nextSettings.missedDates).toEqual(['2026-12-19']);
  });

  it('handles completed tasks and zero-hour tasks without triggering late alerts', () => {
    const tasks: Task[] = [
      {
        id: 'done-past',
        title: 'Already Done',
        subject: 'HIST',
        estimatedHours: 3,
        completedHours: 3,
        deadline: '2026-12-10', // past deadline, already complete
        prerequisiteIds: [],
        optional: false,
      },
      {
        id: 'zero-task',
        title: 'Zero Hour Check-in',
        subject: 'HIST',
        estimatedHours: 0,
        completedHours: 0,
        deadline: '2026-12-15',
        prerequisiteIds: [],
        optional: false,
      },
    ];
    const res = scheduleTasks(tasks, BASE_SETTINGS);
    expect(res.ok).toBe(true);
    expect(res.allCompleted).toBe(true);
    expect(res.status).toBe('On Track');
    expect(res.lateTaskIds).toEqual([]);
  });

  it('handles past deadlines for uncompleted tasks as Domino Alert and warns when unsavable', () => {
    const tasks: Task[] = [
      {
        id: 'overdue',
        title: 'Past Due Essay',
        subject: 'ENG',
        estimatedHours: 5,
        completedHours: 0,
        deadline: '2026-12-17', // 2 days before start
        prerequisiteIds: [],
        optional: false,
      },
    ];
    const res = scheduleTasks(tasks, BASE_SETTINGS);
    expect(res.ok).toBe(true);
    expect(res.status).toBe('Domino Alert');
    expect(res.taskMap['overdue'].bufferDays).toBe(-3);

    const rescue = generateRescuePlan(tasks, BASE_SETTINGS, res);
    expect(rescue.canSaveAllDeadlines).toBe(false);
    expect(rescue.verdictMessage.toLowerCase()).toContain('cannot be fully saved');
  });

  it('generates up to 3 rescue actions after Miss Today on sample syllabus', () => {
    const { tasks, settings } = createSampleSyllabus('2026-12-19');
    const missed = simulateMissToday(tasks, settings, '2026-12-19');
    const rescue = generateRescuePlan(tasks, missed.nextSettings, missed.after);

    expect(rescue.needed).toBe(true);
    expect(rescue.actions.length).toBeGreaterThanOrEqual(2);
    expect(rescue.actions.length).toBeLessThanOrEqual(3);
    expect(rescue.actions.some((a) => a.type === 'add-hours')).toBe(true);
    expect(rescue.actions.some((a) => a.type === 'drop-optional')).toBe(true);
  });
});
