import { Link } from 'react-router-dom';
import { examSummaries, type ExamSummary } from 'virtual:exam-directory';
import type { Exam } from '../content/schema';
import { readiness, score } from '../engine/catalog';
import { useProgressOf } from '../store/progress';
import { ExamIcon } from '../ui/ExamIcon';
import { ExamStars } from '../ui/LevelSwitch';
import { ProgressBar } from '../ui/ProgressBar';
import { count } from '../plural';

const DAY = 86_400_000;

/** Полночь по местному времени для даты YYYY-MM-DD. */
function day(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

type Phase = 'soon' | 'now' | 'past';

export function phaseOf(exam: Pick<Exam, 'dates' | 'sessions'>, now = Date.now()): { phase: Phase; days: number } {
  const today = new Date(now);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const [first, end] = exam.dates.map(day);
  const start = exam.sessions?.map(day).find((date) => date >= t) ?? first;
  if (t < start) return { phase: 'soon', days: Math.round((start - t) / DAY) };
  if (t <= end) return { phase: 'now', days: 0 };
  return { phase: 'past', days: Math.round((t - end) / DAY) };
}

/** «через 8 дней», «завтра», «идёт сейчас», «прошло». */
export function Countdown({ exam }: { exam: Pick<Exam, 'dates' | 'sessions'> }) {
  const { phase, days } = phaseOf(exam);
  if (phase === 'now') return <span className="badge badge-now">идёт сейчас</span>;
  if (phase === 'past') return <span className="badge badge-past">прошло</span>;
  const text = days === 1 ? 'завтра' : `через ${count(days, 'день', 'дня', 'дней')}`;
  return <span className={`badge ${days <= 3 ? 'badge-hot' : 'badge-soon'}`}>{text}</span>;
}

export function HubPage() {
  // Сначала текущие и ближайшие карточками, прошедшие — отдельным списком ниже, самые свежие выше.
  const order: Record<Phase, number> = { now: 0, soon: 1, past: 2 };
  const sorted = [...examSummaries].sort((a, b) => {
    const pa = phaseOf(a);
    const pb = phaseOf(b);
    if (pa.phase !== pb.phase) return order[pa.phase] - order[pb.phase];
    return pa.days - pb.days || day(a.dates[0]) - day(b.dates[0]);
  });
  const current = sorted.filter((e) => phaseOf(e).phase !== 'past');
  const past = sorted.filter((e) => phaseOf(e).phase === 'past');
  return (
    <div className="page">
      <h1>Экзамены ЦУ</h1>
      <p className="lead">
        Выбери, к чему готовишься: внутри конспект теории, карточки, доказательства по шагам, задачи с решениями и пробный вариант на
        время.
      </p>
      {current.length > 0 && (
        <div className="exam-list">
          {current.map((e) => (
            <ExamCard key={e.id} exam={e} />
          ))}
        </div>
      )}
      {/* Прошедшие — ниже, короткими строками без шкал: на виду остаются экзамены, к которым готовятся сейчас. */}
      {past.length > 0 && (
        <section className="past-exams">
          <h2>Прошедшие</h2>
          <div className="past-list">
            {past.map((e) => (
              <PastRow key={e.id} exam={e} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function PastRow({ exam }: { exam: ExamSummary }) {
  return (
    <Link to={`/${exam.id}`} className="past-row">
      <ExamIcon exam={exam} small />
      <span className="past-name">
        <span className="past-kind">
          {exam.kind} <ExamStars exam={exam} />
        </span>
        <span className="past-subject">{exam.subject}</span>
      </span>
      <span className="past-when">{exam.when}</span>
    </Link>
  );
}

function ExamCard({ exam }: { exam: ExamSummary }) {
  const st = useProgressOf(exam.id);
  const keys = exam.progressKeys[st.mode];
  const theory = readiness(keys.theory, st);
  const tasks = readiness(keys.tasks, st);
  return (
    <Link to={`/${exam.id}`} className="exam-card">
      <ExamIcon exam={exam} />
      <div className="exam-main">
        <div className="exam-top">
          <span className="exam-title">
            {exam.kind} <ExamStars exam={exam} />
          </span>
          <Countdown exam={exam} />
        </div>
        <div className="exam-subject">{exam.subject}</div>
        <dl className="exam-facts">
          <dt>Когда</dt>
          <dd>{exam.when}</dd>
          <dt>Формат</dt>
          <dd>{exam.format}</dd>
          <dt>Темы</dt>
          <dd>{exam.scope}</dd>
        </dl>
        <div className="exam-bars">
          <div>
            <div className="bar-head label">
              <span>Теория</span>
              <span>{Math.round(score(theory) * 100)}%</span>
            </div>
            <ProgressBar r={theory} legend={false} />
          </div>
          {exam.features.includes('tasks') && (
            <div>
              <div className="bar-head label">
                <span>Задачи</span>
                <span>{Math.round(score(tasks) * 100)}%</span>
              </div>
              <ProgressBar r={tasks} legend={false} />
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
