import { describe, expect, it } from 'vitest';
import { linalExam } from '../content/linal-exam';
import { gre } from '../content/linal-exam/gre';
import { Catalog } from '../src/engine/catalog';
import { gradeGre, greKey, questionsOf, startGre } from '../src/engine/gre';
import { generateMock, totals } from '../src/engine/ticket';
import { ProgressStore } from '../src/store/progress';

describe('linal-exam', () => {
  const cat = new Catalog(linalExam);

  it('keeps the original numbers and links every new task to two GRE questions', () => {
    expect(cat.tasks.map(t => t.number)).toEqual(Array.from({ length: 68 }, (_, i) => i + 1));
    expect(gre).toHaveLength(103);
    expect(new Set(gre.map(q => q.prompt)).size).toBe(gre.length);
    for (const t of cat.tasks) {
      const original = t.number! <= 33;
      expect(t.variant).toBe(original ? 'Из PDF' : 'Авторские');
      expect(gre.filter(q => q.taskId === t.id)).toHaveLength(original ? 1 : 2);
      expect(t.followUps?.length).toBeGreaterThan(0);
    }
    expect(new Set(gre.map(greKey)).size).toBe(gre.length);
    for (const q of gre) {
      expect(q.options).toHaveLength(5);
      expect(new Set(q.options).size).toBe(5);
      expect(q.options[q.correct]).toBeTruthy();
      expect(q.explanation).toBeTruthy();
    }
    const sample = gre.find(q => q.sample)!;
    expect(sample.options[sample.correct]).toBe('I и III');
  });

  it('numbers GRE by bank position and selects practice from the topic linked to the written task', () => {
    expect(cat.gre.map(e => e.number)).toEqual(gre.map((_, i) => i + 1));
    expect(cat.gre.map(e => e.question)).toEqual(gre);
    for (const { question, task } of cat.gre) {
      expect(task.id).toBe(question.taskId);
      expect(cat.topicById.has(task.topic)).toBe(true);
    }
    const topic = cat.gre[0].task.topic;
    const pool = cat.gre.filter(e => e.task.topic === topic).map(e => e.question);
    const run = startGre(pool, 'quick', new ProgressStore(linalExam.id).get(), 0);
    expect(questionsOf(gre, run)?.map(q => q.id)).toEqual(run.ids);
    expect(run.ids.every(id => pool.some(q => q.id === id))).toBe(true);
    expect(questionsOf(gre, { ...run, ids: ['removed'] })).toBeUndefined();
  });

  it('keeps the timed answers, deadline and selected source when resuming the full exam', () => {
    const store = new ProgressStore(linalExam.id);
    const timed = { ...startGre(gre, 'full', store.get(), 1234), combined: true, variant: 'Из PDF' };
    timed.answers[timed.ids[0]] = 2;
    store.setGreRun(timed);
    const qs = questionsOf(gre, timed)!;
    store.finishGre(timed, qs);
    store.finishGre(timed, qs);
    store.importJson(store.exportJson());
    const completed = store.get().greRun!;
    expect(completed).toEqual({ ...timed, finished: true, finishedAt: timed.deadline });
    expect(store.get().greHistory).toEqual([completed]);
    store.setGreRun();
    const practice = startGre(gre, 'quick', store.get(), 0);
    store.setGreRun(practice);
    store.finishGre(practice, questionsOf(gre, practice)!);
    expect(store.get().greHistory).toEqual([completed]);
    store.reset();
    expect(store.get().greHistory).toBeUndefined();
  });

  it('imports the previous timed GRE format and merges histories without duplicating attempts', () => {
    const original = new ProgressStore('before-history');
    const run = startGre(gre, 'full', original.get(), 1234);
    original.setGreRun(run);
    original.finishGre(run, questionsOf(gre, run)!);
    const previous = JSON.parse(original.exportJson());
    delete previous.greHistory;
    delete previous.greRun.finishedAt;
    original.importJson(JSON.stringify(previous));
    expect(original.get().greHistory?.[0].finishedAt).toBe(run.deadline);
    const target = new ProgressStore('after-history');
    const recent = startGre(gre, 'full', target.get(), 1235);
    const qs = questionsOf(gre, recent)!;
    for (const q of qs) recent.answers[q.id] = q.correct;
    target.setGreRun(recent);
    target.finishGre(recent, qs);
    target.merge(original.get());
    target.merge(original.get());
    expect(target.get().greHistory?.map(r => r.finishedAt)).toEqual([run.deadline, recent.deadline]);
    expect(target.get().lastGreScore).toBe(10);
  });

  it('draws five distinct written tasks, covering all skills', () => {
    expect(linalExam.mock).toMatchObject({ kind: 'test', minutes: 180 });
    const qs = generateMock(cat, 'basic');
    expect(qs.map(q => q.task?.skill)).toEqual(linalExam.skills!.map(s => s.id));
    expect(new Set(qs.map(q => q.task?.id)).size).toBe(5);
    expect(totals(qs, {}).redMax).toBe(10);
  });

  it('can assemble complete written variants for both sources and GRE sets for every skill', () => {
    for (const variant of ['Из PDF', 'Авторские']) {
      const qs = generateMock(cat, 'basic', variant);
      expect(qs).toHaveLength(5);
      expect(qs.every(q => q.task?.variant === variant)).toBe(true);
    }
    for (const skill of linalExam.skills!) {
      const pool = cat.tasks.filter(t => t.skill === skill.id);
      expect(pool.filter(t => t.variant === 'Авторские')).toHaveLength(7);
      const bank = gre.filter(q => pool.some(t => t.id === q.taskId));
      const run = startGre(bank, 'quick', new ProgressStore(linalExam.id).get(), 0);
      expect(new Set(run.ids).size).toBe(5);
      expect(run.ids.every(id => bank.some(q => q.id === id))).toBe(true);
    }
  });

  it('uses unseen GRE questions for six full attempts before repeating', () => {
    const store = new ProgressStore(linalExam.id);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const run = startGre(gre, 'full', store.get(), i);
      run.ids.forEach(id => seen.add(id));
      store.setGreRun(run);
      store.finishGre(run, gre.filter(q => run.ids.includes(q.id)));
    }
    expect(seen.size).toBe(90);
  });

  it('starts with the sample, keeps unanswered questions for review, grades only once', () => {
    const store = new ProgressStore(linalExam.id);
    const run = startGre(gre, 'quick', store.get(), 100);
    expect(run.ids).toHaveLength(5);
    expect(run.deadline).toBeUndefined();
    const sample = gre.find(q => q.sample)!;
    expect(run.ids[0]).toBe(sample.id);
    run.answers[sample.id] = sample.correct;
    store.setGreRun(run);
    const qs = gre.filter(q => run.ids.includes(q.id));
    store.finishGre(run, qs);
    store.finishGre(run, qs);
    expect(store.get().items[greKey(sample)]).toMatchObject({ status: 'known', seen: 1 });
    expect(store.get().lastGreScore).toBeUndefined();
    const retry = startGre(gre, 'errors', store.get(), 200);
    expect(retry.ids.sort()).toEqual(run.ids.slice(1).sort());
  });

  it('resumes a timed set and records a score out of 10 separately from written work', () => {
    const store = new ProgressStore(linalExam.id);
    const run = startGre(gre, 'full', store.get(), 1234);
    expect(new Set(run.ids).size).toBe(15);
    expect(run.deadline).toBe(3601234);
    const qs = gre.filter(q => run.ids.includes(q.id));
    for (const q of qs.slice(0, 9)) run.answers[q.id] = q.correct;
    expect(gradeGre(qs, run.answers)).toEqual({ correct: 9, score: 6 });
    store.setGreRun(run);
    store.importJson(store.exportJson());
    expect(store.get().greRun).toEqual(run);
    store.finishGre(store.get().greRun!, qs);
    expect(store.get().lastGreScore).toBe(6);
    expect(store.get().mocks).toHaveLength(0);
    store.reset();
    expect(store.get().greRun).toBeUndefined();
  });
});
