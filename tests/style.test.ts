import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exams } from '../content';
import { GLYPHS, SITE_ICON } from '../src/ui/glyphs';

// Единый стиль всех экзаменов. Правила словами — в CLAUDE.md, раздел «Тексты экзамена».
// Меняешь правило — меняй его здесь и в CLAUDE.md и сразу приводи к нему ВСЕ экзамены, а не только новый.

const TASKS_TAIL = 'Сначала реши сам, потом открывай подсказки по одной, и только потом решение.';
const MOCK_TITLE = { ticket: 'Пробный билет', test: 'Пробная КР', oral: 'Пробный зачёт' } as const;
const HOW_FACTS = ['Когда', 'Время', 'Что входит', 'Нельзя'];
const HOW_LAST = 'Как готовиться на сайте';
/** Чего не должно быть в текстах: уровни — компонентом Star, пробный вариант — по названию из mock.title. */
const BANNED = [/🔴|⚫/u, /пробник/i, /коллок(?!виум)/i];
/** Адреса внутри раздела экзамена, на которые можно ссылаться, кроме разделов из features. */
const PAGES = ['how', 'settings', 'topic'];

const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name), ext) : ext.test(d.name) ? [join(dir, d.name)] : [],
  );

describe('exam texts follow one style', () => {
  for (const e of exams) {
    describe(e.id, () => {
      const how = e.how.trim();
      const short = [e.when, e.format, e.scope, e.tasksNote, how];

      it('subject is the subject only; short is «Коллоквиум по …» / «КР2 по …»', () => {
        expect(e.subject).not.toMatch(/поток|,/);
        expect(e.short).toMatch(/^(Коллоквиум|Зачёт|Экзамен|КР\d*) по /);
      });

      it('when / format / scope: one line each, no trailing period', () => {
        for (const s of [e.when, e.format, e.scope]) expect(s, s).not.toMatch(/\.$|\n/);
        expect(e.format, 'format начинается с числа: «45 минут…», «~45 минут…»').toMatch(/^[~\d]/);
        expect(e.scope, 'scope = «Источник: темы»').toMatch(/^[^:]+: \S/);
        expect(e.scope, 'в scope без счётчиков вопросов').not.toMatch(/\d+ (вопрос|теорем)/);
      });

      it('tasksNote ends with the shared advice (empty without tasks)', () => {
        if (e.features.includes('tasks')) expect(e.tasksNote.endsWith(TASKS_TAIL), e.tasksNote).toBe(true);
        else expect(e.tasksNote).toBe('');
      });

      it('offers the shared theory sections and only links to banks with content', () => {
        expect(e.features).toContain('topics');
        expect(e.features).toContain('cards');
        expect(e.features.includes('tasks')).toBe(e.tasks.length > 0);
        expect(e.features.includes('gre')).toBe(!!e.gre?.length);
        expect(e.features.includes('proofs')).toBe(e.topics.some(t => t.units.some(u => u.proof)));
      });

      it('mock title matches its kind', () => {
        expect(e.mock.title).toBe(e.gre ? 'Пробный экзамен' : MOCK_TITLE[e.mock.kind]);
      });

      it('how: title, facts list, last section «Как готовиться на сайте»', () => {
        expect(how.split('\n')[0]).toMatch(/^# Как устроен(а)? (коллоквиум|зачёт|экзамен|контрольная)$/);
        for (const f of HOW_FACTS.map((f) => (e.gre || e.mock.kind === 'oral') && f === 'Нельзя' ? 'Как отвечать' : f)) expect(how, `нет пункта **${f}:**`).toContain(`- **${f}:** `);
        const h2 = [...how.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
        expect(h2.at(-1)).toBe(HOW_LAST);
        const last = how.slice(how.lastIndexOf(`## ${HOW_LAST}`)).split('\n').filter((l) => /^\d+\. /.test(l));
        expect(last.length).toBeGreaterThan(2);
        for (const l of last) expect(l, 'пункт: «N. [Раздел](/id/…) — глагол на «ты»…»').toMatch(/^\d+\. \[[^\]]+\]\(\/[^)]+\)( и \[[^\]]+\]\(\/[^)]+\))? — \S/);
      });

      it('no emoji level marks or «пробник»', () => {
        for (const s of short) for (const re of BANNED) expect(s, `${re} в «${s.slice(0, 60)}…»`).not.toMatch(re);
      });

      it('every task has a source and 1–2 hints', () => {
        for (const t of e.tasks) {
          expect(t.source, t.id).toBeTruthy();
          expect(t.hints.length, t.id).toBeGreaterThanOrEqual(1);
          expect(t.hints.length, t.id).toBeLessThanOrEqual(2);
        }
      });

      it('topic and question titles are plain text, without $…$ (titles are not rendered as formulas)', () => {
        for (const t of e.topics) {
          expect(t.title, t.id).not.toMatch(/\$/);
          for (const u of t.units) expect(u.title, u.id).not.toMatch(/\$/);
        }
      });

      it('task prompts address the reader as «ты»', () => {
        const formal = /(^|[^а-яё])(найдите|докажите|проверьте|объясните|обоснуйте|выпишите|постройте|опишите|выразите)(?![а-яё])/i;
        for (const t of e.tasks) expect(t.prompt, t.id).not.toMatch(formal);
      });

      it('no «TODO» left from the scaffold (npm run new-exam)', () => {
        for (const f of files(join('content', e.id), /\.ts$/)) {
          const left = readFileSync(f, 'utf8').split('\n').filter((l) => /\bTODO\b/.test(l)).length;
          expect(left, `${f}: строк с TODO — ${left}; сводка: npm run exam-report -- ${e.id}`).toBe(0);
        }
      });

      it('links inside content lead to this exam and its sections', () => {
        const allowed = new Set<string>([...e.features, ...PAGES]);
        const topics = new Set(e.topics.map((t) => t.id));
        for (const f of files(join('content', e.id), /\.ts$/)) {
          for (const m of readFileSync(f, 'utf8').matchAll(/\]\((\/[^)\s]*)\)/g)) {
            const [, id, page, sub] = m[1].split(/[/?]/);
            expect(id, `${f}: ${m[1]}`).toBe(e.id);
            if (page) expect(allowed.has(page), `${f}: ${m[1]}`).toBe(true);
            if (page === 'topic') expect(topics.has(sub), `${f}: ${m[1]}`).toBe(true);
          }
        }
      });
    });
  }
});

describe('UI strings', () => {
  it('no emoji level marks, «пробник» or · separators in src (comments aside)', () => {
    for (const f of files('src', /\.tsx?$/)) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const t = line.trim();
          if (/^(\/\/|\/\*|\*|\{\/\*)/.test(t)) return;
          const code = t.replace(/\s\/\/.*$/, '');
          for (const re of [...BANNED, /·/]) expect(code, `${f}:${i + 1}`).not.toMatch(re);
        });
    }
  });

  it('a group where several options can be picked is MultiSeg, not a row of checkboxes', () => {
    for (const f of files('src', /\.tsx$/)) {
      // Галочка внутри .map(...) — это группа галочек; одиночные вкл/выкл остаются галочками.
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/\.map\([^)]*\)\s*=>\s*\(?\s*<label[^>]*>\s*<input type="checkbox"/);
    }
  });
});

// Правила оформления — CLAUDE.md, §7, подраздел «Оформление».
describe('styles.css follows the design rules', () => {
  const css = readFileSync('src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
  const light = rules.find((r) => r.selector === ':root')!.body;
  const dark = rules.find((r) => r.selector.startsWith(':root:not'))!.body;

  it('no uppercase labels, no italic, weights 400–600', () => {
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
    expect(css).not.toMatch(/font-style:\s*italic/);
    for (const m of css.matchAll(/font-weight:\s*(\d+)/g)) expect(['400', '500', '600']).toContain(m[1]);
  });

  it('links styled as buttons or cards are not underlined on hover', () => {
    const noUnderline = rules.filter((r) => /text-decoration:\s*none/.test(r.body)).flatMap((r) => r.selector.split(',').map((x) => x.trim()));
    for (const sel of ['.btn:hover', '.exam-card:hover', '.topic-card:hover', '.ready-row:hover', '.cell:hover', '.nav a:hover']) expect(noUnderline).toContain(sel);
  });

  it('manual dark theme uses the same values as the system one', () => {
    const manual = rules.find((r) => r.selector === ":root[data-theme='dark']")!.body;
    const tidy = (b: string) => b.split(';').map((x) => x.trim()).filter(Boolean);
    expect(tidy(manual)).toEqual(tidy(dark));
  });

  it('content blocks do not get their own scrollbars; only a formula may scroll', () => {
    for (const r of rules) if (/overflow-x:\s*auto/.test(r.body)) expect(r.selector).not.toMatch(/\.(card|task|tq|unit)\b/);
  });

  it('list items never scroll: scrolling would clip their numbers and bullets', () => {
    for (const r of rules) if (/overflow(-x)?:\s*(auto|scroll|hidden)/.test(r.body)) expect(r.selector).not.toMatch(/\bli\b/);
  });

  it('disclosure blocks use the drawn arrow, not the system triangle', () => {
    expect(rules.find((r) => r.selector === 'summary')?.body).toMatch(/list-style:\s*none/);
    expect(rules.find((r) => r.selector === 'summary::-webkit-details-marker')?.body).toMatch(/display:\s*none/);
  });

  it('tables in texts look like the site tables: lines between rows only', () => {
    const cell = rules.find((r) => r.selector.replace(/\s+/g, ' ') === '.md th, .md td')!.body;
    expect(cell).not.toMatch(/(^|[^-])border:/);
    expect(cell).toMatch(/border-bottom:/);
  });

  it('key components keep their styles', () => {
    const selectors = rules.map((r) => r.selector).join(' ');
    for (const c of ['exam-icon', 'exam-top', 'exam-main', 'exam-title', 'exam-subject', 'ring', 'meter', 'ready-list', 'ready-row', 'big-arrow', 'site-brand', 'brand-sep']) expect(selectors).toContain(`.${c}`);
  });

  it('choosing a menu item changes only its color, so nothing jumps', () => {
    const active = rules.find((r) => r.selector === '.nav a.active')!.body;
    expect(active).not.toMatch(/font-weight|font-size|padding|border|background/);
  });

  it('spacing is set in px, not em', () => {
    expect(css).not.toMatch(/(?:padding|margin|gap)[\w-]*:[^;]*\d(?:r?em)\b/);
  });

  const token = (block: string, name: string) => {
    const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`));
    if (!m) throw new Error(`нет токена --${name}`);
    return m[1];
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('checkboxes and selects are drawn by the site, not the system', () => {
    for (const selector of [/input\[type='checkbox'\] \{[^}]*\}/, /(?:^|\n)select \{[^}]*\}/]) {
      expect(css.match(selector)?.[0]).toContain('appearance: none');
    }
  });

  it('white plates have no grey border', () => {
    for (const plate of ['exam-card', 'card', 'task', 'panel', 'topic-card', 'unit', 'tq']) {
      expect(css.match(new RegExp(`(?:^|\\n)\\.${plate} \\{[^}]*\\}`))?.[0], plate).toContain('var(--plate-border)');
    }
  });

  it('dark theme greys are neutral, without a blue tint', () => {
    for (const name of ['bg', 'surface', 'surface-2', 'text', 'text-2', 'muted', 'new']) {
      const hex = token(dark, name);
      const [r, b] = [1, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      expect(b - r, `--${name} ${hex}`).toBeLessThanOrEqual(0);
    }
  });

  it('text on solid fills reaches 4.5:1 in both themes', () => {
    for (const block of [light, dark]) {
      for (const [fill, ink] of [
        ['accent', 'on-accent'],
        ['known-solid', 'on-solid'],
        ['weak', 'on-solid'],
        ['shaky', 'on-shaky'],
      ]) {
        expect(contrast(token(block, fill), token(block.includes(`--${ink}:`) ? block : light, ink)), `${fill} / ${ink}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('formulas in texts', () => {
  it('punctuation right after an inline formula goes inside it, so it never wraps onto a new line alone', async () => {
    const { renderMd } = await import('../src/ui/Md');
    const html = renderMd('пусть $x_n\\to a$. Тогда $y$, и $z$');
    expect(html).toMatch(/<span class="math-punct">\.<\/span><\/span><\/span><\/span> Тогда/);
    expect(html).toMatch(/<span class="math-punct">,<\/span>/);
    expect(html.match(/math-punct/g)).toHaveLength(2);
  });
});

describe('red text is readable', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const block = (sel: string) => css.match(new RegExp(`${sel.replace(/[[\]]/g, '\\$&')} \\{([^}]*)\\}`))![1];
  const hex = (b: string, name: string) => b.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))![1];
  const lum = (h: string) =>
    [1, 3, 5]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  it('links (--accent) reach 4.5:1 on the page and on plates, in both themes', () => {
    for (const b of [block(':root'), block(":root[data-theme='dark']")]) {
      for (const bg of ['bg', 'surface']) expect(contrast(hex(b, 'accent'), hex(b, bg)), `accent / ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex(b, 'accent-ink'), hex(b, 'accent-soft')), 'accent-ink / accent-soft').toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('exam icons', () => {
  it('every exam icon is drawn in src/ui/glyphs.ts and is not repeated', () => {
    for (const e of exams) expect(Object.keys(GLYPHS), `${e.id}: нарисуй символ ${e.icon} в glyphs.ts`).toContain(e.icon);
    const icons = exams.map((e) => e.icon);
    expect(new Set(icons).size).toBe(icons.length);
    expect(icons).not.toContain(SITE_ICON); // видоискатель — значок самого сайта
  });

  it('the site icon in the tab is the drawn viewfinder, not a font emoji', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toMatch(/<link rel="icon" href="\/favicon\.svg"/);
    expect(readFileSync('public/favicon.svg', 'utf8')).toContain(GLYPHS[SITE_ICON]);
  });
});
