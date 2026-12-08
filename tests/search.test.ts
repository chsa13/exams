import { expect, it } from 'vitest';
import type { Unit } from '../src/content/schema';
import { searchEntries, searchTerms, unitSearchText } from '../src/engine/search';

it('matches titles before body text and treats ё and е alike', () => {
  const entries = [
    { item: 'body', title: 'Теорема', text: ['пример: счётное множество'] },
    { item: 'title', title: 'Счётное множество', text: [] },
  ];
  expect(searchEntries(entries, searchTerms('  СЧЕТНОЕ, множество! '))).toEqual(['title', 'body']);
});

it('matches words across the heading and text of the same item', () => {
  const entries = [
    { item: 'proof', title: 'Теорема о пределах', topic: 'Последовательности', text: ['Выберем окрестность'] },
    { item: 'other', title: 'Лемма', topic: 'Последовательности', text: ['Выберем подпоследовательность'] },
  ];
  expect(searchEntries(entries, searchTerms('окрестность предел'))).toEqual(['proof']);
  expect(searchEntries(entries, searchTerms('лемма окрестность'))).toEqual([]);
});

it('uses only the currently visible facets in the reference', () => {
  const unit: Unit = {
    id: 'rank',
    title: 'Ранг матрицы',
    source: 'Конспект 1',
    definition: { level: 'basic', text: 'Число линейно независимых строк' },
    proof: {
      level: 'advanced',
      idea: 'Приведём матрицу к ступенчатому виду',
      steps: [{ title: 'Элементарные преобразования', body: 'Сохраняется ранг' }],
    },
  };
  const lookup = (mode: 'basic' | 'all', query: string) =>
    searchEntries([{ item: unit.id, title: unit.title, text: unitSearchText(unit, mode) }], searchTerms(query));

  expect(lookup('basic', 'независимых строк')).toEqual(['rank']);
  expect(lookup('basic', 'ступенчатому')).toEqual([]);
  expect(lookup('all', 'ступенчатому преобразования')).toEqual(['rank']);
});
