import { useNow, clock } from '../ui/clock';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { KIND_LABEL, TASK_TYPE_LABEL, type TicketLayout } from '../content/schema';
import { taskKey, type Catalog } from '../engine/catalog';
import { gateFailed, generateMock, scoringOf, theoryPassed, totals, type SavedQuestion, type Scoring, type Section, type TicketQuestion } from '../engine/ticket';
import { trackEvent } from '../analytics';
import { useCat, usePath } from '../exam';
import { storageKey, useProgress, useStore, type MockResult, type Mode, type Status } from '../store/progress';
import { FacetBody } from '../ui/FacetView';
import { ScaleMark, Star, StatusDot } from '../ui/LevelSwitch';
import { TaskAnswer, TaskText } from '../ui/TaskAnswer';
import { VariantSelect } from '../ui/VariantSelect';
import { GreReview, GreTest } from './GrePage';
import { gradeGre, questionsOf, startGre, type GreRun } from '../engine/gre';
import { fmt } from './HomePage';
import { count } from '../plural';

type Stage = 'intro' | 'prep' | 'answer' | 'result';

interface Saved {
  mode: Mode;
  stage: Stage;
  started: number;
  greDate?: number;
  answerStarted: number;
  minutes?: number;
  scores: Record<string, number>;
  qs: SavedQuestion[];
}

const pack = (qs: TicketQuestion[]): SavedQuestion[] => qs.map(({ facet, task, ...rest }) => ({ ...rest, facetKey: facet?.key, taskId: task?.id }));
const unpack = (cat: Catalog, qs: SavedQuestion[]): TicketQuestion[] =>
  qs.map((q) => ({
    ...q,
    facet: q.facetKey ? cat.facetByKey.get(q.facetKey) : undefined,
    task: q.taskId ? cat.tasks.find((t) => t.id === q.taskId) : undefined,
  }));

function restore(cat: Catalog): { s: Saved; qs: TicketQuestion[] } | null {
  try {
    const raw = localStorage.getItem(storageKey(cat.exam.id, 'mock'));
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    const qs = unpack(cat, s.qs);
    if (qs.some((q) => !q.facet && !q.task)) return null;
    return { s, qs };
  } catch {
    return null;
  }
}

function persist(examId: string, s: Saved | null) {
  try {
    const key = storageKey(examId, 'mock');
    if (s) localStorage.setItem(key, JSON.stringify(s));
    else localStorage.removeItem(key);
  } catch {
    /* не критично */
  }
}

const SECTIONS: Section[] = ['Определения', 'Формулировки', 'Доказательства', 'Задачи'];

export function MockPage() {
  const cat = useCat();
  const { exam } = cat;
  const spec = exam.mock;
  const oral = spec.kind === 'oral';
  const tasksOnly = spec.kind !== 'ticket';
  const clockLabel = oral ? 'Устный ответ' : exam.gre ? 'Письменная часть' : tasksOnly ? 'Контрольная' : 'Подготовка';
  // Время на работу и на ответ (у контрольной проверка без таймера).
  const restored = useMemo(() => restore(cat), [cat]);
  const [variant, setVariant] = useState('');
  const [minutes, setMinutes] = useState(restored?.s.minutes ?? (spec.kind === 'ticket' ? spec.prepMin : spec.minutes));
  const ANSWER_MIN = spec.kind === 'ticket' ? spec.answerMin : null;
  const rules = scoringOf(cat);
  const path = usePath();
  const store = useStore();
  const st = useProgress();
  const [sp, setSp] = useSearchParams();
  const choice = sp.get('part');
  const part = choice === 'gre' || choice === 'written' ? choice : 'both';
  const navigation = useNavigationType();
  const [stage, setStage] = useState<Stage>(() => {
    const savedStage = restored?.s.stage ?? 'intro';
    return navigation === 'PUSH' && savedStage === 'result' ? 'intro' : savedStage;
  });
  const [qs, setQs] = useState<TicketQuestion[]>(restored?.qs ?? []);
  const [mode, setModeLocal] = useState<Mode>(restored?.s.mode ?? st.mode);
  const [greDate, setGreDate] = useState(restored?.s.greDate);
  const [started, setStarted] = useState(restored?.s.started ?? 0);
  const [answerStarted, setAnswerStarted] = useState(restored?.s.answerStarted ?? 0);
  const [scores, setScores] = useState<Record<string, number>>(restored?.s.scores ?? {});
  const [confirmAbort, setConfirmAbort] = useState(false);
  const now = useNow(stage === 'prep' || (stage === 'answer' && ANSWER_MIN !== null), stage);
  // `?attempt=<дата>` — разбор прошлого пробного варианта из истории.
  const attempt = st.mocks.find((m) => String(m.date) === sp.get('attempt') && m.qs?.length);

  // Этапы билета сменяются без смены адреса: каждый новый этап открываем сверху.
  // Кнопка «История попыток» на результате ведёт к вступлению и сразу к таблице попыток.
  const toHistory = useRef(false);
  useEffect(() => {
    setConfirmAbort(false);
    const history = toHistory.current && stage === 'intro' ? document.getElementById('mock-history') : null;
    toHistory.current = false;
    if (history) history.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
  }, [stage]);

  // Нажатие на вкладку пробного варианта с экрана результата (адрес тот же, меняется только location.key) —
  // назад к вступлению с историей. Идущую попытку вкладка не сбрасывает. При открытии страницы результат остаётся.
  const { key: locationKey } = useLocation();
  const firstKey = useRef(locationKey);
  useEffect(() => {
    if (locationKey !== firstKey.current) setStage((s) => (s === 'result' ? 'intro' : s));
  }, [locationKey]);

  useEffect(() => {
    if (stage === 'intro') {
      persist(exam.id, null);
      return;
    }
    persist(exam.id, {
      mode,
      stage,
      started,
      greDate,
      answerStarted,
      minutes,
      scores,
      qs: pack(qs),
    });
  }, [exam.id, stage, qs, mode, started, greDate, answerStarted, minutes, scores]);

  const startWritten = (previous?: GreRun, time = Date.now()) => {
    setModeLocal(st.mode);
    setGreDate(previous?.finishedAt);
    setQs(generateMock(cat, st.mode, previous?.variant ?? variant));
    trackEvent('mock-start', { exam: exam.id });
    setScores({});
    setStarted(time);
    setStage('prep');
    if (previous) store.setGreRun();
  };
  const start = () => {
    if (exam.gre && part !== 'written') {
      store.setGreRun({ ...startGre(exam.gre, 'full', st, Date.now()), combined: part === 'both', variant });
      window.scrollTo(0, 0);
    } else startWritten();
  };

  const toAnswer = () => {
    setAnswerStarted(Date.now());
    setStage('answer');
  };

  const finish = () => {
    const t = totals(qs, scores, rules);
    store.addMock({ date: Date.now(), greDate, mode, ...t, qs: pack(qs), scores });
    trackEvent('mock-finish', { exam: exam.id, percent: t.redMax ? Math.round((t.red / t.redMax) * 100) : 0 });
    // Переносим результат в прогресс: ≥90% — знаю, ≥40% — частично, иначе не знаю.
    // Если допуск по теории не сдан, доказательства не засчитываются и не портят прогресс.
    const locked = gateFailed(qs, scores, rules);
    const verdict = (got: number, max: number) => (got >= 0.9 * max ? 'known' : got >= 0.4 * max ? 'shaky' : 'weak');
    for (const q of qs) {
      if (locked && q.section === 'Доказательства') continue;
      const got = (i: number) => scores[`${q.n}:${i}`] ?? 0;
      if (q.task) store.mark(taskKey(q.task), verdict(got(0), q.parts[0].max));
      else if (q.facet) {
        if (q.facet.kind === 'proof') {
          // Доказательство бывает двумя пунктами (формулировка + доказательство) или одним.
          const last = q.parts.length - 1;
          if (cat.facetByKey.has(`${q.facet.unit.id}:statement`)) store.mark(`${q.facet.unit.id}:statement`, verdict(got(0), q.parts[0].max));
          store.mark(q.facet.key, verdict(got(last), q.parts[last].max));
        } else store.mark(q.facet.key, verdict(got(0), q.parts[0].max));
      }
    }
    setStage('result');
  };

  if (attempt) return <AttemptPage key={attempt.date} m={attempt} rules={rules} />;

  const run = st.greRun;
  const validRun = exam.gre && run && questionsOf(exam.gre, run);
  if (exam.gre) {
    const past = st.greHistory?.find(r => String(r.finishedAt) === sp.get('greAttempt'));
    if (past && questionsOf(exam.gre, past)) return <GreReview run={past} />;
    if (stage === 'intro' && validRun && run.deadline) {
      if (!run.finished) return <GreTest run={run} />;
      if (run.combined) return <GreBreak run={run} start={startWritten} />;
    }
  }

  if (stage === 'intro' && oral) {
    return (
      <div className="page page-narrow">
        <h1>{spec.title}</h1>
        <p>Проговори решение каждой задачи вслух. Выбери готовый билет или получи по одной случайной задаче из каждой темы. После ответа открой разбор и поставь себе баллы.</p>
        <table className="tbl">
          <thead><tr><th>Тема</th><th>Баллы</th></tr></thead>
          <tbody>{spec.slots.map((slot) => (
            <tr key={slot.label}><td>{slot.label}</td><td>{slot.points}</td></tr>
          ))}</tbody>
        </table>
        <p>Для зачёта нужно набрать минимум 3,5 из 8 и объяснить хотя бы одну ключевую идею в каждой задаче. <Link to={path('/how')}>Как получить 9 или 10</Link></p>
        <div className="oral-options">
          <label>Билет
            <VariantSelect value={variant} onChange={setVariant} empty="Случайные задачи" />
          </label>
          <label>Таймер
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              <option value={spec.minutes}>{spec.minutes} минут на разбор</option>
              <option value={spec.slotMinutes}>{spec.slotMinutes} минут на весь слот</option>
            </select>
          </label>
        </div>
        <div className="row">
          <button className="primary big-btn" onClick={start}>Начать</button>
          <Link to={path('/tasks')}>Тренироваться без таймера</Link>
        </div>
        <MockHistory />
      </div>
    );
  }

  if (stage === 'intro' && spec.kind === 'test') {
    const slotPoints = spec.slots.every((s) => s.points !== undefined);
    const composition = (
      <table className="tbl">
        <thead>
          <tr>
            <th>№</th>
            <th>{exam.gre ? 'Группа задач' : 'Что будет'}</th>
            {slotPoints && <th>Баллы</th>}
          </tr>
        </thead>
        <tbody>
          {spec.slots.map((s, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{s.label}</td>
              {slotPoints && <td>{fmt(s.points!)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    );
    return (
      <div className="page page-narrow">
        <h1>{spec.title}</h1>
        {exam.gre && <>
          <div className="seg bank-status" role="group" aria-label="Часть экзамена">
            {[['both', 'Весь экзамен'], ['gre', 'GRE'], ['written', 'Письменная часть']].map(([value, name]) => (
              <button key={value} className={part === value ? 'on' : ''} aria-pressed={part === value}
                onClick={() => setSp({ part: value }, { replace: true })}>{name}</button>
            ))}
          </div>
          {part !== 'written' && <p><b>GRE — 60 минут.</b> Выбери один ответ в каждом из 15 вопросов. До сдачи ответы можно менять. Таймер идёт и после ухода со страницы. Пропуски попадут в ошибки.</p>}
          {part === 'both' && <p><b>Перерыв — 60 минут.</b> Можно пропустить. После перерыва автоматически начнётся письменная часть.</p>}
          {part !== 'gre' && <>
            <p><b>Письменная часть — {spec.minutes} минут.</b> Реши {count(spec.slots.length, 'задачу', 'задачи', 'задач')} на бумаге, обоснуй каждый переход и оцени решение по разбору.</p>
            <details className="panel">
              <summary>Состав письменной части</summary>
              <p>По одной случайной задаче из каждой группы.</p>
              {composition}
            </details>
            <div className="row">
              Источник задач
              <VariantSelect label="Источник задач" value={variant} onChange={setVariant} empty="Все задачи" />
            </div>
          </>}
          <p className="small muted">Количество заданий и баллы выбраны для тренировки. <Link to={path('/how')}>Правила экзамена →</Link></p>
        </>}
        {!exam.gre && <>
          <p>Контрольная собирается случайно из банка задач: по одной задаче на каждую позицию. {exam.format}.</p>
          {composition}
          <ScoringNote rules={rules} />
          <ol>
            <li><b>Работа — {spec.minutes} минут.</b> Решай на бумаге, без материалов и калькулятора, с обоснованиями.</li>
            <li><b>Проверка.</b> Открывай решение по каждой задаче и честно ставь себе баллы: за ответ без объяснения «почему» — не больше половины.</li>
            <li>Результат сохранится, а задачи получат статус в прогрессе.</li>
          </ol>
        </>}
        {validRun && !run.finished && part !== 'written' ? (
          <p>Осталась незаконченная тренировка GRE. <Link to={path('/gre?mode=practice')}>Завершить или прервать →</Link></p>
        ) : (
          <button className="primary big-btn" onClick={start}>
            {!exam.gre ? 'Начать' : part === 'gre' ? 'Начать GRE' : part === 'written' ? 'Начать письменную часть' : 'Начать весь экзамен'}
          </button>
        )}
        <MockHistory />
      </div>
    );
  }

  if (stage === 'intro') {
    return (
      <div className="page page-narrow">
        <h1>{spec.title}</h1>
        <p>
          {spec.kind === 'ticket' && spec.layout ? 'Билет собирается случайно из вопросов списка.' : 'Билет собирается случайно по структуре демо-версии.'}
          {exam.levels && (
            <>
              {' '}
              Сейчас уровень: <b>{st.mode === 'basic' ? 'основной' : 'продвинутый'}</b>.
            </>
          )}
        </p>
        <table className="tbl">
          <thead>
            <tr>
              <th>Блок</th>
              <th>Вопросов</th>
              <th>Баллы</th>
            </tr>
          </thead>
          <tbody>
            {ticketBlocks(spec.kind === 'ticket' ? spec.layout : undefined, st.mode).map(([block, count, points]) => (
              <tr key={block}>
                <td>{block}</td>
                <td>{count}</td>
                <td>{points}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ScoringNote rules={rules} />
        <ol>
          <li>
            <b>Подготовка — {minutes} минут.</b> Пиши ответы на бумаге, без материалов, как на коллоквиуме.
          </li>
          <li>
            <b>Ответ — {ANSWER_MIN} минут.</b> Открывай эталон по каждому вопросу, сравнивай и честно ставь себе баллы.
          </li>
          <li>Результат сохранится, а вопросы получат статус в прогрессе.</li>
        </ol>
        <button className="primary big-btn" onClick={start}>
          Начать
        </button>
        <MockHistory />
      </div>
    );
  }

  const abortControl = confirmAbort ? (
    <div className="settings-confirm">
      <p className="small">Прервать? Результат не сохранится.</p>
      <div className="row">
        <button className="danger-solid" onClick={() => setStage('intro')}>
          Прервать
        </button>
        <button onClick={() => setConfirmAbort(false)}>Отмена</button>
      </div>
    </div>
  ) : (
    <button onClick={() => setConfirmAbort(true)}>Прервать</button>
  );

  if (stage === 'prep') {
    const left = started + minutes * 60_000 - now;
    return (
      <div className="page page-side side-right">
        <aside className="side mock-side" aria-label="Время и вопросы">
          <MockClock label={clockLabel} left={left} warn />
          <p className="small muted">
            {count(qs.length, tasksOnly ? 'задача' : 'вопрос', tasksOnly ? 'задачи' : 'вопроса', tasksOnly ? 'задач' : 'вопросов')}, {fmt(totals(qs, {}, rules).redMax)} б.
          </p>
          <QuestionMap qs={qs} />
          <button className="primary" onClick={toAnswer}>
            {oral ? 'Проверить ответы →' : tasksOnly ? 'Сдать и проверить →' : 'Перейти к ответу →'}
          </button>
          {abortControl}
        </aside>
        <div className="side-main">
          <div className={`timer mock-bar ${left <= 0 ? 'timer-over' : left < 5 * 60_000 ? 'timer-warn' : ''}`}>
            {clockLabel}: {left <= 0 ? 'время вышло' : clock(left)}
          </div>
          <TicketList qs={qs} />
          <div className="row mock-bar">
            <button className="primary" onClick={toAnswer}>
              {oral ? 'Проверить ответы →' : tasksOnly ? 'Сдать и проверить →' : 'Перейти к ответу →'}
            </button>
            {abortControl}
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'answer') {
    const incomplete = (oral || exam.gre) && qs.some((q) => scores[`${q.n}:0`] === undefined);
    const left = ANSWER_MIN === null ? 0 : answerStarted + ANSWER_MIN * 60_000 - now;
    const t = totals(qs, scores, rules);
    return (
      <div className="page page-side side-right">
        <aside className="side mock-side" aria-label="Время и баллы">
          {ANSWER_MIN === null ? <div className="mock-clock mock-clock-check">Проверка</div> : <MockClock label="Ответ" left={left} />}
          <div className="mock-score">
            <span className="mock-score-num">
              {fmt(t.red)} / {fmt(t.redMax)}
            </span>
            <span className="small muted">{exam.levels ? <><Star scale="red" /> основной уровень</> : 'баллов'}</span>
            {mode === 'all' && exam.levels && (
              <>
                <span className="mock-score-num">
                  {fmt(t.black)} / {fmt(t.blackMax)}
                </span>
                <span className="small muted"><Star scale="black" /> продвинутый уровень</span>
              </>
            )}
          </div>
          <p className="small muted">
            Оценено: {qs.filter((q) => q.parts.every((_, i) => scores[`${q.n}:${i}`] !== undefined)).length} из {qs.length}
          </p>
          <QuestionMap qs={qs} scores={scores} />
          <GateStatus qs={qs} scores={scores} rules={rules} />
          <button className="primary" disabled={incomplete} onClick={finish}>
            Завершить и сохранить
          </button>
          {(oral || exam.gre) && abortControl}
        </aside>
        <div className="side-main">
        <div className={`timer mock-bar ${left <= 0 && ANSWER_MIN !== null ? 'timer-over' : ''}`}>
          <span>{ANSWER_MIN === null ? 'Проверка' : `Ответ: ${left <= 0 ? 'время вышло' : clock(left)}`}</span>
          <span className="timer-score">
            <span>
              {exam.levels ? <><Star scale="red" />{' '}</> : exam.star && <><Star scale={exam.star} />{' '}</>}
              {fmt(t.red)}/{fmt(t.redMax)}
            </span>
            {mode === 'all' && exam.levels && (
              <span>
                <Star scale="black" /> {fmt(t.black)}/{fmt(t.blackMax)}
              </span>
            )}
          </span>
        </div>
        <p className="muted small">
          {oral
            ? 'Сравни ход рассуждений с разбором. Оцени каждое задание целиком от нуля до максимума. Уточняющие вопросы помогут проверить себя.'
            : tasksOnly
            ? 'Открывай решение и отмечай, сколько баллов поставил бы себе проверяющий. Ответ без обоснования — не больше половины.'
            : 'Открывай эталон и отмечай, сколько баллов поставил бы себе экзаменатор.'}
        </p>
        <div className="mock-bar">
          <GateStatus qs={qs} scores={scores} rules={rules} />
        </div>
        {SECTIONS.map((sec) => {
          const list = qs.filter((q) => q.section === sec);
          if (!list.length) return null;
          return (
            <section key={sec}>
              <h2>{sec}</h2>
              {list.map((q) => (
                <AnswerQuestion
                  key={q.n}
                  q={q}
                  scores={scores}
                  setScore={(k, v) => setScores((s) => ({ ...s, [k]: v }))}
                />
              ))}
            </section>
          );
        })}
        {incomplete && <p className="small muted">Для сохранения оцени все задания.</p>}
        <button className="primary big-btn" disabled={incomplete} onClick={finish}>
          Завершить и сохранить
        </button>
        {(oral || exam.gre) && <div className="mock-bar">{abortControl}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="page page-narrow">
      {/* Как в разборе из истории: ссылка наверху ведёт к началу пробного варианта, где история попыток. */}
      <p className="small">
        <Link to={path('/mock')}>← {spec.title}</Link>
      </p>
      <h1>{exam.gre ? 'Результат письменной части' : 'Результат'}</h1>
      {greDate != null && <GreScore date={greDate} />}
      <ResultSummary qs={qs} scores={scores} rules={rules} mode={mode} />
      <div className="row">
        <button className="primary" onClick={oral || exam.gre ? () => setStage('intro') : start}>
          {oral ? 'Выбрать билет' : exam.gre ? 'Новый вариант' : tasksOnly ? 'Решить новую КР' : 'Решить новый билет'}
        </button>
        <button
          onClick={() => {
            toHistory.current = true;
            setStage('intro');
          }}
        >
          История попыток
        </button>
        {tasksOnly ? (
          <Link className="btn" to={path('/tasks')}>
            К банку задач
          </Link>
        ) : (
          <Link className="btn" to={path('/cards?status=weak,shaky')}>
            Повторить слабое
          </Link>
        )}
      </div>
      <MockReview key={started} qs={qs} scores={scores} rules={rules} />
    </div>
  );
}

/** Баллы попытки и допуск. */
function ResultSummary({ qs, scores, rules, mode }: { qs: TicketQuestion[]; scores: Record<string, number>; rules: Scoring; mode: Mode }) {
  const { exam } = useCat();
  const t = totals(qs, scores, rules);
  return (
    <>
      <div className="hero-stats">
        <div className="stat">
          <div className="stat-num">
            {fmt(t.red)} / {fmt(t.redMax)}
          </div>
          <div className="stat-label">{exam.levels ? <><Star scale="red" /> основной уровень</> : 'баллов'}</div>
        </div>
        {mode === 'all' && exam.levels && (
          <div className="stat">
            <div className="stat-num">
              {fmt(t.black)} / {fmt(t.blackMax)}
            </div>
            <div className="stat-label"><Star scale="black" /> продвинутый уровень</div>
          </div>
        )}
      </div>
      {exam.mock.kind === 'oral' && (
        <p>{t.red === 8
          ? 'Все 8 баллов за задачи. Для 9 нужно ещё обосновать решение или предложить проверку, для 10 — сделать и то и другое.'
          : t.red < 3.5 || qs.some((q) => !scores[`${q.n}:0`])
            ? 'Цель для зачёта — минимум 3,5 балла и хотя бы одна объяснённая ключевая идея в каждой задаче.'
            : 'По сумме порог пройден. Проверь, что объяснил хотя бы одну ключевую идею в каждой задаче. Если часть основного материала упущена, оценка не выше 5.'}</p>
      )}
      <GateStatus qs={qs} scores={scores} rules={rules} />
    </>
  );
}

/** Разбор прошлой попытки из истории: те же баллы и вопросы, что были в конце. */
function AttemptPage({ m, rules }: { m: MockResult; rules: Scoring }) {
  const cat = useCat();
  const path = usePath();
  // Вопрос, которого больше нет в контенте, пропускаем: показать по нему нечего.
  const qs = unpack(cat, m.qs ?? []).filter((q) => q.facet || q.task);
  const scores = m.scores ?? {};
  return (
    <div className="page page-narrow">
      <p className="small">
        <Link to={path('/mock')}>← {cat.exam.mock.title}</Link>
      </p>
      <h1>Разбор: {when(m.date)}</h1>
      {m.greDate != null && <GreScore date={m.greDate} />}
      <ResultSummary qs={qs} scores={scores} rules={rules} mode={m.mode} />
      <MockReview qs={qs} scores={scores} rules={rules} />
    </div>
  );
}

/** Сколько набрано за вопрос: точка — как статус в прогрессе (≥90% знаю, ≥40% частично). */
function scoreStatus(got: number, max: number): Status {
  return got >= 0.9 * max ? 'known' : got >= 0.4 * max ? 'shaky' : 'weak';
}

/** Все вопросы попытки с поставленными баллами и эталоном; по умолчанию — только где потерял баллы. */
function MockReview({ qs, scores, rules }: { qs: TicketQuestion[]; scores: Record<string, number>; rules: Scoring }) {
  const locked = gateFailed(qs, scores, rules);
  const got = (q: TicketQuestion, i: number) => (locked && q.section === 'Доказательства' ? 0 : (scores[`${q.n}:${i}`] ?? 0));
  const isLost = (q: TicketQuestion) => q.parts.some((p, i) => got(q, i) < p.max);
  const lostCount = qs.filter(isLost).length;
  const [onlyLost, setOnlyLost] = useState(lostCount > 0);
  const shown = onlyLost ? qs.filter(isLost) : qs;
  return (
    <section className="review">
      <div className="review-head">
        <h2>Разбор</h2>
        <div className="seg" role="radiogroup" aria-label="Какие вопросы показать">
          <button role="radio" aria-checked={onlyLost} className={onlyLost ? 'on' : ''} onClick={() => setOnlyLost(true)}>
            Где потерял баллы <span className="seg-count">{lostCount}</span>
          </button>
          <button role="radio" aria-checked={!onlyLost} className={!onlyLost ? 'on' : ''} onClick={() => setOnlyLost(false)}>
            Все <span className="seg-count">{qs.length}</span>
          </button>
        </div>
      </div>
      {shown.length === 0 && <p className="muted">Все баллы набраны.</p>}
      {SECTIONS.map((sec) => {
        const list = shown.filter((q) => q.section === sec);
        if (!list.length) return null;
        return (
          <section key={sec}>
            <h3>{sec}</h3>
            {list.map((q) => (
              <ReviewQuestion key={q.n} q={q} got={(i) => got(q, i)} locked={locked && sec === 'Доказательства'} />
            ))}
          </section>
        );
      })}
    </section>
  );
}

/** Решение задачи или эталон ответа: одна кнопка открывает и закрывает, как в банке задач. */
function RevealButton({ open, setOpen, task }: { open: boolean; setOpen: (v: boolean) => void; task: boolean }) {
  const what = task ? 'решение' : 'эталон';
  return (
    <button aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? 'Скрыть' : 'Показать'} {what}
    </button>
  );
}

function ReviewQuestion({ q, got, locked }: { q: TicketQuestion; got: (i: number) => number; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const cat = useCat();
  const path = usePath();
  const sum = q.parts.reduce((a, _, i) => a + got(i), 0);
  const max = q.parts.reduce((a, p) => a + p.max, 0);
  return (
    <div className="tq">
      <div className="tq-head">
        <ScaleMark scales={q.scales} star={q.task?.star} />
        <span className="tq-n">{q.task && cat.exam.mock.kind !== 'ticket' ? 'Задача' : 'Вопрос'} {q.n}</span>
        {q.facet && <span className="tag">{q.label ?? KIND_LABEL[q.facet.kind]}</span>}
        {q.task?.variant && !cat.exam.gre && <span className="tag">{q.task.variant} — {q.label}</span>}
        {q.task && cat.exam.mock.kind === 'test' && <span className="tag">{TASK_TYPE_LABEL[q.task.type]}</span>}
        <span className="tq-score">
          <StatusDot status={scoreStatus(sum, max)} /> {fmt(sum)} из {fmt(max)}
        </span>
      </div>
      <div className="tq-body">{q.task ? <TaskText text={q.task.prompt} /> : <b>{questionTitle(cat, q)}</b>}</div>
      {q.parts.length > 1 && (
        <p className="small muted">
          {q.parts.map((p, i) => `${p.label}: ${fmt(got(i))} из ${fmt(p.max)}`).join('; ')}
        </p>
      )}
      {locked && <p className="small muted">Не засчитано: теория не сдана.</p>}
      <RevealButton open={open} setOpen={setOpen} task={!!q.task} />
      {open && (
        <>
          <div className="answer">{q.task ? <TaskAnswer task={q.task} /> : <FacetBody unit={q.facet!.unit} kind={q.facet!.kind} />}</div>
          {q.task && <Link className="small" to={path('/tasks?task=' + q.task.id)}>Открыть в банке задач</Link>}
          {q.facet && (
            <Link className="small" to={path(`/topic/${q.facet.topic.id}?u=${q.facet.unit.id}`)}>
              Открыть в справочнике
            </Link>
          )}
        </>
      )}
    </div>
  );
}

/** Допуск к доказательствам и потолок оценки — одной строкой под составом билета. */
function ScoringNote({ rules }: { rules: Scoring }) {
  if (rules.theoryGate === undefined && rules.scoreCap === undefined) return null;
  return (
    <p className="small">
      {rules.theoryGate !== undefined && (
        <>
          Чтобы перейти к доказательствам, нужно сдать не меньше <b>{rules.theoryGate}</b> вопросов по теории — иначе коллоквиум на этом заканчивается.{' '}
        </>
      )}
      {rules.scoreCap !== undefined && <>Максимальная оценка — {fmt(rules.scoreCap)}, лишние баллы — запас.</>}
    </p>
  );
}

/** Сколько вопросов по теории сдано и засчитываются ли доказательства. */
function GateStatus({ qs, scores, rules }: { qs: TicketQuestion[]; scores: Record<string, number>; rules: Scoring }) {
  if (rules.theoryGate === undefined) return null;
  const passed = theoryPassed(qs, scores);
  const total = qs.filter((q) => q.section === 'Определения').length;
  return (
    <p className={`small ${gateFailed(qs, scores, rules) ? 'timer-over' : ''}`}>
      Теория сдана: <b>{passed}</b> из {total} (засчитан — полный балл за вопрос), нужно {rules.theoryGate}.{' '}
      {gateFailed(qs, scores, rules) ? 'Доказательства не засчитываются.' : 'Доказательства засчитываются.'}
    </p>
  );
}

/** Строки таблицы «состав билета»: по layout экзамена или по демо-билету матана. */
function ticketBlocks(layout: TicketLayout | undefined, mode: Mode): [string, ReactNode, ReactNode][] {
  if (layout) {
    const proofs = layout.proofPoints?.length ?? layout.proofs;
    const taskPoints = [...new Set(layout.taskSlots.map((s) => s.points ?? 1))];
    const rows: [string, ReactNode, ReactNode][] = [
      ['Определения', layout.definitions, 'по 0,5'],
      ['Формулировки', layout.statements, 'по 0,5'],
      ...(layout.proofLists
        ? layout.proofLists.map((l): [string, ReactNode, ReactNode] => [`${l.title}: формулировка и доказательство`, l.count, `по ${fmt(l.points)}`])
        : [['Доказательства', proofs, layout.proofPoints ? [...layout.proofPoints].sort((a, b) => a - b).map(fmt).join(' / ') : '0,5 + 2'] as [string, ReactNode, ReactNode]]),
      [
        `Задачи: ${[...new Set(layout.taskSlots.map((s) => s.label.toLowerCase()))].join('; ')}`,
        layout.taskSlots.length,
        taskPoints.length === 1 ? `по ${fmt(taskPoints[0])}` : taskPoints.map(fmt).join(' / '),
      ],
    ];
    return rows.filter(([, n]) => n !== 0);
  }
  const all = mode === 'all';
  const black = <Star scale="black" />;
  return [
    ['Определения', 3, 'по 0,5'],
    ['Формулировки', all ? <>3 + 1 {black}</> : 3, 'по 0,5'],
    ['Доказательства', all ? <>2 + 1 {black}</> : 2, all ? <>0,5 + 2 ({black}: 0,5 + 3)</> : '0,5 + 2'],
    ['Задачи', all ? <>3 + 1 {black}</> : 3, all ? '1–1,5' : 'по 1'],
  ];
}

function questionTitle(cat: Catalog, q: TicketQuestion): string {
  if (q.task) return '';
  const f = q.facet!;
  const lemmas = f.kind === 'proof' ? cat.lemmaChain(f.unit) : [];
  if (!lemmas.length) return f.unit.title;
  // «вместе с леммой о непересекающихся окрестностях», а не «с леммой: Лемма о …»; у остальных — название в кавычках
  if (lemmas.length === 1 && /^Лемма /.test(lemmas[0].title)) return `${f.unit.title} (вместе с леммой ${lemmas[0].title.slice('Лемма '.length)})`;
  const names = lemmas.map((l) => `«${l.title}»`);
  return `${f.unit.title} (вместе с ${lemmas.length === 1 ? 'леммой' : 'леммами'} ${names.slice(0, -1).join(', ')}${names.length > 1 ? ' и ' : ''}${names.at(-1)})`;
}

function TicketList({ qs }: { qs: TicketQuestion[] }) {
  const cat = useCat();
  return (
    <>
      {SECTIONS.map((sec) => {
        const list = qs.filter((q) => q.section === sec);
        if (!list.length) return null;
        return (
          <section key={sec}>
            <h2>{sec}</h2>
            {list.map((q) => (
              <div key={q.n} className="tq" id={`q-${q.n}`}>
                <div className="tq-head">
                  <ScaleMark scales={q.scales} star={q.task?.star} />
                  <span className="tq-n">{q.task && cat.exam.mock.kind !== 'ticket' ? 'Задача' : 'Вопрос'} {q.n}</span>
                  {q.task?.variant && !cat.exam.gre && <span className="tag">{q.task.variant} — {q.label}</span>}
                  {q.facet && q.label && <span className="tag">{q.label}</span>}
                  <b>{q.parts.map((p) => fmt(p.max)).join(' + ')} б.</b>
                </div>
                <div className="tq-body">{q.task ? <TaskText text={q.task.prompt} /> : questionTitle(cat, q)}</div>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

function steps(max: number): number[] {
  const step = max <= 0.5 ? 0.25 : 0.5;
  const out: number[] = [];
  for (let x = 0; x <= max + 1e-9; x += step) out.push(Math.round(x * 100) / 100);
  return out;
}

function AnswerQuestion({
  q,
  scores,
  setScore,
}: {
  q: TicketQuestion;
  scores: Record<string, number>;
  setScore: (k: string, v: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const cat = useCat();
  return (
    <div className="tq" id={`q-${q.n}`}>
      <div className="tq-head">
        <ScaleMark scales={q.scales} star={q.task?.star} />
        <span className="tq-n">{q.task && cat.exam.mock.kind !== 'ticket' ? 'Задача' : 'Вопрос'} {q.n}</span>
        {q.facet && <span className="tag">{q.label ?? KIND_LABEL[q.facet.kind]}</span>}
        {q.task?.variant && !cat.exam.gre && <span className="tag">{q.task.variant} — {q.label}</span>}
        {q.task && cat.exam.mock.kind === 'test' && <span className="tag">{TASK_TYPE_LABEL[q.task.type]}</span>}
      </div>
      <div className="tq-body">{q.task ? <TaskText text={q.task.prompt} /> : <b>{questionTitle(cat, q)}</b>}</div>
      <RevealButton open={open} setOpen={setOpen} task={!!q.task} />
      {open && (
        <div className="answer">{q.task ? <TaskAnswer task={q.task} /> : <FacetBody unit={q.facet!.unit} kind={q.facet!.kind} />}</div>
      )}
      {q.parts.map((p, i) => {
        const k = `${q.n}:${i}`;
        return (
          <div key={i} className="score-row">
            <span className="small">{p.label}:</span>
            {steps(p.max).map((v) => (
              <button key={v} className={`sc ${scores[k] === v ? 'on' : ''}`} onClick={() => setScore(k, v)}>
                {fmt(v)}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function GreScore({ date }: { date: number }) {
  const cat = useCat();
  const path = usePath();
  const run = useProgress().greHistory?.find(r => r.finishedAt === date);
  const qs = cat.exam.gre && run && questionsOf(cat.exam.gre, run);
  if (!qs || !run) return null;
  return <p>GRE — {fmt(gradeGre(qs, run.answers).score)} из 10. <Link to={path('/mock?greAttempt=' + date)}>Разбор GRE →</Link></p>;
}

function GreBreak({ run, start }: { run: GreRun; start: (run: GreRun, at?: number) => void }) {
  const store = useStore();
  const now = useNow(true, 'break');
  const end = run.finishedAt! + 60 * 60_000;
  useEffect(() => {
    if (now >= end && store.get().greRun === run) start(run, end);
  }, [now, end, run, start, store]);
  return (
    <div className="page page-narrow">
      <h1>Перерыв</h1>
      <p>GRE сдан. После перерыва начнётся письменная часть. Таймер продолжит идти, если уйти со страницы.</p>
      <div className="timer" role="timer">До начала письменной части — {clock(end - now)}</div>
      <div className="row">
        <button className="primary" onClick={() => start(run)}>Пропустить перерыв</button>
        <button onClick={() => store.setGreRun()}>Закончить после GRE</button>
      </div>
    </div>
  );
}

function MockHistory() {
  const { exam } = useCat();
  const st = useProgress();
  const path = usePath();
  const timed = exam.gre && st.greHistory?.filter(r => questionsOf(exam.gre!, r));
  if (!st.mocks.length && !timed?.length) return null;
  // Столбцы уровня — только если в истории есть попытки на продвинутом: иначе там одни прочерки.
  const levels = !!exam.levels && st.mocks.some((m) => m.mode === 'all');
  // Разбор есть у попыток, сохранённых вместе с вопросами; у старых и пришедших по ссылке — только баллы.
  const anyReview = st.mocks.some((m) => m.qs?.length);
  return (
    <section id="mock-history" className="mock-history">
      <h3>История попыток</h3>
      {!!timed?.length && <>
        <h4>GRE</h4>
        <table className="tbl">
          <thead><tr><th>Дата</th><th>Баллы</th><th /></tr></thead>
          <tbody>{[...timed].reverse().map(r => (
            <tr key={r.finishedAt}>
              <td>{when(r.finishedAt!)}</td>
              <td>{fmt(gradeGre(questionsOf(exam.gre!, r)!, r.answers).score)}/10</td>
              <td className="tbl-end"><Link to={path('/mock?greAttempt=' + r.finishedAt)}>Разбор →</Link></td>
            </tr>
          ))}</tbody>
        </table>
      </>}
      {st.mocks.length > 0 && <>
        {exam.gre && <h4>Письменная часть</h4>}
        <table className="tbl">
          <thead>
            <tr>
              <th>Дата</th>
              {levels && <th>Уровень</th>}
              <th>{levels ? <Star scale="red" /> : 'Баллы'}</th>
              {levels && (
                <th>
                  <Star scale="black" />
                </th>
              )}
              {anyReview && <th />}
            </tr>
          </thead>
          <tbody>
            {[...st.mocks].reverse().map((m) => (
              <tr key={m.date}>
                <td>{when(m.date)}</td>
                {levels && <td>{m.mode === 'basic' ? 'основной' : 'продвинутый'}</td>}
                <td>
                  {fmt(m.red)}/{fmt(m.redMax)}
                </td>
                {levels && <td>{m.mode === 'all' ? `${fmt(m.black)}/${fmt(m.blackMax)}` : '—'}</td>}
                {anyReview && (
                  <td className="tbl-end">{m.qs?.length ? <Link to={path(`/mock?attempt=${m.date}`)}>Разбор →</Link> : null}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </>}
    </section>
  );
}

const when = (d: number) => new Date(d).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Таймер в боковой панели пробного варианта: крупное время; меньше 5 минут — жёлтый (если `warn`), время вышло — красный. */
function MockClock({ label, left, warn = false }: { label: string; left: number; warn?: boolean }) {
  const cls = left <= 0 ? 'timer-over' : warn && left < 5 * 60_000 ? 'timer-warn' : '';
  return (
    <div className={`mock-clock ${cls}`} role="timer">
      <span className="mock-clock-label">{label}</span>
      <span className="mock-clock-time">{left <= 0 ? 'время вышло' : clock(left)}</span>
    </div>
  );
}

/**
 * Номера вопросов в боковой панели: нажатие прокручивает к вопросу. На этапе ответа номер окрашен по баллам
 * (как статусы: полный — зелёный, часть — жёлтый, ноль — красный), неоценённый — пустой.
 */
function QuestionMap({ qs, scores }: { qs: TicketQuestion[]; scores?: Record<string, number> }) {
  const cat = useCat();
  const state = (q: TicketQuestion): string => {
    if (!scores || !q.parts.every((_, i) => scores[`${q.n}:${i}`] !== undefined)) return '';
    const got = q.parts.reduce((a, _, i) => a + (scores[`${q.n}:${i}`] ?? 0), 0);
    const max = q.parts.reduce((a, p) => a + p.max, 0);
    return `qmap-${scoreStatus(got, max)}`;
  };
  return (
    <div className="qmap" role="list">
      {qs.map((q) => (
        <button
          key={q.n}
          role="listitem"
          className={state(q)}
          title={`${q.task && cat.exam.mock.kind !== 'ticket' ? 'Задача' : 'Вопрос'} ${q.n}`}
          onClick={() => document.getElementById(`q-${q.n}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}
        >
          {q.n}
        </button>
      ))}
    </div>
  );
}
