import type { Exam } from '../../src/content/schema';
import { how } from './how';
import { gre } from './gre';
import { tasks } from './tasks';
import { topics } from './topics';

const skills = [
  { id: 'base', title: 'Матрицы, геометрия и определители' },
  { id: 'coords', title: 'Базисы и координаты' },
  { id: 'rank', title: 'Ядро, образ и ранг' },
  { id: 'split', title: 'Прямые суммы и инвариантность' },
  { id: 'powers', title: 'Спектр и многочлены от оператора' },
];

export const linalExam: Exam = {
  id: 'linal-exam',
  subject: 'Линейная алгебра и геометрия',
  kind: 'Экзамен',
  short: 'Экзамен по линалу',
  icon: '⊗',
  dates: ['2027-01-12', '2027-01-12'],
  when: '12 января 2027, 10:00',
  format: '60 минут GRE, 60 минут перерыва и 180 минут письменно',
  scope: 'Весь семестр: основной акцент на неделях 8–13',
  levels: false,
  star: 'red',
  features: ['topics', 'cards', 'proofs', 'gre', 'tasks', 'mock'],
  mock: {
    kind: 'test', title: 'Письменная часть', minutes: 180,
    slots: skills.map(({ id, title }) => ({ label: title, skills: [id], points: 2 })),
  },
  tasksNote: '№ 1–33 взяты из «Экзамен.pdf», № 34–68 — авторские. В фильтрах можно выбрать источник. В тренировочном варианте даём по 2 балла за задачу. Сначала реши сам, потом открывай подсказки по одной, и только потом решение.',
  sourceLabel: 'Раздел',
  statementQuestions: false,
  topics, tasks, skills, gre, how,
};
