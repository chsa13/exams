import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { KIND_LABEL, type Kind } from "../content/schema";
import { orderByPriority, type Catalog, type Facet } from "../engine/catalog";
import {
  loadSession,
  saveSession,
  type CardSession,
} from "../store/cardSession";
import { shuffle } from "../engine/ticket";
import { useCat, usePath } from "../exam";
import { useProgress, useStore, type Status } from "../store/progress";
import { FacetBody, UsesLinks } from "../ui/FacetView";
import { Md } from "../ui/Md";
import { Grade } from "../ui/Grade";
import { LevelMark, STATUS_LABEL, StatusDot } from "../ui/LevelSwitch";
import { count } from "../plural";
import { revealTop } from "../ui/scroll";
import { MultiSeg } from "../ui/MultiSeg";
import { TopicPicker, topicsLabel } from "../ui/TopicPicker";
import { Menu, SideFilters } from "../ui/Menu";

const ASK: Record<Kind, string> = {
  definition: "Дай определение",
  statement: "Сформулируй",
  proof: "Докажи — вспомни шаги",
};

/** Фильтр по статусу: порядок как у кнопок оценки, «новое» в конце. */
const STATUSES: Status[] = ["weak", "shaky", "known", "new"];
const WEAK: Status[] = ["weak", "shaky"];
/** Порядок, в котором карточки учат: по нему выбираем статус карточки из двух частей. */
const STUDY_ORDER: Status[] = ["weak", "new", "shaky", "known"];

/** Что спросить по карточке: у теоремы с доказательством — формулировку и доказательство сразу. */
function askFor(cat: Catalog, f: Facet): string {
  if (f.kind !== "proof") return ASK[f.kind];
  const lemmas = cat.lemmaChain(f.unit).length;
  const head = f.unit.statement ? "Сформулируй и докажи" : "Докажи";
  return lemmas
    ? `${head} (вместе с ${lemmas === 1 ? "леммой" : "леммами"})`
    : head;
}

export function CardsPage() {
  const [sp, setSp] = useSearchParams();
  const cat = useCat();
  const path = usePath();
  const examId = cat.exam.id;
  const store = useStore();
  const st = useProgress();
  // Темы через запятую, в порядке справочника; пусто — все темы. Старые ссылки `topic=<id>` открывают одну тему.
  const visibleTopics = cat.visibleTopics(st.mode);
  const topicParam = sp.get("topic")?.split(",") ?? [];
  const topics = visibleTopics
    .filter((t) => topicParam.includes(t.id))
    .map((t) => t.id);
  const topic = topics.join(",");
  const kindItems = (["definition", "statement", "proof"] as Kind[]).filter(
    (k) => cat.facets.some((f) => f.kind === k),
  );
  const kindParam = sp.get("kind")?.split(",") ?? [];
  const pickedKinds = kindItems.filter((k) => kindParam.includes(k));
  const kinds: Kind[] = pickedKinds.length ? pickedKinds : kindItems;
  // `last=1` — старая ссылка на слабые карточки: «не знаю» и «частично».
  const statusParam = sp.get("status")?.split(",") ?? [];
  const picked = STATUSES.filter((x) => statusParam.includes(x));
  const statuses: Status[] = picked.length
    ? picked
    : sp.get("last") === "1"
      ? WEAK
      : STATUSES;
  const allStatuses = statuses.length === STATUSES.length;
  // Списки вопросов билета («лёгкий» / «содержательный»), если лектор разбил на них теоремы.
  // Фильтр отбирает теоремы из выбранных списков; определения (без списка) остаются и управляются в «Что спрашивать».
  const mock = cat.exam.mock;
  const proofLists =
    mock.kind === "ticket" ? (mock.layout?.proofLists ?? []) : [];
  const listItems = proofLists.map((l) => l.id);
  const listParam = sp.get("list")?.split(",") ?? [];
  const pickedLists = listItems.filter((x) => listParam.includes(x));
  const lists = pickedLists.length ? pickedLists : listItems;
  const allLists = lists.length === listItems.length;
  const listTag = (id: string) => proofLists.find((l) => l.id === id)?.tag ?? id;
  const onlyWeak =
    statuses.length === WEAK.length && WEAK.every((x) => statuses.includes(x));

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    setSp(next, { replace: true });
  };

  // Очередь строится один раз на набор фильтров (оценки не перетасовывают её на ходу)
  // и сохраняется в браузере: после перезагрузки продолжаем с той же карточки.
  // Сохранённые сессии помнят прежний ключ с true/false на месте статусов: для этих двух наборов он не меняется.
  const statusKey = allStatuses
    ? "false"
    : onlyWeak
      ? "true"
      : statuses.join(",");
  // Список вопросов дописывается к ключу, только если выбран не весь: старые сохранённые сессии не теряются.
  const filterKey = `${st.mode}|${topic}|${kinds.join(",")}|${statusKey}${allLists ? "" : `|list=${lists.join(",")}`}`;
  const sessionScope = `${examId}|${filterKey}`;

  /** Карточки под вид и темы, без фильтра по статусу. */
  const basePool = (
    s: typeof st,
    inTopics: readonly string[] = topics,
    inLists: readonly string[] = lists,
  ): Facet[] => {
    const anyList = inLists.length === listItems.length;
    const visible = cat.visibleFacets(s.mode);
    // Если доказательства в наборе, теорема спрашивается одной карточкой «сформулируй и докажи».
    const withProof = new Set(
      kinds.includes("proof")
        ? visible.filter((f) => f.kind === "proof").map((f) => f.unit.id)
        : [],
    );
    return visible.filter(
      (f) =>
        kinds.includes(f.kind) &&
        (!inTopics.length || inTopics.includes(f.topic.id)) &&
        (anyList || !f.unit.list || inLists.includes(f.unit.list)) &&
        !(f.kind === "statement" && withProof.has(f.unit.id)),
    );
  };

  /** Статус карточки — один: у теоремы «формулировка + доказательство» берём часть, которую учить раньше
   * (не знаю → новое → частично → знаю). Так каждая карточка попадает ровно в один счётчик и сумма счётчиков
   * равна числу карточек. */
  const cardStatus = (s: typeof st, f: Facet): Status => {
    const of = (key: string) => s.items[key]?.status ?? "new";
    if (!isCombined(cat, f)) return of(f.key);
    const parts = [of(f.key), of(`${f.unit.id}:statement`)];
    return STUDY_ORDER.find((x) => parts.includes(x))!;
  };

  const buildQueue = (): string[] => {
    const s = store.get();
    let pool = basePool(s);
    if (!allStatuses)
      pool = pool.filter((f) => statuses.includes(cardStatus(s, f)));
    return orderByPriority(pool, (f) => f.key, s).map((f) => f.key);
  };

  const base = basePool(st);
  const statusCount = (x: Status) =>
    base.filter((f) => cardStatus(st, f) === x).length;
  /** Сколько карточек в списке вопросов под вид, темы и статусы. */
  const listCount = (id: string) =>
    basePool(st, topics, [id]).filter(
      (f) => f.unit.list === id && (allStatuses || statuses.includes(cardStatus(st, f))),
    ).length;
  /** Сколько карточек в теме под вид, список и статусы — подпись в списке тем. */
  const topicCount = (id: string) =>
    basePool(st, [id]).filter(
      (f) => allStatuses || statuses.includes(cardStatus(st, f)),
    ).length;
  const fresh = (): CardSession => ({
    fk: filterKey,
    keys: buildQueue(),
    pos: 0,
    step: 0,
    updated: Date.now(),
  });

  const restoreOrFresh = (): CardSession => {
    const saved = loadSession(examId, filterKey);
    if (!saved) return fresh();

    const currentKeys = buildQueue();
    const currentSet = new Set(currentKeys);
    const done = saved.keys
      .slice(0, saved.pos)
      .filter((k) => currentSet.has(k));
    const rest = saved.keys.slice(saved.pos).filter((k) => currentSet.has(k));
    const seen = new Set([...done, ...rest]);
    const added = currentKeys.filter((k) => !seen.has(k));
    const keys = [...done, ...rest, ...added];
    const pos = done.length;
    const step = saved.keys[saved.pos] === keys[pos] ? saved.step : 0;

    return { ...saved, keys, pos, step };
  };

  const [state, setState] = useState<{ scope: string; session: CardSession }>(
    () => ({
      scope: sessionScope,
      session: restoreOrFresh(),
    }),
  );

  // Сменились фильтры или экзамен — берём сохранённую для них сессию (с актуализацией) или начинаем новую.
  if (state.scope !== sessionScope) {
    setState({ scope: sessionScope, session: restoreOrFresh() });
  }

  const session = state.session;
  const setSession = (next: CardSession | ((s: CardSession) => CardSession)) =>
    setState((prev) => ({
      ...prev,
      session: typeof next === "function" ? next(prev.session) : next,
    }));

  useEffect(() => {
    saveSession(examId, session);
  }, [examId, session]);

  const queue = session.keys
    .map((k) => cat.facetByKey.get(k))
    .filter((f): f is Facet => !!f);
  const pos = session.pos;
  const step = session.step;
  const setStep = (v: number | ((x: number) => number)) =>
    setSession((s) => ({
      ...s,
      step: typeof v === "function" ? v(s.step) : v,
    }));
  const restart = () => setSession(fresh());
  // Перемешиваем ещё не пройденные карточки (с текущей включительно); пройденные остаются на месте.
  const shuffleRest = () =>
    setSession((s) => ({
      ...s,
      keys: [...s.keys.slice(0, s.pos), ...shuffle(s.keys.slice(s.pos))],
      step: 0,
    }));

  const card: Facet | undefined = queue[pos];
  const next = () => setSession((s) => ({ ...s, pos: s.pos + 1, step: 0 }));
  const prev = () =>
    setSession((s) => (s.pos > 0 ? { ...s, pos: s.pos - 1, step: 0 } : s));

  // Следующая карточка открывается с начала, а не с того места, где закончился длинный ответ.
  const cardRef = useRef<HTMLDivElement>(null);
  const cardKey = card?.key;
  useEffect(() => {
    if (cardKey) revealTop(cardRef.current);
    else window.scrollTo(0, 0);
  }, [cardKey, pos]);

  // Фокус поставлен клавишей Tab, а не остался от клика мышью: только тогда элемент в фокусе отвечает на пробел сам.
  const viaTab = useRef(false);
  const canRevealRef = useRef(false);
  canRevealRef.current =
    !!card && (isCombined(cat, card) ? step === 0 || step === 2 : step === 0);
  useEffect(() => {
    const onPointer = () => {
      viaTab.current = false;
    };
    const h = (e: KeyboardEvent) => {
      if (e.key === "Tab") viaTab.current = true;
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        prev();
        return;
      }
    };
    // Ловим раньше всех и дальше не пускаем: иначе пробел успевают обработать другие (например, расширения браузера).
    const onReveal = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!canRevealRef.current) return;
      if (e.target instanceof HTMLSelectElement) return;
      const space = e.key === " " || e.code === "Space";
      if (space || e.key === "Enter") {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest(".menu-pop, .picker-pop, .nav-open")
        )
          return;
        const el =
          e.target instanceof HTMLElement
            ? e.target.closest<HTMLElement>("a, button, input, summary")
            : null;
        // Кнопка и галочка срабатывают сами, ссылка — только по Enter: пробел на ней листал бы страницу.
        if (el && viaTab.current && (!space || el.tagName !== "A")) return;
        // Фокус остался от клика: иначе пробел повторил бы «Пропустить» или переключил галочку.
        el?.blur();
        e.preventDefault();
        e.stopPropagation();
        setStep((x) => (x === 0 || x === 2 ? x + 1 : x));
      }
    };
    window.addEventListener("keydown", h);
    window.addEventListener("keydown", onReveal, true);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("keydown", onReveal, true);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  // Свёрнутые фильтры на узком экране: какие темы, сколько карточек и, если статус выбран не весь, — какой.
  const filterSummary = [
    topicsLabel(visibleTopics, topics),
    ...(allLists ? [] : [lists.map(listTag).join(", ")]),
    ...(allStatuses
      ? []
      : [
          onlyWeak ? "слабые" : statuses.map((x) => STATUS_LABEL[x]).join(", "),
        ]),
    count(queue.length, "карточка", "карточки", "карточек"),
  ].join(", ");

  return (
    <div className="page page-side side-right">
      <h1>Карточки</h1>
      <SideFilters summary={filterSummary}>
        <div className="filters">
          <span className="side-label">Что спрашивать</span>
          <MultiSeg
            items={kindItems}
            value={kinds}
            onChange={(list) =>
              update({
                kind: list.length === kindItems.length ? null : list.join(","),
              })
            }
            label="Что спрашивать"
          >
            {(k) => KIND_LABEL[k]}
          </MultiSeg>
          <span className="side-label">Темы</span>
          <TopicPicker
            topics={visibleTopics}
            value={topics}
            onChange={(list) => update({ topic: list.join(",") })}
            counts={topicCount}
          />
        </div>
        {listItems.length > 1 && (
          <div className="filters">
            <span className="side-label">Вопрос билета</span>
            <MultiSeg
              items={listItems}
              value={lists}
              onChange={(list) =>
                update({
                  list: list.length === listItems.length ? null : list.join(","),
                })
              }
              label="Вопрос билета"
            >
              {(x) => (
                <>
                  {capitalize(listTag(x))}{" "}
                  <span className="seg-count">{listCount(x)}</span>
                </>
              )}
            </MultiSeg>
          </div>
        )}
        <div className="filters">
          <span className="side-label">Статус</span>
          <MultiSeg
            items={STATUSES}
            value={statuses}
            onChange={(list) =>
              update({
                last: null,
                status: list.length === STATUSES.length ? null : list.join(","),
              })
            }
            label="Статус"
          >
            {(x) => (
              <>
                <StatusDot status={x} /> {STATUS_LABEL[x]}{" "}
                <span className="seg-count">{statusCount(x)}</span>
              </>
            )}
          </MultiSeg>
        </div>
      </SideFilters>
      <div className="side-main">
        {queue.length === 0 ? (
          <div className="empty">
            {onlyWeak
              ? `Слабых мест не осталось — отлично! Отметь другие статусы или реши «${cat.exam.mock.title}».`
              : "Под эти фильтры ничего не подходит."}
          </div>
        ) : !card ? (
          <div className="empty">
            <h2>
              Круг пройден:{" "}
              {count(queue.length, "карточка", "карточки", "карточек")}
            </h2>
            <p>
              <button className="primary" onClick={restart}>
                Начать заново
              </button>{" "}
              <button
                onClick={() =>
                  setSession({ ...fresh(), keys: shuffle(buildQueue()) })
                }
              >
                Пройти в случайном порядке
              </button>{" "}
              <Link to={path("/mock")}>{cat.exam.mock.title} →</Link>
            </p>
          </div>
        ) : (
          <div className="card" ref={cardRef}>
            <div className="card-meta">
              <span className="card-where">
                <span className="card-pos">
                  {pos + 1} / {queue.length}
                </span>
                <span>{card.topic.title}</span>
              </span>
              <Menu label="Ещё">
                {(close) => (
                  <>
                    <button
                      onClick={() => {
                        shuffleRest();
                        close();
                      }}
                    >
                      Перемешать оставшиеся
                    </button>
                    <RestartItem
                      onRestart={() => {
                        restart();
                        close();
                      }}
                    />
                    <div className="menu-note">
                      Порядок: сначала «не знаю», затем новые, «частично»,
                      «знаю».
                    </div>
                    <div className="menu-note keys">
                      <span>
                        <kbd>пробел</kbd> показать ответ
                      </span>
                      <span>
                        <kbd>1</kbd> не знаю, <kbd>2</kbd> частично,{" "}
                        <kbd>3</kbd> знаю
                      </span>
                      <span>
                        <kbd>Esc</kbd> прошлая карточка
                      </span>
                    </div>
                  </>
                )}
              </Menu>
            </div>
            <div className="card-q">
              <div className="card-kind">
                <LevelMark level={card.level} />{" "}
                {isCombined(cat, card) ? (
                  <>
                    Формулировка{" "}
                    <StatusDot
                      status={
                        st.items[`${card.unit.id}:statement`]?.status ?? "new"
                      }
                    />{" "}
                    + доказательство{" "}
                    <StatusDot status={st.items[card.key]?.status ?? "new"} />
                  </>
                ) : (
                  <>
                    {KIND_LABEL[card.kind]}{" "}
                    <StatusDot status={st.items[card.key]?.status ?? "new"} />
                  </>
                )}
              </div>
              <h2>{card.unit.title}</h2>
              <div className="muted">{askFor(cat, card)}</div>
            </div>
            {isCombined(cat, card) ? (
              <CombinedAnswer
                card={card}
                step={step}
                setStep={setStep}
                onDone={next}
              />
            ) : step === 0 ? (
              <button className="reveal" onClick={() => setStep(1)}>
                Показать ответ <kbd>пробел</kbd>
              </button>
            ) : (
              <>
                <FacetBody unit={card.unit} kind={card.kind} />
                <UsesLinks unit={card.unit} />
                <p className="muted small">
                  Сравни со своим ответом и честно оцени:
                </p>
                <Grade itemKey={card.key} onDone={next} />
              </>
            )}
            <div className="card-foot">
              <Link
                className="small"
                to={path(`/topic/${card.topic.id}?u=${card.unit.id}`)}
              >
                Открыть в справочнике
              </Link>
              <span className="card-nav">
                {pos > 0 && (
                  <button
                    className="link small"
                    onClick={prev}
                    title="Прошлая карточка (Esc)"
                  >
                    ← Назад
                  </button>
                )}
                <button className="link small" onClick={next}>
                  Пропустить →
                </button>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function RestartItem({ onRestart }: { onRestart: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button onClick={() => setAsking(true)}>Начать заново</button>;
  return (
    <div className="menu-confirm">
      <p className="small">Порядок карточек пересоберётся: сначала слабые.</p>
      <div className="row">
        <button className="primary" onClick={onRestart}>
          Начать заново
        </button>
        <button onClick={() => setAsking(false)}>Отмена</button>
      </div>
    </div>
  );
}

/**
 * Теорема, у которой формулировка и доказательство оцениваются по отдельности (формулировка — свой вопрос билета).
 * Если формулировка отдельным вопросом не бывает, карточка теоремы одна, с одной оценкой.
 */
function isCombined(cat: Catalog, f: Facet): boolean {
  return f.kind === "proof" && cat.facetByKey.has(`${f.unit.id}:statement`);
}

const STATUS_WORD: Record<string, string> = {
  weak: "не знаю",
  shaky: "частично",
  known: "знаю",
};

/** Два блока в одной карточке: формулировка и доказательство открываются и оцениваются по отдельности. */
function CombinedAnswer({
  card,
  step,
  setStep,
  onDone,
}: {
  card: Facet;
  step: number;
  setStep: (s: number) => void;
  onDone: () => void;
}) {
  const st = useProgress();
  const stmtKey = `${card.unit.id}:statement`;
  const stmtStatus = st.items[stmtKey]?.status;
  return (
    <>
      <section className="card-part">
        <div className="label">1. Формулировка</div>
        {step === 0 ? (
          <button className="reveal" onClick={() => setStep(1)}>
            Показать формулировку <kbd>пробел</kbd>
          </button>
        ) : (
          <>
            <Md text={card.unit.statement!.text} />
            {step === 1 ? (
              <>
                <p className="muted small">Как ты знаешь формулировку?</p>
                <Grade itemKey={stmtKey} onDone={() => setStep(2)} />
              </>
            ) : (
              <p className="small muted">
                Оценка: <StatusDot status={stmtStatus ?? "new"} />{" "}
                {stmtStatus ? STATUS_WORD[stmtStatus] : "—"}{" "}
                <button className="link small" onClick={() => setStep(1)}>
                  изменить
                </button>
              </p>
            )}
          </>
        )}
      </section>
      <section className="card-part">
        <div className="label">2. Доказательство</div>
        {step < 2 ? (
          <div className="muted small">
            Сначала оцени формулировку, потом вспомни доказательство.
          </div>
        ) : step === 2 ? (
          <button className="reveal" onClick={() => setStep(3)}>
            Показать доказательство <kbd>пробел</kbd>
          </button>
        ) : (
          <>
            <FacetBody unit={card.unit} kind="proof" withStatement={false} />
            <UsesLinks unit={card.unit} />
            <p className="muted small">Как ты знаешь доказательство?</p>
            <Grade itemKey={card.key} onDone={onDone} />
          </>
        )}
      </section>
    </>
  );
}
