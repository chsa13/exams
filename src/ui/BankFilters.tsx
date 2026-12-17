import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCat } from '../exam';
import { useProgress, useStore } from '../store/progress';
import { SearchBox } from './SearchBox';
import { TopicPicker } from './TopicPicker';

type TaskOrder = 'priority' | 'topics';
const ORDER_LABEL: Record<TaskOrder, string> = { priority: 'Сначала слабые', topics: 'По темам' };
const orderKey = (id: string) => id === 'task' ? 'exams:tasks-order' : 'exams:gre-order';
function loadOrder(id: string): TaskOrder {
  try {
    const saved = localStorage.getItem(orderKey(id));
    return saved === 'priority' || saved === 'topics' ? saved : id === 'task' ? 'priority' : 'topics';
  } catch {
    return 'priority';
  }
}

export function useBankFilters(id: 'task' | 'question') {
  const cat = useCat();
  const st = useProgress();
  const store = useStore();
  const [sp, setSp] = useSearchParams();
  // Темы через запятую, в порядке справочника; пусто — все темы. Старые ссылки `topic=<id>` открывают одну тему.
  const visibleTopics = cat.visibleTopics(st.mode);
  const topicParam = sp.get('topic')?.split(',') ?? [];
  const topics = visibleTopics.filter((t) => topicParam.includes(t.id)).map((t) => t.id);
  const topic = topics.join(',');
  const skill = sp.get('skill') ?? '';
  // Порядок банка: «Сначала слабые» — очередь по приоритету, перемешивается при каждом открытии;
  // «По темам» — как в справочнике, номера задач не меняются. Выбор запоминается в браузере.
  const [order, setOrderState] = useState<TaskOrder>(() => loadOrder(id));
  const setOrder = (o: TaskOrder) => {
    setOrderState(o);
    try {
      localStorage.setItem(orderKey(id), o);
    } catch {
      /* не критично */
    }
  };
  // Переход к конкретной задаче или вопросу с карты готовности или из разбора.
  const focus = sp.get(id);
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`t-${focus}`);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('flash');
    const t = setTimeout(() => el.classList.remove('flash'), 1600);
    return () => clearTimeout(t);
  }, [focus]);
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    n.delete(id);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };

  const value = sp.get('status') ?? '';
  const status = ['new', 'known', 'weak'].includes(value) ? value : '';
  // До следующего изменения фильтров оставляем проверенную карточку на месте вместе с разбором.
  const snapshot = useMemo(() => store.get(), [store, sp, order, st.mode]);
  const matchesStatus = (key: string, state = snapshot) => {
    const value = state.items[key]?.status ?? 'new';
    return !status || status === value || (status === 'weak' && value === 'shaky');
  };
  return { sp, set, visibleTopics, topic, topics, skill, status, order, setOrder, matchesStatus, reset: () => setSp({}, { replace: true }) };
}

type Filters = ReturnType<typeof useBankFilters>;

export function BankSearch({ filters, query, onChange, results, questions = false }: {
  filters: Filters;
  query: string;
  onChange: (q: string) => void;
  results: string | false;
  questions?: boolean;
}) {
  const { status, set } = filters;
  return (
    <>
      <div className="seg bank-status" role="group" aria-label="Статус">
        {[['', 'Все'], ['new', 'Новые'], ['weak', 'Ошибки'], ['known', 'Решённые']].map(([value, label]) => (
          <button key={value} aria-pressed={status === value} className={status === value ? 'on' : ''}
            onClick={() => set('status', value)}>{label}</button>
        ))}
      </div>
      <SearchBox label={questions ? 'Поиск по вопросам GRE' : 'Поиск по задачам'}
        placeholder={questions ? 'Поиск по вопросам и темам…' : 'Поиск по условиям и темам…'} value={query} onChange={onChange} />
      {!results ? (
        <div className="row" role="status">
          <span>{questions ? 'Нет вопросов' : 'Нет задач'} с такими фильтрами.</span>
          <button onClick={() => { filters.reset(); onChange(''); }}>Сбросить фильтры</button>
        </div>
      ) : query && <p className="muted small" role="status">Найдено — {results}</p>}
    </>
  );
}

export function BankFilters({ filters, topicCount, numbered, showOrder = true }: {
  filters: Filters;
  topicCount: (id: string) => number;
  numbered: boolean;
  showOrder?: boolean;
}) {
  const cat = useCat();
  const { set, visibleTopics, topics, skill, order, setOrder } = filters;
  return (
    <>
      <span className="side-label">Темы</span>
      <TopicPicker topics={visibleTopics} value={topics} onChange={(list) => set('topic', list.join(','))} counts={topicCount} />
      {cat.exam.skills && <span className="side-label">Навык</span>}
      {cat.exam.skills && (
        <select aria-label="Навык" value={skill} onChange={(e) => set('skill', e.target.value)}>
          <option value="">Все навыки</option>
          {cat.exam.skills.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      )}
      {showOrder && (
        <>
          <span className="side-label">Порядок</span>
          <div className="seg seg-order" role="radiogroup" aria-label="Порядок">
            {(Object.keys(ORDER_LABEL) as TaskOrder[]).map((o) => (
              <button key={o} role="radio" aria-checked={order === o} className={order === o ? 'on' : ''} onClick={() => setOrder(o)}>
                {o === 'topics' && numbered ? 'По номерам' : ORDER_LABEL[o]}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
