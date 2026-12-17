import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Feature } from './content/schema';
import { useCat, usePath } from './exam';
import { ExamIcon } from './ui/ExamIcon';
import { ExamStars, LevelSwitch } from './ui/LevelSwitch';
import { ThemeToggle } from './ui/ThemeToggle';
import { Footer, SiteBrand } from './ui/SiteFrame';
import 'katex/dist/katex.min.css';
import { HomePage } from './pages/HomePage';
import { TopicsPage, TopicPage } from './pages/TopicsPage';
import { CardsPage } from './pages/CardsPage';
import { ProofsPage, ProofPage } from './pages/ProofsPage';
import { QuantPage } from './pages/QuantPage';
import { TasksPage } from './pages/TasksPage';
import { MockPage } from './pages/MockPage';
import { GrePage } from './pages/GrePage';
import { HowPage } from './pages/HowPage';
import { SettingsPage } from './pages/SettingsPage';

const THEORY: [string, string, Feature][] = [
  ['/topics', 'Справочник', 'topics'],
  ['/cards', 'Карточки', 'cards'],
  ['/proofs', 'Доказательства', 'proofs'],
];

const NAV: [string, string, Feature | null][] = [
  ['/', 'Главная', null],
  ['/topics', 'Теория', 'topics'],
  ['/quant', 'Кванторы', 'quant'],
  ['/gre', 'GRE', 'gre'],
  ['/tasks', 'Задачи', 'tasks'],
  ['/mock', '', 'mock'],
  ['/how', 'Правила', null],
  // на компьютере настройки — шестерёнка в шапке, в меню телефона — пункт
  ['/settings', 'Настройки', null],
];

export function ExamShell() {
  const p = usePath();
  const { exam } = useCat();
  const { pathname } = useLocation();
  // На узком экране разделы спрятаны в меню: оно закрывается при переходе, по Esc и по нажатию мимо него.
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); // Esc закрывает меню и больше ничего: карточки на него не отзываются
      setMenuOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick);
    };
  }, [menuOpen]);
  const has = (f: Feature | null) => !f || exam.features.includes(f);
  const theory = THEORY.filter(([, , f]) => has(f));
  const section = pathname.startsWith(p('/topic/')) ? '/topics' :
    theory.find(([to]) => pathname === p(to) || pathname.startsWith(p(to + '/')))?.[0];
  const only = (f: Feature, el: ReactElement) => (has(f) ? el : <Navigate to={p('/')} replace />);
  return (
    <>
      <header className="top" ref={headerRef}>
        <div className="top-inner">
          <div className="brand-row">
            <SiteBrand quiet />
            <span className="brand-sep" aria-hidden="true" />
            <NavLink to={p('/')} className="brand">
              <ExamIcon exam={exam} small />
              <span className="brand-name">
                {exam.short} <ExamStars exam={exam} />
              </span>
            </NavLink>
          </div>
          <div className="top-tools">
            {exam.levels && <LevelSwitch />}
            <NavLink to={p('/settings')} className={({ isActive }) => `icon-btn top-settings ${isActive ? 'icon-btn-on' : ''}`} aria-label="Настройки" title="Настройки">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </NavLink>
            <ThemeToggle />
          </div>
          <button className="nav-toggle" aria-label="Разделы" aria-expanded={menuOpen} aria-controls="exam-nav" onClick={() => setMenuOpen(!menuOpen)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d={menuOpen ? 'M6 6l12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} />
            </svg>
          </button>
        </div>
        <nav id="exam-nav" className={`nav ${menuOpen ? 'nav-open' : ''}`}>
          {/* На узком экране уровень — первым пунктом меню: в шапке он занимал бы целую строку на каждой странице. */}
          {exam.levels && (
            <div className="nav-level">
              <LevelSwitch />
            </div>
          )}
          {NAV.filter(([, , f]) => has(f)).map(([to, label]) => (
            <NavLink
              key={to}
              to={p(to)}
              end={to === '/'}
              onClick={() => setMenuOpen(false)}
              // «Главная» горит и по адресу со слэшем на конце (/<id>/): так открываются ссылки на экзамен с GitHub Pages;
              // «Теория» объединяет справочник, карточки и доказательства.
              className={({ isActive }) => `${isActive || (to === '/' && pathname.replace(/\/$/, '') === p('/')) || (to === '/topics' && section) ? 'active' : ''} ${to === '/how' ? 'nav-info' : ''} ${to === '/settings' ? 'nav-mobile' : ''}`}
            >
              {to === '/mock' ? exam.mock.title : to === '/tasks' && exam.gre ? 'Письменные задачи' : label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="main">
        {section && theory.length > 1 && (
          <nav className="theory-nav" aria-label="Теория">
            {theory.map(([to, label]) => (
              <NavLink key={to} to={p(to)} className={section === to ? 'active' : ''}>{label}</NavLink>
            ))}
          </nav>
        )}
        <Routes>
          <Route index element={<HomePage />} />
          <Route path="topics" element={only('topics', <TopicsPage />)} />
          <Route path="topic/:id" element={only('topics', <TopicPage />)} />
          <Route path="cards" element={only('cards', <CardsPage />)} />
          <Route path="proofs" element={only('proofs', <ProofsPage />)} />
          <Route path="proofs/:id" element={only('proofs', <ProofPage />)} />
          <Route path="quant" element={only('quant', <QuantPage />)} />
          <Route path="gre" element={only('gre', <GrePage />)} />
          <Route path="tasks" element={only('tasks', <TasksPage />)} />
          <Route path="mock" element={only('mock', <MockPage />)} />
          <Route path="how" element={<HowPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to={p('/')} replace />} />
        </Routes>
      </main>
      <Footer />
    </>
  );
}

