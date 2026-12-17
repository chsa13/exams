// Типы базы знаний. Тексты — Markdown с формулами KaTeX ($...$ и $$...$$).

/** Уровень курса: basic = основной (🔴), advanced = продвинутый (⚫). */
export type Level = 'basic' | 'advanced';

/** Шкала зачёта в билете: красная (основной) и/или чёрная (продвинутый). */
export type Scale = 'red' | 'black';

/** Цвет звёздочки: шкалы уровней и цвет курса. */
export type StarColor = Scale | 'blue';

/** Грань единицы знания — то, что спрашивают отдельным вопросом. */
export type Kind = 'definition' | 'statement' | 'proof';

export interface TextFacet {
  level: Level;
  text: string;
}

export interface ProofStep {
  /** Короткое название шага — его и надо вспомнить. */
  title: string;
  body: string;
}

export interface ProofFacet {
  level: Level;
  /** Идея доказательства в одну-две строки. */
  idea: string;
  steps: ProofStep[];
}

export interface Unit {
  id: string;
  title: string;
  /** Где искать в лонгридах, например «Лонгрид 10, теорема 2». */
  source: string;
  definition?: TextFacet;
  statement?: TextFacet;
  proof?: ProofFacet;
  /** Примеры, замечания, следствия — показываются в справочнике. */
  notes?: string;
  pitfalls?: string[];
  /** id теорем из курса, на которые доказательство ссылается (их доказывать в ответе не нужно). */
  uses?: string[];
  /**
   * id лемм, которые доказательство использует и которые нужно доказать в ответе.
   * Их доказательства показываются прямо перед основными шагами.
   */
  lemmas?: string[];
  /** Вспомогательное утверждение не из списка вопросов: не попадает в билет как отдельный вопрос. */
  aux?: boolean;
  /**
   * Из какого списка вопрос (TicketLayout.proofLists), если лектор разбил вопросы на списки —
   * например, «лёгкие» и «содержательные»: билет берёт из каждого списка своё число вопросов.
   */
  list?: string;
}

export interface Topic {
  id: string;
  title: string;
  /** Номер лонгрида в «Сборнике лонгридов». */
  longread: number;
  units: Unit[];
}

export type TaskType = 'quantifiers' | 'true-false' | 'prove' | 'compute' | 'construct' | 'trace';

export interface GreQuestion {
  id: string;
  taskId: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  sample?: boolean;
}

export interface Task {
  /** Постоянный номер в исходной подборке. */
  number?: number;
  id: string;
  topic: string;
  /** Навык из списка «что нужно уметь» (Exam.skills). Без него задача — для понимания, в пробную КР не идёт. */
  skill?: string;
  /** В какие шкалы идут баллы (как цвет звёздочек в билете). */
  scales: Scale[];
  /**
   * Звёздочка сложности, как в вариантах контрольной: синяя — проще, красная — средняя, чёрная — сложнее.
   * Только у экзамена без уровней; без неё у задачи звёздочка курса (Exam.star).
   */
  star?: StarColor;
  type: TaskType;
  points: number;
  prompt: string;
  hints: string[];
  answer: string;
  source?: string;
  variant?: string;
  followUps?: [question: string, answer: string][];
}

/** Разделы сайта, которые есть у экзамена. */
export type Feature = 'topics' | 'cards' | 'proofs' | 'quant' | 'tasks' | 'mock' | 'gre';

/** Что лектор просит уметь на контрольной: отдельный фильтр в банке задач. */
export interface Skill {
  /** Значение фильтра в адресе: /<id>/tasks?skill=<id>. */
  id: string;
  title: string;
}

/** Позиция пробной контрольной: одна задача из подходящих по теме, навыку и типу. */
export interface MockSlot {
  label: string;
  topics?: string[];
  skills?: string[];
  types?: TaskType[];
  /** Баллы позиции: столько же стоит каждая подходящая задача (сверяет тест). */
  points?: number;
}

/** Список вопросов, из которого билет берёт теоремы: вопрос — формулировка вместе с доказательством. */
export interface ProofList {
  /** Значение Unit.list у вопросов этого списка. */
  id: string;
  /** Как называется позиция в билете: «Лёгкий вопрос». */
  title: string;
  /** Метка в списке доказательств: «лёгкий». */
  tag: string;
  /** Сколько вопросов из списка в билете. */
  count: number;
  /** Баллы за вопрос (формулировка и доказательство одним пунктом). */
  points: number;
}

/**
 * Состав билета коллоквиума по основному уровню: сколько определений, формулировок и доказательств
 * и какие задачи (по позиции на задачу). Без него — структура демо-билета коллоквиума по матану.
 */
export interface TicketLayout {
  definitions: number;
  statements: number;
  proofs: number;
  taskSlots: MockSlot[];
  /**
   * Баллы за каждое доказательство, если они разные (формулировка и доказательство оцениваются одним пунктом).
   * Задаёт и число доказательств — тогда proofs не используется. Без него каждое доказательство — 0,5 + 2.
   */
  proofPoints?: number[];
  /** Теоремы — из нескольких списков вопросов, по count из каждого. Задаёт и число доказательств: proofs не используется. */
  proofLists?: ProofList[];
  /** Сколько вопросов по теории надо сдать (на полный балл), чтобы засчитывались доказательства. */
  theoryGate?: number;
  /** Максимальная оценка, если баллов в билете больше (лишние — запас). */
  scoreCap?: number;
}

/**
 * Пробник. ticket — билет коллоквиума (теория + задачи, подготовка и ответ по таймеру);
 * test — письменная контрольная из задач банка: решаешь по таймеру, потом проверяешь себя.
 */
export type MockSpec =
  | { kind: 'ticket'; title: string; prepMin: number; answerMin: number; layout?: TicketLayout }
  | { kind: 'oral'; title: string; minutes: number; slotMinutes: number; slots: MockSlot[] }
  | {
      kind: 'test';
      title: string;
      minutes: number;
      slots: MockSlot[];
      /** Максимальная оценка, если баллов в работе больше (лишние — запас). */
      scoreCap?: number;
    };

/** Экзамен (коллоквиум, контрольная…) — всё, что нужно сайту, чтобы собрать для него раздел. */
export interface Exam {
  /** Часть адреса: /<id>/cards. */
  id: string;
  subject: string;
  /** «Коллоквиум», «Контрольная работа 2». */
  kind: string;
  /** Короткое название для шапки. */
  short: string;
  /** Один символ для значка. */
  icon: string;
  /** Первый и последний день проведения (ISO, YYYY-MM-DD). */
  dates: [string, string];
  /** Отдельные дни сдачи, если экзамен идёт с перерывами. */
  sessions?: string[];
  /** Когда — по-человечески: «26–30 октября», «5 ноября, 10:00–11:00». */
  when: string;
  /** Формат одной строкой: время, что можно, как сдаётся. */
  format: string;
  /** Что входит: «Лонгриды 1–15», «Темы недель 6–8». */
  scope: string;
  /** Есть ли продвинутый уровень (переключатель 🔴 / 🔴+⚫). */
  levels: boolean;
  /**
   * Звёздочка курса у экзамена без уровней — ставится там же, где 🔴/⚫ у экзаменов с уровнями.
   * Например, blue у «синей» математики (МИА), red у КР по линалу.
   */
  star?: StarColor;
  features: Feature[];
  gre?: GreQuestion[];
  mock: MockSpec;
  /** Пояснение над банком задач. */
  tasksNote: string;
  /** Что лектор просит уметь на контрольной. */
  skills?: Skill[];
  /**
   * Есть ли в билете вопросы «только формулировка». false — формулировка теоремы спрашивается только вместе
   * с доказательством: отдельной грани «формулировка» у теорем нет (текст формулировки остаётся в ответе).
   */
  statementQuestions?: boolean;
  /** Подпись к номеру темы в справочнике: «Лонгрид» (по умолчанию), «Конспект, гл.». */
  sourceLabel?: string;
  /** Страница «Как устроено»: регламент и советы, Markdown. */
  how: string;
  topics: Topic[];
  tasks: Task[];
}

export const KIND_LABEL: Record<Kind, string> = {
  definition: 'Определение',
  statement: 'Формулировка',
  proof: 'Доказательство',
};

export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  quantifiers: 'Кванторы',
  'true-false': 'Верно ли',
  prove: 'Доказать',
  compute: 'Найти',
  construct: 'Построить',
  trace: 'Разбор кода',
};

/** Строка с LaTeX без экранирования обратных слешей. */
export const md = String.raw;
