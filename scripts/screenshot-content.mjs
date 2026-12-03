// What the README screenshots show, in the three languages. The fake Tauri runtime of the e2e
// tests supplies the behaviour; `localize` swaps its sample texts for these. All of it was written
// for the screenshots: no textbook text.

const tex = String.raw;

const chat = (parts) =>
  [
    `${parts.start} [1]:`,
    tex`$$f'(x)=3x^2-3=3(x-1)(x+1)$$`,
    `${parts.sign} [2]:`,
    [
      tex`| $x$ | $(-\infty;-1)$ | $-1$ | $(-1;1)$ | $1$ | $(1;+\infty)$ |`,
      '|:--|:-:|:-:|:-:|:-:|:-:|',
      `| $f'(x)$ | $+$ | $0$ | $-$ | $0$ | $+$ |`,
      tex`| $f(x)$ | $\nearrow$ | max | $\searrow$ | min | $\nearrow$ |`,
    ].join('\n'),
    parts.end,
  ].join('\n\n');

export const CONTENT = {
  en: {
    notebook: 'Algebra, grade 10',
    goal: 'National exam',
    docs: { calc: 'Algebra textbook', lec: 'Problem set', word: 'My notes' },
    question: 'Where does f(x) = x³ − 3x have a maximum?',
    answer: chat({
      start: 'Start with the derivative',
      sign: 'It is zero at $x=-1$ and $x=1$. Now look at its sign on each side',
      end: 'So the maximum is at $x=-1$. **What is $f(-1)$?** Work it out, and I will check.',
    }),
    quotes: [
      'At a point of extremum inside the domain the derivative is zero or does not exist.',
      'If the derivative changes from plus to minus at a point, the function has a maximum there.',
    ],
    explain: 'It shows how fast the function changes.',
    check: {
      verdict: 'partial',
      feedback: 'You have the idea of change. Your source also says where it is measured.',
      covered: ['rate of change'],
      missing: ['at a single point', 'the tangent line'],
      misconception: null,
      hint: 'What does the slope look like at one point of the graph?',
    },
    words: {},
  },
  ru: {
    notebook: 'Алгебра, 10 класс',
    goal: 'Сдать ЕНТ',
    docs: { calc: 'Учебник алгебры', lec: 'Сборник задач', word: 'Мой конспект' },
    question: 'Где у функции f(x) = x³ − 3x максимум?',
    answer: chat({
      start: 'Начнём с производной',
      sign: 'Она равна нулю при $x=-1$ и $x=1$. Посмотрим на её знак с каждой стороны',
      end: 'Значит, максимум в точке $x=-1$. **Чему равно $f(-1)$?** Посчитайте, а я проверю.',
    }),
    quotes: [
      'В точке экстремума внутри области определения производная равна нулю или не существует.',
      'Если производная в точке меняет знак с плюса на минус, функция имеет в ней максимум.',
    ],
    explain: 'Она показывает, как быстро меняется функция.',
    check: {
      verdict: 'partial',
      feedback: 'Идея изменения верна. В источнике ещё сказано, где его измеряют.',
      covered: ['скорость изменения'],
      missing: ['в одной точке', 'касательная'],
      misconception: null,
      hint: 'Как выглядит наклон графика в одной точке?',
    },
    words: {
      Calculus: 'Производная',
      Limit: 'Предел',
      Limits: 'Пределы',
      Continuity: 'Непрерывность',
      Derivative: 'Производная',
      Derivatives: 'Правила и смысл',
      'Tangent line': 'Касательная',
      'Chain rule': 'Сложная функция',
      'Power rule': 'Степенная функция',
      Integral: 'Интеграл',
      Integrals: 'Интегралы',
      'Fundamental theorem of calculus': 'Формула Ньютона — Лейбница',
      'Fundamental theorem': 'Формула Ньютона — Лейбница',
      'Riemann sums': 'Интегральные суммы',
      Optimisation: 'Задачи на максимум',
      Series: 'Последовательности',
      'Taylor series': 'Ряд Тейлора',
      Vectors: 'Векторы',
      Matrices: 'Матрицы',
      'One-sided limits': 'Односторонние пределы',
      'Limits at infinity': 'Пределы на бесконечности',
      Definition: 'Определение',
      Rules: 'Правила',
      Applications: 'Применение',
      Review: 'Повторение',
      'Read the notes on limits': 'Прочитать конспект о пределах',
      'Do five exercises': 'Решить пять заданий',
      'Read the definition': 'Разобрать определение',
      'Work the tangent line example': 'Разобрать пример с касательной',
      'Quiz yourself': 'Пройти тест по теме',
      'Read about Riemann sums': 'Прочитать об интегральных суммах',
    },
  },
  kk: {
    notebook: 'Алгебра, 10-сынып',
    goal: 'ҰБТ тапсыру',
    docs: { calc: 'Алгебра оқулығы', lec: 'Есептер жинағы', word: 'Менің конспектім' },
    question: 'f(x) = x³ − 3x функциясының максимумы қай нүктеде?',
    answer: chat({
      start: 'Туындыдан бастайық',
      sign: 'Ол $x=-1$ және $x=1$ болғанда нөлге тең. Екі жағындағы таңбасын қарайық',
      end: 'Демек, максимум $x=-1$ нүктесінде. **$f(-1)$ неге тең?** Есептеп көріңіз, мен тексеремін.',
    }),
    quotes: [
      'Анықталу облысының ішіндегі экстремум нүктесінде туынды нөлге тең немесе жоқ болады.',
      'Егер нүктеде туынды таңбасын плюстен минусқа ауыстырса, функцияның сол нүктеде максимумы бар.',
    ],
    explain: 'Ол функцияның қаншалықты жылдам өзгеретінін көрсетеді.',
    check: {
      verdict: 'partial',
      feedback: 'Өзгеру туралы ой дұрыс. Дереккөзде оның қай жерде өлшенетіні де айтылған.',
      covered: ['өзгеру жылдамдығы'],
      missing: ['бір нүктеде', 'жанама'],
      misconception: null,
      hint: 'Графиктің бір нүктесіндегі көлбеу қалай көрінеді?',
    },
    words: {
      Calculus: 'Туынды',
      Limit: 'Шек',
      Limits: 'Шектер',
      Continuity: 'Үзіліссіздік',
      Derivative: 'Туынды',
      Derivatives: 'Ережелер мен мағынасы',
      'Tangent line': 'Жанама',
      'Chain rule': 'Күрделі функция',
      'Power rule': 'Дәрежелік функция',
      Integral: 'Интеграл',
      Integrals: 'Интегралдар',
      'Fundamental theorem of calculus': 'Ньютон — Лейбниц формуласы',
      'Fundamental theorem': 'Ньютон — Лейбниц формуласы',
      'Riemann sums': 'Интегралдық қосындылар',
      Optimisation: 'Максимумға есептер',
      Series: 'Тізбектер',
      'Taylor series': 'Тейлор қатары',
      Vectors: 'Векторлар',
      Matrices: 'Матрицалар',
      'One-sided limits': 'Біржақты шектер',
      'Limits at infinity': 'Шексіздіктегі шектер',
      Definition: 'Анықтама',
      Rules: 'Ережелер',
      Applications: 'Қолданылуы',
      Review: 'Қайталау',
      'Read the notes on limits': 'Шектер туралы конспектіні оқу',
      'Do five exercises': 'Бес тапсырма орындау',
      'Read the definition': 'Анықтаманы талдау',
      'Work the tangent line example': 'Жанама туралы мысалды талдау',
      'Quiz yourself': 'Тақырып бойынша тест тапсыру',
      'Read about Riemann sums': 'Интегралдық қосындылар туралы оқу',
      // The sample quiz has no Kazakh version of its own: the fake falls back to Russian.
      'Что измеряет производная функции?': 'Функцияның туындысы нені өлшейді?',
      'Площадь под кривой': 'Қисық астындағы ауданды',
      'Скорость изменения функции': 'Функцияның өзгеру жылдамдығын',
      'Наибольшее значение функции': 'Функцияның ең үлкен мәнін',
      'Производная показывает, как быстро функция меняется в точке.':
        'Туынды функцияның нүктеде қаншалықты жылдам өзгеретінін көрсетеді.',
    },
  },
};

/** Runs in the page after the fake runtime: rewrites what its commands return. */
export function localize({ docs, words, check }) {
  const tauri = globalThis.__TAURI_INTERNALS__;
  const invoke = tauri.invoke;
  const kinds = { calc: 'epub', lec: 'pdf', word: 'docx' };
  const rewrite = (value) => {
    if (typeof value === 'string') return words[value] ?? value;
    if (Array.isArray(value)) return value.map(rewrite);
    if (value === null || typeof value !== 'object') return value;
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]));
    const id = out.document_id ?? out.id;
    if (docs[id]) {
      out.title = docs[id];
      if (out.kind) out.kind = kinds[id];
    }
    return out;
  };
  tauri.invoke = async (cmd, args, options) =>
    cmd === 'check_explanation' ? check : rewrite(await invoke(cmd, args, options));
}
