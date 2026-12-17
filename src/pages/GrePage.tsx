import { memo, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { GreQuestion } from '../content/schema';
import { count } from '../plural';
import { orderByPriority, type GreEntry } from '../engine/catalog';
import { gradeGre, greKey, questionsOf, startGre, type GreRun } from '../engine/gre';
import { searchEntries, searchTerms } from '../engine/search';
import { useCat, usePath } from '../exam';
import { useProgress, useStore, type Status } from '../store/progress';
import { BankFilters, BankSearch, useBankFilters } from '../ui/BankFilters';
import { clock, useNow } from '../ui/clock';
import { StatusDot } from '../ui/LevelSwitch';
import { Md } from '../ui/Md';
import { SideFilters } from '../ui/Menu';
import { topicsLabel } from '../ui/TopicPicker';
import { fmt } from './HomePage';

const questionCount = (n: number) => count(n, 'вопрос', 'вопроса', 'вопросов');

export function GrePage() {
  const { exam } = useCat();
  const { greRun: run } = useProgress();
  const [sp] = useSearchParams();
  if (sp.get('mode') === 'practice' && run && !run.deadline && questionsOf(exam.gre!, run)) {
    return run.finished ? <GreReview run={run} /> : <GreTest run={run} />;
  }
  return <GreBank />;
}

function GreBank() {
  const cat = useCat();
  const path = usePath();
  const navigate = useNavigate();
  const store = useStore();
  const st = useProgress();
  const run = st.greRun;
  const filters = useBankFilters('question');
  const { topics, visibleTopics, skill, order, matchesStatus } = filters;
  const [query, setQuery] = useState('');
  const ordered = useMemo(() => order === 'priority'
    ? orderByPriority(cat.gre, e => greKey(e.question), store.get()) : cat.gre, [cat, order, store]);
  const matches = useMemo(() => {
    const terms = searchTerms(query);
    if (!terms.length) return null;
    return new Set(searchEntries(cat.gre.map(entry => ({
      item: entry, title: entry.question.prompt, topic: cat.topicById.get(entry.task.topic)?.title,
      text: [String(entry.number), cat.exam.skills?.find(s => s.id === entry.task.skill)?.title ?? '', ...entry.question.options],
    })), terms));
  }, [cat, query]);
  const pool = ordered.filter(e => (!matches || matches.has(e)) && (!skill || e.task.skill === skill) && matchesStatus(greKey(e.question)));
  const list = pool.filter(e => !topics.length || topics.includes(e.task.topic));
  const resultCount = questionCount(list.length);
  const summary = [topicsLabel(visibleTopics, topics), cat.exam.skills?.find(s => s.id === skill)?.title, resultCount].filter(Boolean).join(', ');
  const practice = path('/gre?mode=practice');
  const active = run && (!run.finished || run.combined) && questionsOf(cat.exam.gre!, run);
  const practicePool = list.map(e => e.question).filter(q => matchesStatus(greKey(q), st));
  const retry = filters.status === 'weak';
  const start = () => {
    store.setGreRun(startGre(practicePool, retry ? 'errors' : 'quick', st, Date.now()));
    navigate(practice);
  };

  return (
    <div className="page page-side side-right">
      <h1>Банк вопросов GRE</h1>
      <SideFilters summary={summary}>
        <div className="filters">
          <BankFilters filters={filters} numbered topicCount={id => pool.filter(e => e.task.topic === id).length} />
          <span className="muted small side-count">{resultCount}</span>
        </div>
      </SideFilters>
      <div className="side-main">
        <p className="muted side-lead">Выбери один ответ и проверь его сразу. В короткой тренировке разбор откроется после сдачи всей серии.</p>
        <div className="row bank-actions">
          {active ? <Link className="btn primary" to={run.deadline ? path('/mock') : practice}>
            {run.deadline ? 'Продолжить экзамен' : 'Продолжить тренировку'}
          </Link> : practicePool.length > 0 && (
            <button className="primary" onClick={start}>
              {retry ? 'Повторить ошибки (' + practicePool.length + ')' : 'Тренировка на ' + questionCount(Math.min(5, practicePool.length))}
            </button>
          )}
          {run?.finished && !run.deadline && <Link to={practice}>Последний разбор</Link>}
          {!active && <Link to={path('/mock?part=gre')}>GRE на 60 минут →</Link>}
        </div>
        <BankSearch questions filters={filters} query={query} onChange={setQuery} results={list.length > 0 && resultCount} />
        {list.map(entry => <GreCard key={entry.question.id} entry={entry} status={st.items[greKey(entry.question)]?.status} />)}
      </div>
    </div>
  );
}

function Options({ q, selected, pick, revealed = false }: {
  q: GreQuestion; selected?: number; pick: (index: number) => void; revealed?: boolean;
}) {
  return (
    <div className="gre-options" role="group" aria-label="Выбери один ответ">
      {q.options.map((option, i) => (
        <button key={i} aria-pressed={selected === i} disabled={revealed}
          className={revealed && i === q.correct ? 'correct' : revealed && i === selected ? 'incorrect' : ''}
          onClick={() => pick(i)}>
          <b>{'АБВГД'[i]}</b><Md inline text={option} />
        </button>
      ))}
    </div>
  );
}

function Explanation({ q }: { q: GreQuestion }) {
  const cat = useCat();
  const path = usePath();
  const task = cat.gre.find(e => e.question === q)!.task;
  return (
    <div className="answer">
      <p><b>Верный ответ — {'АБВГД'[q.correct]}</b>. <Md inline text={q.options[q.correct]} /></p>
      <Md text={q.explanation} />
      <div className="row">
        <Link to={path('/topic/' + task.topic)}>Повторить теорию</Link>
        <Link to={path('/tasks?task=' + task.id)}>Решить задачу № {task.number} →</Link>
      </div>
    </div>
  );
}

const GreCard = memo(function GreCard({ entry, status }: { entry: GreEntry; status?: Status }) {
  const { question: q, task, number } = entry;
  const cat = useCat();
  const path = usePath();
  const store = useStore();
  const [selected, select] = useState<number>();
  const [result, setResult] = useState('');
  const check = () => {
    const ok = selected === q.correct;
    store.mark(greKey(q), ok ? 'known' : 'weak');
    setResult(ok ? 'Верно' : 'Ошибка');
  };
  return (
    <article className="task gre-card" id={'t-' + q.id}>
      <header className="task-head">
        <span className="task-n">{number}</span>
        <span className="task-topic"><Link to={path('/topic/' + task.topic)}>{cat.topicById.get(task.topic)?.title}</Link></span>
        <StatusDot status={status ?? 'new'} />
      </header>
      <Md text={q.prompt} />
      <Options q={q} selected={selected} pick={select} revealed={!!result} />
      {result ? <>
        <b role="status">{result}</b>
        <Explanation q={q} />
        <button onClick={() => { select(undefined); setResult(''); }}>Попробовать ещё раз</button>
      </> : (
        <div className="row">
          <button disabled={selected === undefined} onClick={check}>Проверить ответ</button>
          <button onClick={() => setResult('Решение')}>Показать решение</button>
          <span className="task-source">{q.sample ? 'Пример из «Экзамен.pdf»' : 'Авторский вопрос'}</span>
        </div>
      )}
    </article>
  );
});

export function GreReview({ run }: { run: GreRun }) {
  const cat = useCat();
  const path = usePath();
  const questions = questionsOf(cat.exam.gre!, run)!;
  const { correct, score } = gradeGre(questions, run.answers);
  return (
    <div className="page page-narrow">
      <h1>GRE — верно {correct} из {questions.length}</h1>
      {run.deadline && <p>{fmt(score)} из 10 по тренировочной шкале.</p>}
      <div className="row">
        <Link className="btn primary" to={path('/gre')}>К банку вопросов</Link>
        {correct < questions.length && <Link to={path('/gre?status=weak')}>Повторить ошибки</Link>}
        <Link to={path('/mock')}>{cat.exam.mock.title} →</Link>
      </div>
      <h2>Разбор ответов</h2>
      {questions.map((q, i) => {
        const selected = run.answers[q.id];
        const task = cat.gre.find(e => e.question === q)!.task;
        const ok = selected === q.correct;
        return (
          <details className="panel gre-review" key={q.id} open={!ok}>
            <summary>{i + 1}. {ok ? 'Верно' : selected === undefined ? 'Пропуск' : 'Ошибка'} — {cat.topicById.get(task.topic)?.title}</summary>
            <Md text={q.prompt} />
            {!ok && selected !== undefined && <p>Твой ответ — <Md inline text={q.options[selected]} /></p>}
            <Explanation q={q} />
          </details>
        );
      })}
    </div>
  );
}

export function GreTest({ run }: { run: GreRun }) {
  const cat = useCat();
  const path = usePath();
  const navigate = useNavigate();
  const questions = questionsOf(cat.exam.gre!, run)!;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [run.position]);
  const store = useStore();
  const [confirm, setConfirm] = useState<'submit' | 'abort' | null>(null);
  const now = useNow(!!run.deadline, 'gre');
  const left = run.deadline === undefined ? Infinity : run.deadline - now;
  const current = questions[run.position];
  const missing = run.ids.filter(id => run.answers[id] === undefined).length;
  const finish = () => {
    const done = store.finishGre(run, questions);
    if (!done) return;
    if (done.deadline && !done.combined) navigate(path('/mock?greAttempt=' + done.finishedAt), { replace: true });
    else window.scrollTo(0, 0);
  };
  useEffect(() => {
    if (left <= 0) finish();
  }, [left, run]);

  function update(patch: Partial<GreRun>) {
    if (run.deadline && Date.now() >= run.deadline) return finish();
    setConfirm(null);
    store.setGreRun({ ...run, ...patch });
  }

  return (
    <div className="page page-narrow">
      <div className="timer">
        <span>GRE — вопрос {run.position + 1} из {run.ids.length}</span>
        {run.deadline && <span role="timer">{clock(left)}</span>}
      </div>
      <div className="panel">
        {current.sample && <p className="muted small">Пример из «Экзамен.pdf»</p>}
        <Md text={current.prompt} />
        <Options q={current} selected={run.answers[current.id]}
          pick={i => update({ answers: { ...run.answers, [current.id]: i } })} />
        <div className="row">
          <button disabled={!run.position} onClick={() => update({ position: run.position - 1 })}>Назад</button>
          {run.position + 1 < run.ids.length &&
            <button className="primary" onClick={() => update({ position: run.position + 1 })}>Дальше →</button>}
          <button onClick={() => missing ? setConfirm('submit') : finish()}>Сдать тест</button>
        </div>
        {confirm === 'submit' && <div className="row" role="alert">
          <span>Без ответа — {missing}. Сдать с пропусками?</span>
          <button onClick={finish}>Да, сдать</button>
          <button onClick={() => update({ position: run.ids.findIndex(id => run.answers[id] === undefined) })}>К пропуску</button>
        </div>}
      </div>
      <p className="small muted">Отмечено {run.ids.length - missing} из {run.ids.length}. Нажми на номер, чтобы вернуться к вопросу.</p>
      <div className="qmap gre-map">
        {run.ids.map((id, i) => (
          <button key={id} aria-current={i === run.position ? 'step' : undefined}
            aria-label={'Вопрос ' + (i + 1) + (run.answers[id] === undefined ? ', без ответа' : ', ответ выбран')}
            className={run.answers[id] === undefined ? '' : 'gre-picked'}
            onClick={() => update({ position: i })}>{i + 1}</button>
        ))}
      </div>
      <div className="row">
        {confirm === 'abort' ? <>
          <span>Выйти без сохранения ответов этой попытки?</span>
          <button onClick={() => {
            store.setGreRun();
            navigate(path(run.deadline ? '/mock' : '/gre'), { replace: true });
          }}>Выйти</button>
          <button onClick={() => setConfirm(null)}>Продолжить</button>
        </> : <button onClick={() => setConfirm('abort')}>Прервать</button>}
      </div>
    </div>
  );
}
