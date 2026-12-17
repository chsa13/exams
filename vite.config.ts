import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { exams } from './content';
import { greKey } from './src/engine/gre';
import { Catalog, taskKey } from './src/engine/catalog';

// Сайт живёт на GitHub Pages по адресу chsa13.github.io/exams/.
const BASE = '/exams/';

// Материалы доступны Vite при сборке, а браузеру каталог отдаёт только метаданные и ключи прогресса.
function examDirectory(): Plugin {
  const id = 'virtual:exam-directory';
  const resolvedId = '\0' + id;
  return {
    name: 'exam-directory',
    resolveId(source) {
      if (source === id) return resolvedId;
    },
    load(source) {
      if (source !== resolvedId) return;
      const summaries = exams.map((exam) => {
        const { id, short, subject, kind, icon, dates, sessions, when, format, scope, levels, star, features } = exam;
        const catalog = new Catalog(exam);
        const keysFor = (mode: 'basic' | 'all') => ({
          theory: catalog.visibleFacets(mode).map((facet) => facet.key),
          gre: (exam.gre ?? []).map(greKey),
          tasks: catalog.visibleTasks(mode).map(taskKey),
        });
        return {
          id, short, subject, kind, icon, dates, sessions, when, format, scope, levels, star, features,
          progressKeys: { basic: keysFor('basic'), all: keysFor('all') },
        };
      });
      const loaders = exams.map(({ id }) => {
        const name = id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
        return `[${JSON.stringify(id)}, () => import(${JSON.stringify(`/content/${id}/index.ts`)}).then(module => module.${name})]`;
      });
      return `
        export const examSummaries = ${JSON.stringify(summaries)};
        const loaders = new Map([${loaders.join(',')}]);
        export const loadExam = id => loaders.get(id)();
      `;
    },
  };
}

/** Все адреса сайта (без BASE): '', 'linal-kr2', 'linal-kr2/cards', 'linal-kr2/topic/maps', ... */
function siteRoutes(): string[] {
  const routes = [''];
  for (const e of exams) {
    routes.push(e.id, `${e.id}/how`, `${e.id}/settings`);
    for (const f of e.features) routes.push(`${e.id}/${f}`);
    if (e.features.includes('topics')) for (const t of e.topics) routes.push(`${e.id}/topic/${t.id}`);
    if (e.features.includes('proofs'))
      for (const t of e.topics) for (const u of t.units) if (u.proof) routes.push(`${e.id}/proofs/${u.id}`);
  }
  return routes;
}

// GitHub Pages отдаёт только существующие файлы, а сайт одностраничный. Поэтому кладём копию
// index.html на каждый адрес (<путь>.html — Pages отдаёт его по адресу без .html), а 404.html —
// на всё остальное: так прямые ссылки и обновление страницы работают на любом адресе.
function pagesRoutes(): Plugin {
  let outDir = 'dist';
  return {
    name: 'pages-routes',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const index = resolve(outDir, 'index.html');
      copyFileSync(index, resolve(outDir, '404.html'));
      for (const r of siteRoutes()) {
        if (!r) continue;
        const file = resolve(outDir, `${r}.html`);
        mkdirSync(dirname(file), { recursive: true });
        copyFileSync(index, file);
      }
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [react(), examDirectory(), pagesRoutes()],
  build: { chunkSizeWarningLimit: 1000 },
});
