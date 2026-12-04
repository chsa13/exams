import { useEffect, useRef, useState } from 'react';
import { makeQuestion, POINT_LABEL, randomProblem, VALUE_LABEL, type PointType, type ValueType } from '../engine/quant';
import { Md } from '../ui/Md';
import { revealTop } from '../ui/scroll';
import { MultiSeg } from '../ui/MultiSeg';

const POINTS = Object.keys(POINT_LABEL) as PointType[];
const VALUES = Object.keys(VALUE_LABEL) as ValueType[];

export function QuantPage() {
  const [points, setPoints] = useState<PointType[]>(POINTS);
  const [values, setValues] = useState<ValueType[]>(VALUES);
  const [neg, setNeg] = useState(true);
  const [choice, setChoice] = useState(true);
  const [q, setQ] = useState(() => makeQuestion(randomProblem(POINTS, VALUES, true)));
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState({ ok: 0, all: 0 });

  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    revealTop(cardRef.current);
  }, [q]);

  const nextWith = (pts = points, vals = values, allowNeg = neg) => {
    setQ(makeQuestion(randomProblem(pts, vals, allowNeg)));
    setPicked(null);
    setOpen(false);
  };

  const next = () => nextWith();

  const updatePoints = (pts: PointType[]) => {
    setPoints(pts);
    if ((picked === null && !open) || !pts.includes(q.problem.point)) nextWith(pts, values, neg);
  };
  const updateValues = (vals: ValueType[]) => {
    setValues(vals);
    if ((picked === null && !open) || !vals.includes(q.problem.value)) nextWith(points, vals, neg);
  };
  const updateNeg = (allowNeg: boolean) => {
    setNeg(allowNeg);
    if ((picked === null && !open) || (!allowNeg && q.problem.negate)) nextWith(points, values, allowNeg);
  };

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    setStats((s) => ({ ok: s.ok + (i === q.correct ? 1 : 0), all: s.all + 1 }));
  };

  // Горячие клавиши: 1–4 выбирают вариант, пробел / Enter открывают ответ или переходят к следующему примеру.
  const viaTab = useRef(false);
  const actionsRef = useRef({ choice, picked, open, count: q.options.length, pick, next, reveal: () => setOpen(true) });
  actionsRef.current = { choice, picked, open, count: q.options.length, pick, next, reveal: () => setOpen(true) };
  useEffect(() => {
    const onPointer = () => {
      viaTab.current = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        viaTab.current = true;
        return;
      }
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const a = actionsRef.current;
      if (a.choice && a.picked === null && e.key >= '1' && e.key <= String(a.count)) {
        a.pick(Number(e.key) - 1);
        return;
      }
      const space = e.key === ' ' || e.code === 'Space';
      if (!space && e.key !== 'Enter') return;
      const canAct = a.picked !== null || a.open || !a.choice;
      if (!canAct) return;
      const el = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>('a, button, input, summary') : null;
      if (el && viaTab.current && (!space || el.tagName !== 'A')) return;
      el?.blur();
      e.preventDefault();
      if (a.picked !== null || a.open) a.next();
      else if (!a.choice) a.reveal();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  return (
    <div className="page page-narrow">
      <h1>Тренажёр кванторов</h1>
      <Md
        className="muted"
        text={
          'Задача №11 демо-билета — «Сформулируй в кванторах и неравенствах». Здесь все комбинации: тип точки × тип предела × отрицание. ' +
          'Обозначения как в лонгриде 14: $\\varepsilon$ для значения, $\\delta$ для аргумента.'
        }
      />
      <details className="panel">
        <summary>Настройки</summary>
        <div className="filters">
          <b className="small">Куда стремится аргумент:</b>
          <MultiSeg items={POINTS} value={points} onChange={updatePoints} label="Куда стремится аргумент">
            {(p) => POINT_LABEL[p]}
          </MultiSeg>
        </div>
        <div className="filters">
          <b className="small">Значение предела:</b>
          <MultiSeg items={VALUES} value={values} onChange={updateValues} label="Значение предела">
            {(v) => VALUE_LABEL[v]}
          </MultiSeg>
        </div>
        <div className="filters">
          <label className="chk">
            <input type="checkbox" checked={neg} onChange={(e) => updateNeg(e.target.checked)} /> Отрицания (≠)
          </label>
          <label className="chk">
            <input type="checkbox" checked={choice} onChange={(e) => setChoice(e.target.checked)} /> Режим выбора из вариантов
          </label>
        </div>
      </details>

      <div className="card" ref={cardRef}>
        <div className="card-meta">
          <span className="muted">Сформулируй в кванторах и неравенствах:</span>
          {stats.all > 0 && (
            <span>
              верно {stats.ok}/{stats.all}
            </span>
          )}
        </div>
        <div className="quant-prompt">
          <Md text={`$$${q.prompt}$$`} />
        </div>

        {choice ? (
          <div className="options">
            {q.options.map((o, i) => (
              <button
                key={i}
                className={`option ${picked === null ? '' : i === q.correct ? 'opt-ok' : i === picked ? 'opt-bad' : 'opt-dim'}`}
                onClick={() => pick(i)}
              >
                <kbd>{i + 1}</kbd>
                <Md text={`$${o}$`} inline />
              </button>
            ))}
          </div>
        ) : open ? (
          <div className="answer">
            <Md text={`$$${q.answer}$$`} />
          </div>
        ) : (
          <button className="reveal" onClick={() => setOpen(true)}>
            Запиши на бумаге и проверь <kbd>пробел</kbd>
          </button>
        )}

        {(picked !== null || open) && (
          <div className="row">
            {picked !== null && picked !== q.correct && <span className="bad small">Сравни с верным вариантом — где отличие?</span>}
            <button className="primary" onClick={next}>
              Следующая → <kbd>пробел</kbd>
            </button>
          </div>
        )}
      </div>

      <section className="panel small">
        <h3>Шпаргалка</h3>
        <Md
          text={`| Что | Условие |
|---|---|
| $x\\to a$ | $0<\\lvert x-a\\rvert<\\delta$ |
| $x\\to a+0$ | $0<x-a<\\delta$ |
| $x\\to a-0$ | $-\\delta<x-a<0$ |
| $x\\to+\\infty$ / $-\\infty$ / $\\infty$ | $x>\\delta$ / $x<-\\delta$ / $\\lvert x\\rvert>\\delta$ |
| $f\\to A$ | $\\lvert f(x)-A\\rvert<\\varepsilon$ |
| $f\\to+\\infty$ / $-\\infty$ / $\\infty$ | $f(x)>\\varepsilon$ / $f(x)<-\\varepsilon$ / $\\lvert f(x)\\rvert>\\varepsilon$ |

**Отрицание:** $\\forall\\varepsilon\\,\\exists\\delta\\,\\forall x\\ (P\\Rightarrow Q)$ превращается в $\\exists\\varepsilon\\,\\forall\\delta\\,\\exists x:\\ P\\wedge\\overline Q$.`}
        />
      </section>
    </div>
  );
}
