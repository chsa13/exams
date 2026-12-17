import { useState } from 'react';
import { examScore } from '../engine/gre';
import { useProgress } from '../store/progress';

const display = (x: number) => x.toLocaleString('ru-RU', { maximumFractionDigits: 3 });

export function ScoreCalculator() {
  const { lastGreScore, mocks } = useProgress();
  const lastWritten = mocks.at(-1)?.red;
  const [test, setTest] = useState(String(Math.round((lastGreScore ?? 6) * 1000) / 1000));
  const [written, setWritten] = useState(String(lastWritten ?? 6));
  const [nine, setNine] = useState(() => {
    try { return localStorage.getItem('exams:gre:nine-quizzes') !== 'few'; }
    catch { return true; }
  });
  const chooseGroup = (value: string) => {
    setNine(value === 'many');
    try { localStorage.setItem('exams:gre:nine-quizzes', value); }
    catch { /* Выбор сохранится до ухода со страницы. */ }
  };
  const valid = [test, written].every(v => v !== '' && Number(v) >= 0 && Number(v) <= 10);
  const result = examScore(Number(test), Number(written), nine);

  return (
    <section className="panel exam-calc">
      <h3>Сколько нужно для сдачи</h3>
      <p className="small muted">
        GRE даёт 20% оценки, письменная часть — 80%. Подставлены последние результаты тренировок.
        Если попытки ещё не было, для примера взято 6 баллов.
      </p>
      <div className="row">
        <label>Зачтено квизов
          <select value={nine ? 'many' : 'few'} onChange={e => chooseGroup(e.target.value)}>
            <option value="many">9 и больше</option>
            <option value="few">Меньше 9</option>
          </select>
        </label>
        <label>GRE
          <input type="number" step="any" min="0" max="10" value={test} onChange={e => setTest(e.target.value)} />
        </label>
        <label>Письменная часть
          <input type="number" step="any" min="0" max="10" value={written} onChange={e => setWritten(e.target.value)} />
        </label>
      </div>
      <div aria-live="polite">
        {valid ? <>
          <b>Итог {display(result.total)} из 10. Нужно не меньше {display(result.threshold)}.</b>
          <p>Минимум за письменную часть при таком GRE — {display(Math.ceil(result.minimum * 1000 - 1e-9) / 1000)} из 10.
            {' '}{result.guaranteedTest
              ? 'Порог теста гарантированно пройден при 6 баллах и выше.'
              : 'GRE ниже 6. Точный порог определят при проверке, сдача не гарантирована.'}</p>
        </> : 'Введи обе оценки от 0 до 10.'}
      </div>
    </section>
  );
}
