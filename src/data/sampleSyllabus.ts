import type { Settings, Task } from '../types';
import { addDaysISO, getTodayISO } from '../utils/dates';

export function createSampleSyllabus(baseDate: string = getTodayISO()): {
  tasks: Task[];
  settings: Settings;
} {
  const d = (offset: number) => addDaysISO(baseDate, offset);

  const tasks: Task[] = [
    {
      id: 'dsa-notes',
      title: 'DSA Lecture Notes',
      subject: 'CS201',
      estimatedHours: 2,
      completedHours: 0,
      deadline: d(1),
      prerequisiteIds: [],
      optional: false,
    },
    {
      id: 'calc-pset',
      title: 'Calc Problem Set 4',
      subject: 'MATH204',
      estimatedHours: 3,
      completedHours: 1,
      deadline: d(2),
      prerequisiteIds: [],
      optional: false,
    },
    {
      id: 'lit-reading',
      title: 'Lit Reading Response',
      subject: 'ENG110',
      estimatedHours: 2,
      completedHours: 0,
      deadline: d(4),
      prerequisiteIds: [],
      optional: true,
    },
    {
      id: 'tree-lab',
      title: 'Tree Traversal Lab',
      subject: 'CS201',
      estimatedHours: 4,
      completedHours: 0,
      deadline: d(3),
      prerequisiteIds: ['dsa-notes'],
      optional: false,
    },
    {
      id: 'stats-cleanup',
      title: 'Stats Dataset Cleanup',
      subject: 'STAT210',
      estimatedHours: 3,
      completedHours: 0,
      deadline: d(4),
      prerequisiteIds: ['calc-pset'],
      optional: false,
    },
    {
      id: 'graph-hw',
      title: 'Graph Algorithms HW',
      subject: 'CS201',
      estimatedHours: 4.5,
      completedHours: 0,
      deadline: d(5),
      prerequisiteIds: ['tree-lab'],
      optional: false,
    },
    {
      id: 'regression-draft',
      title: 'Regression Model Draft',
      subject: 'STAT210',
      estimatedHours: 4,
      completedHours: 0,
      deadline: d(6),
      prerequisiteIds: ['stats-cleanup'],
      optional: false,
    },
    {
      id: 'bonus-viz',
      title: 'Bonus Viz Dashboard',
      subject: 'STAT210',
      estimatedHours: 3,
      completedHours: 0,
      deadline: d(8),
      prerequisiteIds: ['stats-cleanup'],
      optional: true,
    },
    {
      id: 'lab-report',
      title: 'Lab Report Integration',
      subject: 'CS201',
      estimatedHours: 3,
      completedHours: 0,
      deadline: d(7),
      prerequisiteIds: ['graph-hw', 'regression-draft'],
      optional: false,
    },
    {
      id: 'capstone-deck',
      title: 'Capstone Slide Deck',
      subject: 'CAP300',
      estimatedHours: 3,
      completedHours: 0,
      deadline: d(8),
      prerequisiteIds: ['lab-report'],
      optional: false,
    },
  ];

  const settings: Settings = {
    startDate: baseDate,
    dailyStudyHours: 3.5,
    missedDates: [],
  };

  return { tasks, settings };
}
