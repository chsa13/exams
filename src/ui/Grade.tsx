import { useEffect, useRef } from 'react';
import { countActivity } from '../analytics';
import { useCat } from '../exam';
import { useStore, type Status } from '../store/progress';

/** Три кнопки самооценки; клавиши 1/2/3. */
export function Grade({
  itemKey,
  onDone,
  current,
  hotkeys = true,
  alsoKeys = [],
}: {
  itemKey: string;
  /** Дополнительные ключи, которым ставится та же оценка (формулировка вместе с доказательством). */
  alsoKeys?: string[];
  onDone?: () => void;
  current?: Status;
  hotkeys?: boolean;
}) {
  const store = useStore();
  const examId = useCat().exam.id;
  const go = (s: Exclude<Status, 'new'>) => {
    // задачи считаются по открытию решения, здесь — только теория
    if (!itemKey.startsWith('task:')) countActivity(examId, 'theory');
    store.mark(itemKey, s);
    for (const k of alsoKeys) store.mark(k, s);
    onDone?.();
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    if (!hotkeys) return;
    const h = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      )
        return;
      if (e.key === '1') goRef.current('weak');
      if (e.key === '2') goRef.current('shaky');
      if (e.key === '3') goRef.current('known');
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [hotkeys]);
  return (
    <div className="grade">
      <button className={`g g-weak ${current === 'weak' ? 'cur' : ''}`} onClick={() => go('weak')}>
        Не знаю {hotkeys && <kbd>1</kbd>}
      </button>
      <button className={`g g-shaky ${current === 'shaky' ? 'cur' : ''}`} onClick={() => go('shaky')}>
        Частично {hotkeys && <kbd>2</kbd>}
      </button>
      <button className={`g g-known ${current === 'known' ? 'cur' : ''}`} onClick={() => go('known')}>
        Знаю {hotkeys && <kbd>3</kbd>}
      </button>
    </div>
  );
}
