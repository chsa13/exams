import { describe, expect, it } from 'vitest';
import { pythonZachet as exam } from '../content/python-zachet';
import { Catalog } from '../src/engine/catalog';
import { generateMock, totals } from '../src/engine/ticket';
import { phaseOf } from '../src/pages/HubPage';
import { renderMd } from '../src/ui/Md';

describe('Зачёт по Python', () => {
  const cat = new Catalog(exam);
  const variants = [...new Set(exam.tasks.map((t) => t.variant))];

  it('counts down to the next session between exam days', () => {
    const on = (day: number) => phaseOf(exam, new Date(2026, 11, day, 15).getTime());
    for (const day of [21, 22, 26]) expect(on(day).phase).toBe('now');
    for (const day of [23, 24, 25]) expect(on(day)).toEqual({ phase: 'soon', days: 26 - day });
    expect(on(27)).toEqual({ phase: 'past', days: 1 });
  });

  it('has 10 course tickets, 20 original tickets and 3 tasks in each', () => {
    expect(exam.mock).toMatchObject({ kind: 'oral', minutes: 15, slotMinutes: 20 });
    expect(variants).toEqual(Array.from({ length: 30 }, (_, i) =>
      i < 10 ? `Демобилет ${i + 1}` : `Авторский билет ${i + 1}`));
    expect(exam.tasks).toHaveLength(90);
    expect(exam.tasks.map((t) => t.id)).toEqual(
      variants.flatMap((_, i) => [1, 2, 3].map((slot) => `ticket-${i + 1}-${slot}`)),
    );
    expect(cat.visibleFacets('basic')).toHaveLength(24);
  });

  it.each([...variants, undefined])('assembles the oral exam in topic order (%s)', (variant) => {
    const qs = generateMock(cat, 'basic', variant);
    expect(qs.map((q) => q.task?.topic)).toEqual(['generators', 'decorators', 'objects']);
    if (variant) expect(qs.every((q) => q.task?.variant === variant)).toBe(true);
    expect(qs.map((q) => q.parts[0].max)).toEqual([3, 2, 3]);
    expect(totals(qs, { '1:0': 1.5, '2:0': 1, '3:0': 1 })).toMatchObject({ red: 3.5, redMax: 8 });
  });

  it('keeps prompts, solutions and follow-up answers separate', () => {
    for (const task of exam.tasks) {
      const html = renderMd(task.prompt);
      expect(html, task.id).toContain('<code class="language-python">');
      expect(html, task.id).toContain('<ol>');
      expect(html, task.id).not.toContain('<details>');
      expect(task.followUps?.length, task.id).toBeGreaterThan(0);
      for (const [question, answer] of task.followUps!) {
        expect(question, task.id).toMatch(/\?$/);
        expect(answer.trim(), task.id).not.toBe('');
        expect(task.prompt, task.id).not.toContain(answer);
      }
    }
  });
});
