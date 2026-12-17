import type { GreQuestion } from '../content/schema';
import type { State } from '../store/progress';
import { orderByPriority } from './catalog';
import { shuffle } from './ticket';

export const greKey = (q: GreQuestion) => 'gre:' + q.id;

export interface GreRun {
  ids: string[];
  answers: Record<string, number>;
  position: number;
  deadline?: number;
  finished: boolean;
}

export function startGre(bank: GreQuestion[], mode: 'quick' | 'full' | 'errors', st: State, now: number): GreRun {
  let pool: GreQuestion[];
  if (mode === 'errors') {
    pool = shuffle(bank.filter(q => st.items[greKey(q)]?.status === 'weak'));
  } else if (mode === 'full') {
    // При равном числе попыток сохраняем случайный порядок.
    const seen = (q: GreQuestion) => st.items[greKey(q)]?.seen ?? 0;
    pool = shuffle(bank).sort((a, b) => seen(a) - seen(b)).slice(0, 15);
  } else {
    pool = orderByPriority(bank, greKey, st).slice(0, 5);
  }
  // При первом знакомстве начинаем с примера из правил.
  const sample = bank.find(q => q.sample);
  if (mode === 'quick' && sample && !st.items[greKey(sample)]) {
    pool.splice(0, pool.length, sample, ...pool.filter(q => q !== sample).slice(0, 4));
  }
  return {
    ids: pool.map(q => q.id), position: 0, answers: {}, finished: false,
    deadline: mode === 'full' ? now + 60 * 60_000 : undefined,
  };
}

export function gradeGre(questions: GreQuestion[], answers: GreRun['answers']) {
  const correct = questions.filter(q => answers[q.id] === q.correct).length;
  return { correct, score: 10 * correct / questions.length };
}

export function examScore(test: number, written: number, nineQuizzes: boolean) {
  const threshold = nineQuizzes ? 3.5 : 6;
  return {
    threshold,
    total: (test + 4 * written) / 5,
    minimum: (5 * threshold - test) / 4,
    guaranteedTest: test >= 6,
  };
}
