import { NavLink } from 'react-router-dom';
import { GlyphTile } from './ExamIcon';
import { SITE_ICON } from './glyphs';

/** Имя сайта: в шапке списка экзаменов и в конце заголовка вкладки. CU — Central University, ЦУ. */
export const SITE_NAME = 'FoCUs';
/** Заголовок вкладки на списке экзаменов; на страницах экзамена — «<short> — FoCUs». */
export const SITE_TITLE = `${SITE_NAME} — подготовка к экзаменам ЦУ`;

/** Имя сайта со значком-видоискателем — ссылка ко всем экзаменам, слева в шапке на каждой странице.
 *  В шапке экзамена тише (quiet): главное там — сам экзамен; на телефоне от имени остаётся только значок. */
export function SiteBrand({ quiet = false }: { quiet?: boolean }) {
  return (
    <NavLink to="/" end className={`brand site-brand ${quiet ? 'site-brand-quiet' : ''}`} title="Все экзамены" aria-label={quiet ? `${SITE_NAME}: все экзамены` : undefined}>
      <GlyphTile symbol={SITE_ICON} color="red" small />
      <span className="site-name">{SITE_NAME}</span>
    </NavLink>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <span className="muted">
        Неофициальный студенческий конспект.
      </span>
      <span className="foot-contact">
        <a href="https://t.me/chsa13" target="_blank" rel="noopener noreferrer" aria-label="Telegram разработчика: @chsa13" title="Связь с разработчиком">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
            <path d="m21.854 2.147-10.94 10.939" />
          </svg>
          @chsa13
        </a>
      </span>
    </footer>
  );
}
