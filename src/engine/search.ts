import type { Unit } from '../content/schema';
import type { Mode } from '../store/progress';
import { levelVisible } from './catalog';

interface SearchEntry<T> {
  item: T;
  title: string;
  topic?: string;
  text: string[];
}

function normalize(text: string): string {
  return text.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function searchTerms(query: string): string[] {
  return normalize(query).split(' ').filter(Boolean);
}

/** Совпадения в заголовках идут первыми. Все слова должны встретиться в одном результате. */
export function searchEntries<T>(entries: SearchEntry<T>[], terms: string[]): T[] {
  if (terms.length === 0) return entries.map(({ item }) => item);
  const phrase = terms.join(' ');
  const hits = entries.flatMap(({ item, title, topic, text }) => {
    const heading = normalize(title);
    if (heading === phrase) return [{ item, rank: 0 }];
    if (terms.every((term) => heading.includes(term))) return [{ item, rank: 1 }];

    const headings = heading + ' ' + normalize(topic ?? '');
    if (terms.every((term) => headings.includes(term))) return [{ item, rank: 2 }];

    const body = headings + ' ' + normalize(text.join(' '));
    return terms.every((term) => body.includes(term)) ? [{ item, rank: 3 }] : [];
  });
  return hits.sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}

export function unitSearchText(unit: Unit, mode: Mode): string[] {
  const text = [unit.source, unit.notes ?? '', ...(unit.pitfalls ?? [])];
  for (const facet of [unit.definition, unit.statement]) {
    if (facet && levelVisible(facet.level, mode)) text.push(facet.text);
  }
  if (unit.proof && levelVisible(unit.proof.level, mode)) {
    text.push(unit.proof.idea, ...unit.proof.steps.flatMap((step) => [step.title, step.body]));
  }
  return text;
}
