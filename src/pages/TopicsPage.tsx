import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { levelVisible, readiness, score, unitVisible } from '../engine/catalog';
import { searchEntries, searchTerms, unitSearchText } from '../engine/search';
import { SearchBox } from '../ui/SearchBox';
import { useCat, usePath } from '../exam';
import { useProgress, type State, type Status } from '../store/progress';
import { StatusDot } from '../ui/LevelSwitch';
import type { Catalog } from '../engine/catalog';
import type { Topic, Unit } from '../content/schema';
import { UnitCard } from '../ui/FacetView';
import { ProgressBar } from '../ui/ProgressBar';
import { count } from '../plural';

export function TopicsPage() {
  const cat = useCat();
  const p = usePath();
  const st = useProgress();
  const [q, setQ] = useState('');
  const terms = useMemo(() => searchTerms(q), [q]);
  const hits = useMemo(() => {
    if (!terms.length) return [];
    return searchEntries(cat.visibleTopics(st.mode).flatMap((t) =>
      visibleUnits(t, st.mode).map((u) => ({
        item: { t, u },
        title: u.title,
        topic: t.title,
        text: unitSearchText(u, st.mode),
      })),
    ), terms);
  }, [terms, st.mode, cat]);

  return (
    <div className="page">
      <h1>Справочник</h1>
      <SearchBox label="Поиск по справочнику" placeholder="Поиск по темам и тексту вопросов…" value={q} onChange={setQ} />
      {terms.length > 0 ? (
        <>
          <p role="status" className="muted small">
            {hits.length ? `Найдено: ${count(hits.length, 'вопрос', 'вопроса', 'вопросов')}` : 'Ничего не найдено'}
          </p>
          {hits.length > 0 && (
            <ul className="hits">
              {hits.map(({ t, u }) => (
                <li key={u.id}>
                  <Link to={p(`/topic/${t.id}?u=${u.id}`)}>{u.title}</Link> <span className="muted small">— {t.title}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="topic-list">
          {cat.visibleTopics(st.mode).map((t) => {
            const keys = cat.facets.filter((f) => f.topic.id === t.id && (st.mode === 'all' || f.level === 'basic')).map((f) => f.key);
            return (
              <Link key={t.id} to={p(`/topic/${t.id}`)} className="topic-card">
                <div className="topic-title">{t.title}</div>
                <div className="topic-meta">
                  <span>{cat.exam.sourceLabel ?? 'Лонгрид'} {t.longread}</span>
                  <span>
                    {count(keys.length, 'вопрос', 'вопроса', 'вопросов')}, {Math.round(score(readiness(keys, st)) * 100)}%
                  </span>
                </div>
                {/* Легенда у каждой из карточек повторялась бы: шкалы и процента темы хватает. */}
                <ProgressBar r={readiness(keys, st)} legend={false} />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TopicPage() {
  const { id } = useParams();
  return <TopicContent key={id} id={id} />;
}

function TopicContent({ id }: { id: string | undefined }) {
  const [sp] = useSearchParams();
  const { key: locationKey } = useLocation();
  const [search, setSearch] = useState({ locationKey, query: '' });
  const q = search.locationKey === locationKey ? search.query : '';
  const st = useProgress();
  const cat = useCat();
  const p = usePath();
  const topics = cat.visibleTopics(st.mode);
  const topic = cat.topicById.get(id ?? '');
  const focus = sp.get('u');
  const terms = useMemo(() => searchTerms(q), [q]);
  const units = useMemo(() => {
    if (!topic) return [];
    const visible = visibleUnits(topic, st.mode);
    if (!terms.length) return visible;
    const matched = new Set(searchEntries(visible.map((unit) => ({
      item: unit,
      title: unit.title,
      text: unitSearchText(unit, st.mode),
    })), terms));
    return visible.filter((unit) => matched.has(unit));
  }, [topic, st.mode, terms]);

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`u-${focus}`);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('flash');
    const t = setTimeout(() => el.classList.remove('flash'), 1600);
    return () => {
      clearTimeout(t);
      el.classList.remove('flash');
    };
  }, [focus, locationKey]);

  if (!topic) return <div className="page">Тема не найдена. <Link to={p('/topics')}>К списку тем</Link></div>;
  const idx = topics.indexOf(topic);
  const hidden = topic.units.length - visibleUnits(topic, st.mode).length;

  const keys = topicKeys(cat, topic, st);
  const tasks = cat.visibleTasks(st.mode).filter(t => t.topic === topic.id).length;
  const gre = cat.gre.filter(e => e.task.topic === topic.id).length;
  const proofs = keys.filter(k => cat.facetByKey.get(k)?.kind === 'proof').length;
  const cards = keys.filter(k => {
    const f = cat.facetByKey.get(k)!;
    return f.kind !== 'statement' || !keys.includes(f.unit.id + ':proof');
  }).length;
  return (
    <div className="page ref">
      {/* На компьютере слева — все темы справочника с готовностью, текущая выделена; на узком экране список прячется. */}
      <nav className="ref-toc" aria-label="Темы справочника">
        <Link className="ref-toc-head" to={p('/topics')}>
          Все темы
        </Link>
        {cat.visibleTopics(st.mode).map((t) => (
          <Link key={t.id} to={p(`/topic/${t.id}`)} className={t.id === topic.id ? 'on' : ''} aria-current={t.id === topic.id ? 'page' : undefined}>
            <span>{t.title}</span>
            <span className="ref-toc-num">{Math.round(score(readiness(topicKeys(cat, t, st), st)) * 100)}%</span>
          </Link>
        ))}
      </nav>
      <div className="ref-main">
        <div className="crumbs">
          <Link to={p('/topics')}>Справочник</Link> / {topic.title}
        </div>
        <h1>{topic.title}</h1>
        <div className="ref-meta">
          <span className="muted">
            {cat.exam.sourceLabel ?? 'Лонгрид'} {topic.longread}
          </span>
          <span className="muted">{count(keys.length, 'вопрос', 'вопроса', 'вопросов')}</span>
          <Link to={p(`/cards?topic=${topic.id}`)}>Карточки ({cards})</Link>
          {proofs > 0 && <Link to={p('/proofs?topic=' + topic.id)}>Доказательства ({proofs})</Link>}
          {gre > 0 && <Link to={p('/gre?topic=' + topic.id)}>GRE ({gre})</Link>}
          {tasks > 0 && <Link to={p('/tasks?topic=' + topic.id)}>Задачи ({tasks})</Link>}
        </div>
        <div className="ref-progress">
          <ProgressBar r={readiness(keys, st)} />
        </div>
        <SearchBox label="Поиск в теме" placeholder="Поиск в этой теме…" value={q} onChange={(query) => setSearch({ locationKey, query })} />
        {terms.length > 0 && (
          <p role="status" className="muted small">
            {units.length ? `Найдено: ${count(units.length, 'вопрос', 'вопроса', 'вопросов')}` : 'В этой теме ничего не найдено'}
          </p>
        )}
        {units.map((u) => (
          <UnitCard key={u.id} unit={u} mode={st.mode} />
        ))}
        {hidden > 0 && <p className="muted small">Скрыто вопросов только продвинутого уровня: {hidden}.</p>}
        <div className="pager">
          {idx > 0 && <Link to={p(`/topic/${topics[idx - 1].id}`)}>← {topics[idx - 1].title}</Link>}
          <span />
          {idx >= 0 && idx < topics.length - 1 && <Link to={p(`/topic/${topics[idx + 1].id}`)}>{topics[idx + 1].title} →</Link>}
        </div>
      </div>
      {units.length > 0 && <UnitsOutline units={units} />}
    </div>
  );
}

/** Отметки темы: грани, которые видны на текущем уровне. */
function topicKeys(cat: Catalog, t: Topic, st: State): string[] {
  return cat.visibleFacets(st.mode).filter((f) => f.topic.id === t.id).map((f) => f.key);
}

/** Вопросы темы, видные на уровне. Один и тот же массив на тему и уровень: от него зависит эффект прокрутки в «В этой теме». */
const unitsCache = new WeakMap<Topic, Map<string, Unit[]>>();
function visibleUnits(t: Topic, mode: State['mode']): Unit[] {
  let byMode = unitsCache.get(t);
  if (!byMode) unitsCache.set(t, (byMode = new Map()));
  let list = byMode.get(mode);
  if (!list) byMode.set(mode, (list = t.units.filter((u) => unitVisible(u, mode))));
  return list;
}

/** Статус вопроса целиком: по самой слабой из частей, видных на текущем уровне. */
function unitStatus(cat: Catalog, u: Unit, st: State): Status {
  const ss = (['definition', 'statement', 'proof'] as const)
    .map((k) => cat.facetByKey.get(`${u.id}:${k}`))
    .filter((f) => f && levelVisible(f.level, st.mode))
    .map((f) => st.items[f!.key]?.status ?? 'new');
  for (const x of ['weak', 'shaky', 'new'] as Status[]) if (ss.includes(x)) return x;
  return 'known';
}

/**
 * «В этой теме» справа: вопросы темы со статусом. Нажатие прокручивает к вопросу,
 * при прокрутке подсвечивается тот, что сейчас наверху экрана.
 */
function UnitsOutline({ units }: { units: Unit[] }) {
  const cat = useCat();
  const st = useProgress();
  const [active, setActive] = useState(units[0]?.id);
  useEffect(() => {
    const onScroll = () => {
      const line = 160;
      let cur = units[0]?.id;
      for (const u of units) {
        const el = document.getElementById(`u-${u.id}`);
        if (el && el.getBoundingClientRect().top <= line) cur = u.id;
      }
      setActive(cur);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [units]);
  return (
    <aside className="ref-units" aria-label="В этой теме">
      <div className="ref-units-head">В этой теме</div>
      {units.map((u) => (
        <button
          key={u.id}
          className={u.id === active ? 'on' : ''}
          onClick={() => document.getElementById(`u-${u.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
        >
          <StatusDot status={unitStatus(cat, u, st)} />
          <span>{u.title}</span>
        </button>
      ))}
    </aside>
  );
}
