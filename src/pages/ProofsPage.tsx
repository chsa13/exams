import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { searchEntries, searchTerms } from '../engine/search';
import { SearchBox } from '../ui/SearchBox';
import { shuffle } from '../engine/ticket';
import { useCat, usePath } from '../exam';
import { useProgress } from '../store/progress';
import { FacetBody, UsesLinks } from '../ui/FacetView';
import { Grade } from '../ui/Grade';
import { LevelMark, Star, StatusDot } from '../ui/LevelSwitch';
import { Md } from '../ui/Md';
import { count } from '../plural';
import { fmt } from './HomePage';
import type { MockSpec } from '../content/schema';

export function ProofsPage() {
  const cat = useCat();
  const path = usePath();
  const st = useProgress();
  const [sp] = useSearchParams();
  const focus = sp.get('topic');
  const [q, setQ] = useState('');
  const terms = useMemo(() => searchTerms(q), [q]);
  const proofs = useMemo(() => cat.visibleFacets(st.mode).filter((f) => f.kind === 'proof'), [cat, st.mode]);
  const results = useMemo(() => {
    if (!terms.length) return proofs;
    return searchEntries(proofs.map((facet) => ({
      item: facet,
      title: facet.unit.title,
      topic: facet.topic.title,
      text: [
        facet.unit.statement?.text ?? '',
        facet.unit.proof!.idea,
        ...cat.proofPlan(facet.unit).flatMap((step) => [step.lemma ?? '', step.title, step.body]),
      ],
    })), terms);
  }, [cat, proofs, terms]);
  const topics = terms.length ? [...new Set(results.map((facet) => facet.topic))] : cat.visibleTopics(st.mode);

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`topic-${focus}`);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('flash');
    const t = setTimeout(() => el.classList.remove('flash'), 1600);
    return () => clearTimeout(t);
  }, [focus]);

  return (
    <div className="page page-narrow">
      <h1>Доказательства</h1>
      <p className="muted">
        {cat.exam.gre ? 'В письменной части объясни, почему выбранный метод работает.' : proofRule(cat.exam.mock)}{' '}
        Тренируй по шагам: вспомни шаг → открой → сравни.
      </p>
      <SearchBox label="Поиск по доказательствам" placeholder="Поиск по теоремам и шагам доказательств…" value={q} onChange={setQ} />
      {terms.length > 0 && (
        <p role="status" className="muted small">
          {results.length ? `Найдено: ${count(results.length, 'доказательство', 'доказательства', 'доказательств')}` : 'Ничего не найдено'}
        </p>
      )}
      {topics.map((t) => {
        const ps = results.filter((p) => p.topic.id === t.id);
        if (!ps.length) return null;
        return (
          <section key={t.id} id={`topic-${t.id}`} className="proof-topic">
            <h3>{t.title}</h3>
            <ul className="plist">
              {ps.map((p) => (
                <li key={p.key}>
                  <span className="plist-title">
                    <StatusDot status={st.items[p.key]?.status ?? 'new'} /> <LevelMark level={p.level} />{' '}
                    <Link to={path(`/proofs/${p.unit.id}`)}>{p.unit.title}</Link>
                    {p.unit.aux && <> <span className="tag">лемма</span></>}
                    {listTag(cat.exam.mock, p.unit.list) && <> <span className="tag">{listTag(cat.exam.mock, p.unit.list)}</span></>}
                  </span>
                  <span className="plist-meta">
                    {count(p.unit.proof!.steps.length, 'шаг', 'шага', 'шагов')}
                    {cat.lemmaChain(p.unit).length > 0 && ` + ${count(cat.lemmaChain(p.unit).length, 'лемма', 'леммы', 'лемм')}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

type TrainMode = 'steps' | 'order' | 'full';

export function ProofPage() {
  const { id } = useParams();
  const st = useProgress();
  const cat = useCat();
  const path = usePath();
  const found = cat.unitById.get(id ?? '');
  const [mode, setMode] = useState<TrainMode>('steps');
  if (!found || !found.unit.proof) return <div className="page">Доказательство не найдено. <Link to={path('/proofs')}>К списку доказательств</Link></div>;
  const { unit, topic } = found;
  const key = `${unit.id}:proof`;

  const all = cat.visibleFacets(st.mode).filter((f) => f.kind === 'proof');
  const i = all.findIndex((f) => f.unit.id === unit.id);
  const nextProof = all.length > 0 ? all[(i + 1) % all.length] : undefined;

  return (
    <div className="page page-narrow">
      <div className="crumbs">
        <Link to={path('/proofs')}>Доказательства</Link> / {topic.title}
      </div>
      <h1>
        <LevelMark level={unit.proof!.level} /> {unit.title}
      </h1>
      <div className="tabs">
        <button className={mode === 'steps' ? 'on' : ''} onClick={() => setMode('steps')}>
          По шагам
        </button>
        <button className={mode === 'order' ? 'on' : ''} onClick={() => setMode('order')}>
          Расставь шаги
        </button>
        <button className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>
          Целиком
        </button>
      </div>

      {mode === 'steps' && <StepsMode key={unit.id} unitId={unit.id} />}
      {mode === 'order' && <OrderMode key={unit.id} unitId={unit.id} />}
      {mode === 'full' && <FacetBody unit={unit} kind="proof" />}

      <UsesLinks unit={unit} />
      <div className="panel">
        <div className="small muted">
          Как ты знаешь это доказательство?{' '}
          <span className="nowrap">
            Сейчас: <StatusDot status={st.items[key]?.status ?? 'new'} />
          </span>
        </div>
        <Grade itemKey={key} current={st.items[key]?.status} />
      </div>
      {nextProof && nextProof.unit.id !== unit.id && (
        <p>
          <Link to={path(`/proofs/${nextProof.unit.id}`)}>Следующее: {nextProof.unit.title}{'\u00a0'}→</Link>
        </p>
      )}
    </div>
  );
}

function StepsMode({ unitId }: { unitId: string }) {
  const cat = useCat();
  const { unit } = cat.unitById.get(unitId)!;
  const p = unit.proof!;
  const plan = cat.proofPlan(unit);
  const lemmas = cat.lemmaChain(unit);
  // Отдельные 0,5 за формулировку — только в билете, где доказательство оценивается как «0,5 + 2».
  const { mock } = cat.exam;
  const stmtPoints = mock.kind === 'ticket' && !mock.layout?.proofPoints && !mock.layout?.proofLists ? ' (0,5 балла)' : '';
  const [stmtOpen, setStmtOpen] = useState(false);
  const [ideaOpen, setIdeaOpen] = useState(false);
  const [shown, setShown] = useState(0);
  const [titlesOnly, setTitlesOnly] = useState(false);

  return (
    <div className="trainer">
      {unit.statement && (
        <div className="block">
          <div className="label">1. Сформулируй теорему{stmtPoints}</div>
          {stmtOpen ? <Md text={unit.statement.text} /> : <button onClick={() => setStmtOpen(true)}>Показать формулировку</button>}
        </div>
      )}
      <div className="block">
        <div className="label">2. Идея одной фразой</div>
        {ideaOpen ? <Md text={p.idea} /> : <button onClick={() => setIdeaOpen(true)}>Показать идею</button>}
      </div>
      <div className="block">
        {lemmas.length > 0 && (
          <p className="small">
            Сначала шаги {lemmas.length === 1 ? 'леммы' : 'лемм'}: {lemmas.map((l) => `«${l.title}»`).join(', ')} — их тоже надо доказать в ответе.
          </p>
        )}
        <div className="label">
          3. Шаги ({shown}/{plan.length}){' '}
          <label className="chk small">
            <input type="checkbox" checked={titlesOnly} onChange={(e) => setTitlesOnly(e.target.checked)} /> только названия
          </label>
        </div>
        <ol className="steps">
          {plan.slice(0, shown).map((s, i) => (
            <li key={i}>
              {s.lemma && <span className="step-lemma">{lemmaLabel(s.lemma)}</span>}
              <div className="step-title">
                <Md text={s.title} inline />
              </div>
              {!titlesOnly && <Md text={s.body} />}
            </li>
          ))}
          {shown < plan.length && <li className="step-hidden">Вспомни, что дальше…</li>}
        </ol>
        {shown < plan.length ? (
          <div className="row">
            <button className="primary" onClick={() => setShown(shown + 1)}>
              Открыть шаг {shown + 1}
            </button>
            <button onClick={() => setShown(plan.length)}>Открыть все</button>
          </div>
        ) : (
          <button onClick={() => setShown(0)}>Скрыть шаги и начать заново</button>
        )}
      </div>
    </div>
  );
}

function OrderMode({ unitId }: { unitId: string }) {
  const cat = useCat();
  const { unit } = cat.unitById.get(unitId)!;
  const steps = useMemo(() => cat.proofPlan(unit), [cat, unit]);
  const [round, setRound] = useState(0);
  const order = useMemo(() => shuffle(steps.map((_, i) => i)), [steps, round]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [wrong, setWrong] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const wrongTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    return () => clearTimeout(wrongTimer.current);
  }, []);

  const click = (i: number) => {
    if (i === placed.length) {
      clearTimeout(wrongTimer.current);
      setPlaced([...placed, i]);
      setWrong(null);
    } else {
      clearTimeout(wrongTimer.current);
      setWrong(null);
      requestAnimationFrame(() => {
        setWrong(i);
        wrongTimer.current = setTimeout(() => setWrong(null), 500);
      });
      setMistakes((m) => m + 1);
    }
  };
  const done = placed.length === steps.length;

  return (
    <div className="trainer">
      <p className="muted small">Нажимай названия шагов в правильном порядке.</p>
      <ol className="steps">
        {placed.map((i) => (
          <li key={i}>
            {steps[i].lemma && <span className="step-lemma">{lemmaLabel(steps[i].lemma!)}</span>}
            <div className="step-title">
              <Md text={steps[i].title} inline />
            </div>
          </li>
        ))}
      </ol>
      {!done ? (
        <div className="chips">
          {order
            .filter((i) => !placed.includes(i))
            .map((i) => (
              <button key={i} className={`chip ${wrong === i ? 'chip-wrong' : ''}`} onClick={() => click(i)}>
                {steps[i].lemma && <span className="step-lemma">лемма</span>}
                <Md text={steps[i].title} inline />
              </button>
            ))}
        </div>
      ) : (
        <div className="ok">
          Готово! Ошибок: {mistakes}.{' '}
          <button
            onClick={() => {
              clearTimeout(wrongTimer.current);
              setPlaced([]);
              setWrong(null);
              setMistakes(0);
              setRound((r) => r + 1);
            }}
          >
            Ещё раз
          </button>
        </div>
      )}
    </div>
  );
}

function lemmaLabel(title: string) {
  return /^лемма/i.test(title) ? title : `Лемма: ${title}`;
}

/** Метка списка вопросов («лёгкий», «содержательный»), если билет берёт теоремы из нескольких списков. */
function listTag(mock: MockSpec, list: string | undefined): string | undefined {
  if (mock.kind !== 'ticket' || !list) return undefined;
  return mock.layout?.proofLists?.find((l) => l.id === list)?.tag;
}

/** Сколько дают за доказательство в билете — по конфигу пробника. */
function proofRule(mock: MockSpec): ReactNode {
  if (mock.kind === "oral") return null;
  if (mock.kind === 'test') return 'На контрольной надо объяснять, почему ответ верен, — а для этого нужно понимать, почему верны теоремы.';
  const lists = mock.layout?.proofLists;
  if (lists) {
    const parts = lists.map((l) => `${count(l.count, 'вопрос', 'вопроса', 'вопросов')} с меткой «${l.tag}»`);
    const pts = [...new Set(lists.map((l) => fmt(l.points)))].join(' / ');
    return `В билете ${parts.join(' и ')}, по ${pts} балла за формулировку вместе с доказательством.`;
  }
  const points = mock.layout?.proofPoints;
  if (points) {
    const sorted = [...points].sort((a, b) => a - b).map(fmt);
    return `В билете ${count(points.length, 'теорема', 'теоремы', 'теорем')}: ${sorted.slice(0, -1).join(', ')} и ${sorted[sorted.length - 1]} балла — за формулировку вместе с доказательством.`;
  }
  if (mock.layout) return 'В билете за доказательство дают 0,5 за формулировку + 2 балла.';
  return (
    <>
      В билете за доказательство дают 0,5 за формулировку + 2 балла (<Star scale="black" />: + 3).
    </>
  );
}
