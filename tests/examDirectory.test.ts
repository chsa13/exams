import { expect, it } from 'vitest';
import { examSummaries, loadExam } from 'virtual:exam-directory';
import { exams } from '../content';
import { Catalog, taskKey } from '../src/engine/catalog';

it('lists every exam and keeps hub progress consistent with the loaded materials', async () => {
  expect(examSummaries.map((summary) => summary.id)).toEqual(exams.map((exam) => exam.id));

  await Promise.all(examSummaries.map(async (summary) => {
    const exam = await loadExam(summary.id);
    expect(exam.id).toBe(summary.id);
    const catalog = new Catalog(exam);
    for (const mode of ['basic', 'all'] as const) {
      expect(summary.progressKeys[mode]).toEqual({
        theory: catalog.visibleFacets(mode).map((facet) => facet.key),
        gre: (exam.gre ?? []).map(q => 'gre:' + q.id),
        tasks: catalog.visibleTasks(mode).map(taskKey),
      });
    }
  }));
});
