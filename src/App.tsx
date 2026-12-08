import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { trackPage } from './analytics';
import { catalogOf } from './engine/catalog';
import { ExamProvider } from './exam';
import { ThemeToggle } from './ui/ThemeToggle';
import { Footer, SiteBrand, SITE_NAME, SITE_TITLE } from './ui/SiteFrame';
import { HubPage } from './pages/HubPage';
import { examSummaries, loadExam } from 'virtual:exam-directory';
import type { Exam } from './content/schema';

const examById = new Map(examSummaries.map((exam) => [exam.id, exam]));

function ScrollTop() {
  const { pathname, search } = useLocation();
  // Адрес сменился, в том числе только его часть после «?» — это другой экран, открываем его сверху.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  useEffect(() => {
    // Новая страница начинается как после загрузки: фокус на старой ссылке меню перехватывал бы клавиши.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [pathname]);
  useEffect(() => {
    // заголовок страницы выставляют эффекты раздела, поэтому читаем его чуть позже
    const t = setTimeout(() => trackPage(pathname, document.title), 0);
    return () => clearTimeout(t);
  }, [pathname]);
  return null;
}

const BASE = import.meta.env.BASE_URL;

// Ссылки внутри текстов (Markdown) — обычные <a>. Открываем их внутри сайта, без перезагрузки страницы.
function InternalLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.('a');
      if (!a || a.target || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
      e.preventDefault();
      navigate(url.pathname.slice(BASE.length - 1) + url.search + url.hash);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [navigate]);
  return null;
}

export function App() {
  return (
    <BrowserRouter basename={BASE.replace(/\/$/, '')}>
      <ScrollTop />
      <InternalLinks />
      <Routes>
        <Route path="/" element={<HubLayout />} />
        <Route path="/:examId/*" element={<ExamLayout />} />
      </Routes>
    </BrowserRouter>
  );
}

function HubLayout() {
  useEffect(() => {
    document.title = SITE_TITLE;
  }, []);
  return (
    <>
      <header className="top">
        <div className="top-inner">
          {/* Имя сайта стоит и в шапке экзамена, на том же месте: при переходе в экзамен оно не сдвигается. */}
          <div className="brand-row">
            <SiteBrand />
          </div>
          <ThemeToggle />
        </div>
      </header>
      <main className="main">
        <HubPage />
      </main>
      <Footer />
    </>
  );
}

function ExamLayout() {
  const { examId } = useParams();
  const exam = examById.get(examId ?? '');
  useEffect(() => {
    document.title = exam ? `${exam.short} — ${SITE_NAME}` : SITE_TITLE;
  }, [exam]);
  if (!exam) return <Navigate to="/" replace />;
  return <ExamLoader key={exam.id} id={exam.id} />;
}

type LoadedExam = {
  exam: Exam;
  Shell: typeof import('./ExamShell').ExamShell;
};

function ExamLoader({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<LoadedExam | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadExam(id), import('./ExamShell')]).then(
      ([exam, { ExamShell }]) => {
        if (active) setLoaded({ exam, Shell: ExamShell });
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => { active = false; };
  }, [id]);

  if (!loaded) {
    return (
      <main className="main">
        <div className="page">
          {failed ? (
            <div role="alert">
              <p>Не удалось загрузить материалы экзамена.</p>
              <button type="button" className="btn" onClick={() => window.location.reload()}>Обновить страницу</button>
            </div>
          ) : <p role="status">Загружаем материалы экзамена…</p>}
        </div>
      </main>
    );
  }

  return (
    <ExamProvider value={catalogOf(loaded.exam)}>
      <loaded.Shell />
    </ExamProvider>
  );
}
