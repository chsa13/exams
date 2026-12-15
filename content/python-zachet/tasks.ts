import type { Task } from '../../src/content/schema';
import { demo } from './demo';
import { practice } from './practice';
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

export const tasks = [
  ...demo.map((ex) => task(ex, 'Демобилет')),
  ...practice.map((ex) => task(ex, 'Авторский билет')),
];
