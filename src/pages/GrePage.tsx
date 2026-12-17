import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { GreQuestion } from '../content/schema';
import { count } from '../plural';
import { readiness } from '../engine/catalog';
import { gradeGre, greKey, startGre, type GreRun } from '../engine/gre';
import { useCat, usePath } from '../exam';
import { useProgress, useStore } from '../store/progress';
import { clock, useNow } from '../ui/clock';
import { Md } from '../ui/Md';
import { ProgressBar } from '../ui/ProgressBar';
import { ScoreCalculator } from '../ui/ScoreCalculator';
import { fmt } from './HomePage';

export function GrePage() {
  const { exam } = useCat();
  const bank = exam.gre ?? [];
  const st = useProgress();
  const store = useStore();
  const path = usePath();
  const [skill, setSkill] = useState('');
  const tasks = new Map(exam.tasks.map(t => [t.id, t]));
  const practice = skill ? bank.filter(q => tasks.get(q.taskId)?.skill === skill) : bank;
  const r = readiness(bank.map(greKey), st);
  const run = st.greRun;
  const start = (mode: 'quick' | 'full' | 'errors') => store.setGreRun(startGre(mode === 'quick' ? practice : bank, mode, st, Date.now()));
  const retry = r.weak > 0 && <button onClick={() => start('errors')}>Все ошибки ({r.weak})</button>;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [run?.finished, run?.position]);

  if (run && Array.isArray(run.ids) && run.ids[run.position] && run.answers &&
      run.ids.every(id => bank.some(q => q.id === id))) {
    const questions = run.ids.map(id => bank.find(q => q.id === id)!);
    if (!run.finished) return <GreTest run={run} questions={questions} />;
    const { correct, score } = gradeGre(questions, run.answers);
    return (
      <div className="page page-narrow">
        <h1>GRE — верно {correct} из {questions.length}</h1>
        {run.deadline && <>
          <p>{fmt(score)} из 10 по тренировочной шкале. Перед письменной частью сделай перерыв на 60 минут.</p>
          <ScoreCalculator />
        </>}
        <div className="row">
          <button className="primary" onClick={() => store.setGreRun()}>К выбору тренировки</button>
          {retry}
          <Link to={path('/mock')}>Письменная часть →</Link>
        </div>
        <h2>Разбор ответов</h2>
        {questions.map((q, i) => {
          const selected = run.answers[q.id];
          const task = tasks.get(q.taskId)!;
          const ok = selected === q.correct;
          return (
            <details className="panel gre-review" key={q.id} open={!ok}>
              <summary>{i + 1}. {ok ? 'Верно' : selected === undefined ? 'Пропуск' : 'Ошибка'} — {exam.topics.find(t => t.id === task.topic)?.title}</summary>
              <Md text={q.prompt} />
              {!ok && selected !== undefined && <p>Твой ответ — <Md inline text={q.options[selected]} /></p>}
              <p><b>Верный ответ</b> — <Md inline text={q.options[q.correct]} /></p>
              <Md text={q.explanation} />
              <div className="row">
                <Link to={path('/topic/' + task.topic)}>Повторить теорию</Link>
                <Link to={path('/tasks?task=' + task.id)}>Решить задачу № {task.number} →</Link>
              </div>
            </details>
          );
        })}
      </div>
    );
  }

  return (
    <div className="page page-narrow">
      <h1>GRE</h1>
      <p>Выбери один ответ в каждом вопросе. До сдачи ответы можно менять. Пропуски попадут в повтор вместе с ошибками.</p>
      <div className="panel">
        <h3>Короткая тренировка</h3>
        <p>5 вопросов без таймера. В выбранной группе сначала идут ошибки и новые вопросы.</p>
        <div className="row">
          <select aria-label="Навык для тренировки" value={skill} onChange={e => setSkill(e.target.value)}>
            <option value="">Все навыки</option>
            {exam.skills?.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
        <ProgressBar r={skill ? readiness(practice.map(greKey), st) : r} />
        <div className="row">
          <button className="primary" onClick={() => start('quick')}>Начать с пяти вопросов</button>
          {retry}
        </div>
      </div>
      <div className="panel">
        <h3>Тест на 60 минут</h3>
        <p>15 вопросов по всем темам, по 4 минуты в среднем. Сначала попадутся вопросы, которые ты решал реже. Когда время закончится, тест сдастся автоматически. Таймер продолжит идти, если уйти со страницы.</p>
        <div className="row">
          <button onClick={() => start('full')}>Начать тест</button>
          {st.lastGreScore != null && <span>Последний результат — {fmt(st.lastGreScore)} из 10</span>}
        </div>
      </div>
      <p className="muted small">В банке один пример из «Экзамен.pdf» и {count(bank.length - 1, 'авторский вопрос', 'авторских вопроса', 'авторских вопросов')}. Число вопросов и перевод доли верных ответов в оценку из 10 выбраны для тренировки. <Link to={path('/how')}>Правила сдачи →</Link></p>
    </div>
  );
}

function GreTest({ run, questions }: { run: GreRun; questions: GreQuestion[] }) {
  const store = useStore();
  const [confirm, setConfirm] = useState<'submit' | 'abort' | null>(null);
  const now = useNow(!!run.deadline, 'gre');
  const left = run.deadline === undefined ? Infinity : run.deadline - now;
  const current = questions[run.position];
  const missing = run.ids.filter(id => run.answers[id] === undefined).length;
  const finish = () => store.finishGre(run, questions);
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
        <div className="gre-options" role="group" aria-label="Выбери один ответ">
          {current.options.map((option, i) => (
            <button key={i} aria-pressed={run.answers[current.id] === i}
              onClick={() => update({ answers: { ...run.answers, [current.id]: i } })}>
              <b>{'АБВГД'[i]}</b><Md inline text={option} />
            </button>
          ))}
        </div>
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
          <button onClick={() => store.setGreRun()}>Выйти</button>
          <button onClick={() => setConfirm(null)}>Продолжить</button>
        </> : <button onClick={() => setConfirm('abort')}>Прервать</button>}
      </div>
    </div>
  );
}
