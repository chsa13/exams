import { useSyncExternalStore } from 'react';
import { useCat } from '../exam';
import type { GreQuestion } from '../content/schema';
import { greKey, gradeGre, type GreRun } from '../engine/gre';
import type { SavedQuestion } from '../engine/ticket';

// Прогресс хранится в браузере (localStorage), отдельно для каждого экзамена. Сервер не нужен.

export type Status = 'new' | 'weak' | 'shaky' | 'known';
export type Mode = 'basic' | 'all';

export interface ItemProgress {
  status: Status;
  seen: number;
  last: number;
}

export interface MockResult {
  date: number;
  greDate?: number;
  mode: Mode;
  red: number;
  redMax: number;
  black: number;
  blackMax: number;
  /** вопросы и поставленные баллы — для разбора; у старых результатов и у пришедших по ссылке их нет */
  qs?: SavedQuestion[];
  scores?: Record<string, number>;
}

export interface State {
  version: 1;
  mode: Mode;
  /** ключ — `${unitId}:${kind}` для граней и `task:${id}` для задач */
  items: Record<string, ItemProgress>;
  mocks: MockResult[];
  greRun?: GreRun;
  greHistory?: GreRun[];
  lastGreScore?: number;
}

type Slot = 'progress' | 'cards' | 'mock';

// Коллоквиум по матану жил на сайте один; его ключи оставляем, чтобы не потерять прогресс.
const LEGACY: Record<string, Record<Slot, string>> = {
  'matan-colloc': { progress: 'colloc-matan-v1', cards: 'colloc-cards-sessions-v1', mock: 'colloc-mock-current' },
};

/** Ключ localStorage для данных экзамена. */
export function storageKey(examId: string, slot: Slot): string {
  return LEGACY[examId]?.[slot] ?? `exams:${examId}:${slot}:v1`;
}

const empty = (): State => ({ version: 1, mode: 'basic', items: {}, mocks: [] });

const isPlainObject = (v: unknown): v is object => !!v && typeof v === 'object' && !Array.isArray(v);

/** Приводит сохранённые данные к рабочему виду: испорченное поле не должно ломать страницы экзамена. */
function normalize(parsed: State): State {
  const greHistory = Array.isArray(parsed.greHistory)
    ? parsed.greHistory.filter(r => r?.finished && Number.isFinite(r.finishedAt)) : [];
  // До появления истории хранилась лишь последняя попытка. Время её сдачи осталось в отметках.
  const run = parsed.greRun;
  if (run?.deadline && run.finished && !run.finishedAt && !greHistory.length && Array.isArray(run.ids)) {
    const last = Math.max(...run.ids.map(id => parsed.items?.['gre:' + id]?.last ?? 0));
    if (last > 0) greHistory.push({ ...run, finishedAt: Math.min(last, run.deadline) });
  }
  return {
    ...empty(),
    ...parsed,
    ...(parsed.greHistory !== undefined || greHistory.length ? { greHistory } : {}),
    mode: parsed.mode === 'all' ? 'all' : 'basic',
    items: isPlainObject(parsed.items) ? parsed.items : {},
    mocks: Array.isArray(parsed.mocks) ? parsed.mocks.filter(isPlainObject) : [],
  };
}

/** Читает файл прогресса, ничего не меняя. Испорченный файл или файл другого экзамена — ошибка с понятным текстом. */
export function parseProgress(json: string, ownKey?: (key: string) => boolean): State {
  let parsed: State | null;
  try {
    parsed = JSON.parse(json) as State | null;
  } catch {
    throw new Error('Неверный файл прогресса');
  }
  const badMocks = parsed?.mocks !== undefined && !Array.isArray(parsed?.mocks);
  if (parsed?.version !== 1 || !isPlainObject(parsed.items) || badMocks) throw new Error('Неверный файл прогресса');
  const keys = Object.keys(parsed.items);
  if (ownKey && keys.length && !keys.some(ownKey)) throw new Error('Это файл другого экзамена, прогресс не изменён');
  return normalize(parsed);
}

export class ProgressStore {
  private state: State;
  private listeners = new Set<() => void>();
  private readonly key: string;

  constructor(examId: string) {
    this.key = storageKey(examId, 'progress');
    this.state = this.load();
    if (typeof window !== 'undefined') {
      // Обновление между вкладками
      window.addEventListener('storage', (e) => {
        if (e.key === this.key) {
          this.state = this.load();
          this.emit();
        }
      });
    }
  }

  private load(): State {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return empty();
      const parsed = JSON.parse(raw) as State;
      if (parsed.version !== 1) return empty();
      return normalize(parsed);
    } catch {
      return empty();
    }
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  private set(next: State) {
    this.state = next;
    try {
      localStorage.setItem(this.key, JSON.stringify(next));
    } catch {
      // приватный режим / нет места — прогресс просто не сохранится
    }
    this.emit();
  }

  get = (): State => this.state;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  setMode(mode: Mode) {
    this.set({ ...this.state, mode });
  }

  mark(key: string, status: Exclude<Status, 'new'>) {
    const prev = this.state.items[key];
    this.set({
      ...this.state,
      items: { ...this.state.items, [key]: { status, seen: (prev?.seen ?? 0) + 1, last: Date.now() } },
    });
  }

  setGreRun(greRun?: GreRun) {
    this.set({ ...this.state, greRun });
  }

  finishGre(run: GreRun, questions: GreQuestion[]) {
    if (this.state.greRun !== run || run.finished) return;
    const items = { ...this.state.items };
    for (const q of questions) {
      const key = greKey(q);
      items[key] = {
        status: run.answers[q.id] === q.correct ? 'known' : 'weak',
        seen: (items[key]?.seen ?? 0) + 1,
        last: Date.now(),
      };
    }
    const lastGreScore = run.deadline ? gradeGre(questions, run.answers).score : this.state.lastGreScore;
    const completed = { ...run, finished: true, finishedAt: Math.min(Date.now(), run.deadline ?? Infinity) };
    const greHistory = run.deadline ? [...(this.state.greHistory ?? []), completed] : this.state.greHistory;
    this.set({ ...this.state, items, greRun: completed, lastGreScore, greHistory });
    return completed;
  }

  addMock(r: MockResult) {
    this.set({ ...this.state, mocks: [...this.state.mocks, r] });
  }

  exportJson(): string {
    return JSON.stringify(this.state, null, 2);
  }

  /** ownKey проверяет, что отметка относится к этому экзамену: файл другого экзамена не должен затереть прогресс. */
  importJson(json: string, ownKey?: (key: string) => boolean) {
    this.set(parseProgress(json, ownKey));
  }

  /** Прогресс из ссылки вместо своего. */
  replace(next: State) {
    this.set(normalize(next));
  }

  /** Прогресс из ссылки вместе со своим: по каждому вопросу остаётся более свежая отметка. */
  merge(other: State) {
    const items = { ...this.state.items };
    for (const [key, item] of Object.entries(other.items)) {
      if (!items[key] || item.last > items[key].last) items[key] = item;
    }
    // В ссылке дата с точностью до дня, поэтому свой пробный вариант узнаём по дню и баллам.
    const id = (m: MockResult) => [Math.floor(m.date / 86_400_000), m.mode, m.red, m.redMax, m.black, m.blackMax].join();
    const own = new Set(this.state.mocks.map(id));
    const mocks = [...this.state.mocks, ...other.mocks.filter((m) => !own.has(id(m)))].sort((a, b) => a.date - b.date);
    const merged = { ...this.state, items, mocks };
    if (other.greHistory?.length) {
      const byDate = new Map([...other.greHistory, ...(this.state.greHistory ?? [])].map(r => [r.finishedAt, r]));
      merged.greHistory = [...byDate.values()].sort((a, b) => a.finishedAt! - b.finishedAt!);
      if (merged.greHistory.at(-1) !== this.state.greHistory?.at(-1)) merged.lastGreScore = other.lastGreScore;
    }
    this.set(merged);
  }

  reset() {
    this.set({ ...empty(), mode: this.state.mode });
  }
}

const stores = new Map<string, ProgressStore>();

export function progressStore(examId: string): ProgressStore {
  let s = stores.get(examId);
  if (!s) {
    s = new ProgressStore(examId);
    stores.set(examId, s);
  }
  return s;
}

/** Хранилище прогресса текущего экзамена. */
export function useStore(): ProgressStore {
  return progressStore(useCat().exam.id);
}

/** Прогресс текущего экзамена; компонент перерисовывается при изменениях. */
export function useProgress(): State {
  return useProgressOf(useCat().exam.id);
}

export function useProgressOf(examId: string): State {
  const s = progressStore(examId);
  return useSyncExternalStore(s.subscribe, s.get);
}
