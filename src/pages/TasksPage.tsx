import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TASK_TYPE_LABEL, type Task, type TaskType } from '../content/schema';
import { orderByPriority, taskKey } from '../engine/catalog';
import { searchEntries, searchTerms } from '../engine/search';
import { countActivity } from '../analytics';
import { useCat, usePath } from '../exam';
import { useProgress, useStore } from '../store/progress';
import { Grade } from '../ui/Grade';
import { ScaleMark, StatusDot } from '../ui/LevelSwitch';
import { TaskAnswer, TaskText } from '../ui/TaskAnswer';
import { useVariants, VariantSelect } from '../ui/VariantSelect';
import { Md } from '../ui/Md';
import { fmt } from './HomePage';
import { count } from '../plural';
import { TopicPicker, topicsLabel } from '../ui/TopicPicker';
import { MultiSeg } from '../ui/MultiSeg';
import { SideFilters } from '../ui/Menu';
import { SearchBox } from '../ui/SearchBox';

type TaskOrder = 'priority' | 'topics';
const ORDER_LABEL: Record<TaskOrder, string> = { priority: 'Сначала слабые', topics: 'По темам' };
const ORDER_KEY = 'exams:tasks-order';
function loadOrder(): TaskOrder {
  try {
    return localStorage.getItem(ORDER_KEY) === 'topics' ? 'topics' : 'priority';
  } catch {
    return 'priority';
  }
}

export function TasksPage() {
  const cat = useCat();
  const store = useStore();
  const st = useProgress();
  const [sp, setSp] = useSearchParams();
  const [query, setQuery] = useState('');
  const terms = useMemo(() => searchTerms(query), [query]);
  const matches = useMemo(() => {
    if (!terms.length) return null;
    const skills = new Map(cat.exam.skills?.map((skill) => [skill.id, skill.title]));
    return new Set(searchEntries(cat.tasks.map((task) => ({
      item: task,
      title: TASK_TYPE_LABEL[task.type],
      topic: cat.topicById.get(task.topic)?.title,
      text: [task.prompt, task.source ?? '', skills.get(task.skill ?? '') ?? ''],
    })), terms));
  }, [cat, terms]);
  const matchesSearch = (task: Task) => !matches || matches.has(task);
  // Типы через запятую; пусто — все типы. Старые ссылки `type=<тип>` открывают один тип.
  const allTypes = (Object.keys(TASK_TYPE_LABEL) as TaskType[]).filter((x) => cat.tasks.some((t) => t.type === x));
  const typeParam = sp.get('type')?.split(',') ?? [];
  const pickedTypes = allTypes.filter((x) => typeParam.includes(x));
  const types = pickedTypes.length ? pickedTypes : allTypes;
  const type = pickedTypes.join(',');
  // Темы через запятую, в порядке справочника; пусто — все темы. Старые ссылки `topic=<id>` открывают одну тему.
  const visibleTopics = cat.visibleTopics(st.mode);
  const topicParam = sp.get('topic')?.split(',') ?? [];
  const topics = visibleTopics.filter((t) => topicParam.includes(t.id)).map((t) => t.id);
  const topic = topics.join(',');
  const variants = useVariants();
  const bySource = !!cat.exam.gre;
  const variant = variants[Number(sp.get('variant')) - 1] ?? '';
  const skill = sp.get('skill') ?? '';
  // Порядок банка: «Сначала слабые» — очередь по приоритету, перемешивается при каждом открытии;
  // «По темам» — как в справочнике, номера задач не меняются. Выбор запоминается в браузере.
  const [order, setOrderState] = useState<TaskOrder>(loadOrder);
  const setOrder = (o: TaskOrder) => {
    setOrderState(o);
    try {
      localStorage.setItem(ORDER_KEY, o);
    } catch {
      /* не критично */
    }
  };
  // `?task=<id>` — переход к задаче (из подсказки на карте готовности): прокручиваем к ней и подсвечиваем.
  const focus = sp.get('task');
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
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };

  /** Задачи под навык, без фильтра по типу и теме. */
  const bySkill = (mode: typeof st.mode) => cat.visibleTasks(mode).filter((t) => (!skill || t.skill === skill) && (!variant || t.variant === variant));
  /** Задачи под тип и навык, без фильтра по теме. */
  const byTypeSkill = (mode: typeof st.mode) => bySkill(mode).filter((t) => types.includes(t.type));
  const list = useMemo(() => {
    const s = store.get();
    const pool = byTypeSkill(s.mode).filter((t) => !topics.length || topics.includes(t.topic));
    if (order === 'topics' && cat.tasks[0]?.number != null) return pool;
    if ((variant && !bySource) || order === 'topics') {
      const rank = new Map(cat.topics.map((t, i) => [t.id, i]));
      return pool.map((t, i) => [t, i] as const).sort(([a, i], [b, j]) => rank.get(a.topic)! - rank.get(b.topic)! || i - j).map(([t]) => t);
    }
    return orderByPriority(pool, taskKey, s);
    // порядок фиксируем на фильтр, чтобы список не прыгал после оценки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, topic, skill, variant, order, st.mode, cat]);
  const results = list.map((task, i) => ({ task, n: i + 1 })).filter(({ task }) => matchesSearch(task));
  const resultCount = count(results.length, 'задача', 'задачи', 'задач');
  const topicCount = (id: string) => byTypeSkill(st.mode).filter((t) => t.topic === id && matchesSearch(t)).length;
  /** Сколько задач этого типа в выбранных темах — число у пункта переключателя. */
  const typeCount = (x: TaskType) => bySkill(st.mode).filter((t) => t.type === x && (!topics.length || topics.includes(t.topic)) && matchesSearch(t)).length;
  const summary = [
    ...(variant ? [variant] : []),
    topicsLabel(visibleTopics, topics),
    ...(pickedTypes.length && pickedTypes.length < allTypes.length ? [pickedTypes.map((x) => TASK_TYPE_LABEL[x].toLowerCase()).join(', ')] : []),
    ...(skill ? [cat.exam.skills?.find((x) => x.id === skill)?.title ?? ''] : []),
    resultCount,
  ].join(', ');

  return (
    <div className="page page-side side-right">
      <h1>Задачи</h1>
      <SideFilters summary={summary}>
      <div className="filters">
        {allTypes.length > 1 && <span className="side-label">Тип</span>}
        {allTypes.length > 1 && (
          <MultiSeg items={allTypes} value={types} onChange={(next) => set('type', next.length === allTypes.length ? '' : next.join(','))} label="Тип">
            {(x) => (
              <>
                {TASK_TYPE_LABEL[x]} <span className="seg-count">{typeCount(x)}</span>
              </>
            )}
          </MultiSeg>
        )}
        {variants.length > 0 && (
          <>
            <span className="side-label">{bySource ? 'Источник' : 'Билет'}</span>
            <VariantSelect value={variant} label={bySource ? 'Источник' : 'Билет'} empty={bySource ? 'Все задачи' : 'Все билеты'}
              onChange={(v) => set('variant', v ? String(variants.indexOf(v) + 1) : '')} />
          </>
        )}
        <span className="side-label">Темы</span>
        <TopicPicker topics={visibleTopics} value={topics} onChange={(list) => set('topic', list.join(','))} counts={topicCount} />
        {cat.exam.skills && <span className="side-label">Навык</span>}
        {cat.exam.skills && (
          <select value={skill} onChange={(e) => set('skill', e.target.value)}>
            <option value="">Все навыки</option>
            {cat.exam.skills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        )}
        {(!variant || bySource) && (
          <>
            <span className="side-label">Порядок</span>
            <div className="seg seg-order" role="radiogroup" aria-label="Порядок">
              {(Object.keys(ORDER_LABEL) as TaskOrder[]).map((o) => (
                <button key={o} role="radio" aria-checked={order === o} className={order === o ? 'on' : ''} onClick={() => setOrder(o)}>
                  {o === 'topics' && cat.tasks[0]?.number != null ? 'По номерам' : ORDER_LABEL[o]}
                </button>
              ))}
            </div>
          </>
        )}
        <span className="muted small side-count">{resultCount}</span>
      </div>
      </SideFilters>
      <div className="side-main">
        <p className="muted side-lead">{cat.exam.tasksNote}</p>
        <SearchBox label="Поиск по задачам" placeholder="Поиск по условиям и темам…" value={query} onChange={setQuery} />
        {matches && (
          <p role="status" className="muted small">
            {results.length ? `Найдено: ${resultCount}` : 'По этому запросу с выбранными фильтрами ничего не найдено'}
          </p>
        )}
        {results.map(({ task, n }) => (
          <TaskCard key={task.id} task={task} n={n} />
        ))}
      </div>
    </div>
  );
}

export function TaskCard({ task, n, showGrade = true }: { task: Task; n?: number; showGrade?: boolean }) {
  const cat = useCat();
  const path = usePath();
  const st = useProgress();
  // какие подсказки открыты; «Подсказка» открывает первую закрытую по порядку, крестик закрывает свою
  const [shown, setShown] = useState<boolean[]>(() => task.hints.map(() => false));
  const nextHint = shown.indexOf(false);
  const [open, setOpen] = useState(false);
  // решение можно открыть и закрыть несколько раз, а в статистику занятий идёт только первое открытие
  const counted = useRef(false);
  const key = taskKey(task);
  return (
    <article className="task" id={`t-${task.id}`}>
      <header className="task-head">
        {n !== undefined && <span className="task-n">{task.number ?? n}</span>}
        <ScaleMark scales={task.scales} star={task.star} />
        <span className="tag">{task.variant && !cat.exam.gre ? task.variant : TASK_TYPE_LABEL[task.type]}</span>
        <span className="task-topic">
          {task.number != null ? <Link to={path('/topic/' + task.topic)}>{cat.topicById.get(task.topic)?.title}</Link> : cat.topicById.get(task.topic)?.title}
        </span>
        <span className="task-points">{fmt(task.points)} б.</span>
        <StatusDot status={st.items[key]?.status ?? 'new'} />
      </header>
      <TaskText text={task.prompt} />
      {task.hints.map(
        (h, i) =>
          shown[i] && (
            <div key={i} className="hint">
              <span className="label">Подсказка {i + 1}</span>
              <button className="icon-btn hint-close" aria-label={`Закрыть подсказку ${i + 1}`} title="Закрыть подсказку" onClick={() => setShown(shown.map((v, j) => (j === i ? false : v)))}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>{' '}
              <Md text={h} />
            </div>
          ),
      )}
      {open && (
        <div className="answer">
          <div className="label">Решение</div>
          <TaskAnswer task={task} />
        </div>
      )}
      <div className="row">
        {/* подсказки открываются и после решения: разобраться, с какой идеи надо было начать */}
        {nextHint >= 0 && <button onClick={() => setShown(shown.map((v, j) => (j === nextHint ? true : v)))}>Подсказка</button>}
        <button
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open && !counted.current) {
              counted.current = true;
              countActivity(cat.exam.id, 'tasks');
            }
          }}
        >
          {open ? 'Скрыть решение' : 'Показать решение'}
        </button>
        {task.source && <span className="task-source">{task.source}</span>}
      </div>
      {open && showGrade && <Grade itemKey={key} current={st.items[key]?.status} hotkeys={false} />}
    </article>
  );
}
