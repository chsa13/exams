import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSession, resumeSession, saveSession, type CardSession } from '../src/store/cardSession';
import { ProgressStore, type Status } from '../src/store/progress';

const examId = 'test-card-session';
const filterKey = 'basic||definition,proof|true';
const keys = ['completed:definition', 'graded:definition', 'current:proof', 'later:definition', 'added:definition'];
const weak: Status[] = ['weak', 'shaky'];

beforeEach(() => {
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

function reload(session: CardSession, changedCard: string): CardSession {
  const progress = new ProgressStore(examId);
  for (const key of session.keys) progress.mark(key, 'weak');
  progress.mark(changedCard, 'known');
  progress.mark('added:definition', 'shaky');
  saveSession(examId, session);

  const reloaded = new ProgressStore(examId);
  const eligible = [...keys].reverse().filter((key) => weak.includes(reloaded.get().items[key]?.status));
  return resumeSession(loadSession(examId, filterKey)!, eligible);
}

describe('restoring a filtered card session', () => {
  const session: CardSession = { fk: filterKey, keys: keys.slice(0, 4), pos: 2, step: 3, updated: 0 };

  it('removes a newly known card while keeping the open proof and remaining order', () => {
    const resumed = reload(session, 'graded:definition');
    expect(resumed.keys).toEqual(['completed:definition', 'current:proof', 'later:definition', 'added:definition']);
    expect(resumed.pos).toBe(1);
    expect(resumed.step).toBe(3);
  });

  it('resets the answer when the open card no longer matches the filter', () => {
    const resumed = reload(session, 'current:proof');
    expect(resumed.keys[resumed.pos]).toBe('later:definition');
    expect(resumed.step).toBe(0);
  });
});
