import type { Task } from '../../src/content/schema';
import { demo } from './demo';
import { practice } from './practice';
import { tickets13to18 } from './tickets13to18';
import { tickets19to24 } from './tickets19to24';
import { tickets25to30 } from './tickets25to30';
import { topics } from './topics';

export interface Exercise {
  ticket: number;
  slot: 1 | 2 | 3;
  title: string;
  prompt: string;
  hint: string;
  answer: string;
  followUps: [string, string][];
}

export const slots = topics.map(({ id, title }, i) => ({
  label: title, topics: [id], points: i === 1 ? 2 : 3,
}));

function task(ex: Exercise, origin: string): Task {
  const { ticket, slot, title, prompt, hint, answer, followUps } = ex;
  const { topics, points } = slots[slot - 1];
  return {
    id: `ticket-${ticket}-${slot}`,
    variant: `${origin} ${ticket}`,
    topic: topics[0], type: 'trace', scales: ['red'], points,
    prompt: `**${title}**\n\n${prompt}`,
    hints: [hint], answer, followUps,
    source: `${origin} ${ticket}, задание ${slot}`,
  };
}

const original = [...practice, ...tickets13to18, ...tickets19to24, ...tickets25to30];

export const tasks = [
  ...demo.map((ex) => task(ex, 'Демобилет')),
  ...original.map((ex) => task(ex, 'Авторский билет')),
];
