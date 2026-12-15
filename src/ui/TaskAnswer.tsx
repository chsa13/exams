import { useState } from 'react';
import type { Task } from '../content/schema';
import { Md } from './Md';

export function TaskAnswer({ task }: { task: Task }) {
  return (
    <>
      <TaskText text={task.answer} />
      {!!task.followUps?.length && (
        <div className="follow-ups">
          <div className="label">Уточняющие вопросы</div>
          {task.followUps.map(([question, answer]) => (
            <details key={question}>
              <summary><Md inline text={question} /></summary>
              <Md text={answer} />
            </details>
          ))}
        </div>
      )}
    </>
  );
}

export function TaskText({ text }: { text: string }) {
  if (!text.includes('~~~python')) return <Md text={text} />;
  return (
    <div className="md">
      {text.split(/^~~~python\n([\s\S]*?)\n~~~$/gm).map((part, i) =>
        i % 2 ? <PythonBlock key={i} code={part} /> : part.trim() && <Md key={i} text={part.trim()} />
      )}
    </div>
  );
}

function PythonBlock({ code }: { code: string }) {
  const [wrap, setWrap] = useState(true);
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage('Скопировано');
    } catch {
      setMessage('Выдели код для копирования вручную');
    }
  }

  return (
    <div className="program">
      <div className="program-tools">
        <button aria-pressed={wrap} onClick={() => setWrap(!wrap)}>Перенос строк</button>
        <button onClick={copy}>Копировать</button>
      </div>
      {message && <div role="status" className="small">{message}</div>}
      <pre className={wrap ? 'wrap-code' : ''}><code>{code}</code></pre>
    </div>
  );
}
