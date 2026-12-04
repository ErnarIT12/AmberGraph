import type { Page } from '@playwright/test';

export interface FakeEntOptions {
  /** The question bank is empty until a test is composed. */
  emptyBank?: boolean;
  /** The items in the bank, instead of all of them. */
  bank?: string[];
  /** The time allowed for a timed drill, instead of 2 minutes per task. */
  limitMs?: number;
  /** This many `ent_answer` calls fail with `io` before they work. */
  failAnswers?: number;
  /** Composing stops after its first batch until `ent_cancel` arrives. */
  hold?: boolean;
  /** The saved session cannot be used until it is discarded. */
  damaged?: boolean;
  /** Milliseconds a batch takes (80 by default). */
  delay?: number;
  /** Attempts finished before the app started, oldest first, in the notebook `nb-1`. */
  attempts?: FakeAttempt[];
  /** This many `ent_add_to_review` calls fail with `io` before they work. */
  failAdds?: number;
  /** This many `ent_start_test` calls fail with `io` before they work. */
  failStarts?: number;
  /** This many `ent_list_attempts` calls fail with `io` before they work. */
  failLists?: number;
  /** This many previews of chosen items fail with `io` before they work. */
  failPreviews?: number;
  /** Stems of bank items to use instead of their own, by item id. */
  stems?: Record<string, string>;
}

export interface FakeAttempt {
  /** Bank items; `i-single~2` is another copy of one, with its own task ids. */
  items: string[];
  /** Tasks answered otherwise than the key, by task id; null is skipped. The rest are right. */
  answers?: Record<string, unknown>;
  /** Time on screen by task id; 30 seconds when left out. */
  elapsed?: Record<string, number>;
  mode?: 'subject_drill' | 'topic_practice';
  /** A drill with every task of the blueprint: it passes or fails. */
  full?: boolean;
  lang?: 'ru' | 'kk';
  /** Null for an untimed test. */
  limitMs?: number | null;
  tookMs?: number;
  pauses?: { count: number; total_ms: number };
  /** Items whose cited document has since left the library. */
  gone?: string[];
}

type Kind = 'single' | 'context' | 'matching' | 'multiple';
type Args = Record<string, unknown>;
type Answer = { kind: 'single' | 'matching' | 'multiple'; selected: unknown };

type Content =
  | { kind: 'single' | 'multiple'; stem: string; options: string[] }
  | { kind: 'matching'; stem: string; left: string[]; right: string[] }
  | {
      kind: 'context';
      stimulus: string;
      questions: Array<{ id: string; stem: string; options: string[] }>;
    };

interface Internals {
  invoke: (cmd: string, args?: Args) => Promise<unknown>;
  transformCallback: (callback: (message: unknown) => void) => number;
}

/**
 * Stands in for the ENT core on top of `installFakeTauri`: a small bank in Russian or Kazakh,
 * one session per notebook and its attempts, all kept in sessionStorage so a reload resumes.
 * Keys leave it only as the real core lets them: with an answered practice task.
 */
export async function installFakeEnt(page: Page, options: FakeEntOptions = {}) {
  await page.addInitScript((opts: FakeEntOptions) => {
    const w = globalThis as unknown as {
      __TAURI_INTERNALS__: Internals;
      __fakeCalls: Array<{ cmd: string; args: unknown }>;
    };
    const internals = w.__TAURI_INTERNALS__;
    const base = internals.invoke;
    const register = internals.transformCallback;
    const callbacks = new Map<number, (message: unknown) => void>();
    internals.transformCallback = (callback) => {
      const id = register(callback);
      callbacks.set(id, callback);
      return id;
    };

    const TOPICS = {
      ru: ['Числа и вычисления', 'Уравнения и неравенства', 'Производная', 'Стереометрия'],
      kk: ['Сандар және есептеулер', 'Теңдеулер мен теңсіздіктер', 'Туынды', 'Стереометрия'],
    };
    const topics = (lang: 'ru' | 'kk') =>
      TOPICS[lang].map((title, i) => ({ id: `${i + 1}`, title }));

    const BLUEPRINT: Array<{ kind: Kind; tasks: number }> = [
      { kind: 'single', tasks: 25 },
      { kind: 'context', tasks: 5 },
      { kind: 'matching', tasks: 5 },
      { kind: 'multiple', tasks: 5 },
    ];

    interface BankItem {
      id: string;
      topic: number;
      kind: Kind;
      verified: boolean;
      content: Content;
      /** By task id. */
      keys: Record<string, Answer>;
    }
    const single = (selected: number): Answer => ({ kind: 'single', selected });
    function bank(lang: 'ru' | 'kk'): BankItem[] {
      const kk = lang === 'kk';
      return [
        {
          id: 'i-single',
          topic: 3,
          kind: 'single',
          verified: true,
          content: {
            kind: 'single',
            stem: kk
              ? '$f(x) = x^3 - 3x$ функциясының туындысын табыңыз.'
              : 'Найдите производную функции $f(x) = x^3 - 3x$.',
            options: ['$3x^2 - 3$', '$x^2 - 3$', '$3x^2$', '$3x - 3$'],
          },
          keys: { 'i-single': single(0) },
        },
        {
          id: 'i-context',
          topic: 1,
          kind: 'context',
          verified: true,
          content: {
            kind: 'context',
            stimulus: kk
              ? 'Дүкен үш күнде дәптер сатты. Мәліметтер кестеде берілген.\n\n| Күн | Саны | Бағасы, тг |\n| --- | --- | --- |\n| Дүйсенбі | 40 | 120 |\n| Сейсенбі | 55 | 120 |\n| Сәрсенбі | 25 | 150 |'
              : 'Магазин три дня продавал тетради. Данные приведены в таблице.\n\n| День | Количество | Цена, тг |\n| --- | --- | --- |\n| Понедельник | 40 | 120 |\n| Вторник | 55 | 120 |\n| Среда | 25 | 150 |',
            questions: [
              {
                id: 'q-total',
                stem: kk ? 'Барлығы неше дәптер сатылды?' : 'Сколько тетрадей продано всего?',
                options: ['95', '110', '120', '130'],
              },
              {
                id: 'q-day',
                stem: kk ? 'Қай күні түсім ең көп болды?' : 'В какой день выручка была наибольшей?',
                options: kk
                  ? ['Дүйсенбі', 'Сейсенбі', 'Сәрсенбі', 'Бірдей']
                  : ['Понедельник', 'Вторник', 'Среда', 'Одинаково'],
              },
            ],
          },
          keys: { 'q-total': single(2), 'q-day': single(1) },
        },
        {
          id: 'i-matching',
          topic: 2,
          kind: 'matching',
          verified: true,
          content: {
            kind: 'matching',
            stem: kk
              ? 'Теңдеу мен оның түбірлерін сәйкестендіріңіз.'
              : 'Установите соответствие между уравнением и его корнями.',
            left: ['$x^2 - 4 = 0$', '$x^2 - 3x = 0$'],
            right: ['$\\{0; 3\\}$', '$\\{-2; 2\\}$', '$\\{4\\}$', '$\\{-3; 0\\}$'],
          },
          keys: { 'i-matching': { kind: 'matching', selected: [1, 0] } },
        },
        {
          id: 'i-multiple',
          topic: 1,
          kind: 'multiple',
          verified: false,
          content: {
            kind: 'multiple',
            stem: kk ? 'Жай сандарды таңдаңыз.' : 'Выберите простые числа.',
            options: ['$21$', '$23$', '$27$', '$29$', '$33$', '$39$'],
          },
          keys: { 'i-multiple': { kind: 'multiple', selected: [1, 3] } },
        },
      ];
    }
    const ALL = bank('ru').map((item) => item.id);
    const baseId = (itemId: string) => itemId.split('~')[0];

    interface Task {
      id: string;
      answer: Answer | null;
      flagged: boolean;
      elapsed_ms: number;
    }
    interface Session {
      id: string;
      subject: string;
      mode: 'subject_drill' | 'topic_practice';
      lang: 'ru' | 'kk';
      started: number;
      limit_ms: number | null;
      deadline: number | null;
      remaining_ms: number | null;
      paused: boolean;
      pauses: { count: number; total_ms: number };
      pausedAt: number;
      items: string[];
      tasks: Task[];
    }
    interface Stored {
      /** The subject the bank was composed in; any subject when it is not known. */
      subject?: string;
      bank: string[];
      session: Session | null;
      attempts: Array<{ session: Session; finished: number; full?: boolean; gone?: string[] }>;
      damaged: boolean;
    }
    const read = (id: string): Stored => {
      const kept = sessionStorage.getItem(`fake-ent:${id}`);
      if (kept) return JSON.parse(kept) as Stored;
      return {
        // The attempts made before were in Mathematics, and so is the bank they drew from.
        subject: id === 'nb-1' && opts.attempts ? 'mathematics' : undefined,
        bank: opts.emptyBank ? [] : (opts.bank ?? ALL),
        session: null,
        attempts: id === 'nb-1' ? (opts.attempts ?? []).map(finishedBefore) : [],
        damaged: opts.damaged ?? false,
      };
    };
    const write = (id: string, stored: Stored) =>
      sessionStorage.setItem(`fake-ent:${id}`, JSON.stringify(stored));

    function keyed(lang: 'ru' | 'kk', itemId: string): BankItem {
      const found = bank(lang).find((item) => item.id === baseId(itemId)) as BankItem;
      const stem = opts.stems?.[found.id];
      const item = stem ? { ...found, content: { ...found.content, stem } as Content } : found;
      const copy = itemId.slice(item.id.length);
      if (!copy) return item;
      const content =
        item.content.kind === 'context'
          ? {
              ...item.content,
              questions: item.content.questions.map((q) => ({ ...q, id: q.id + copy })),
            }
          : item.content;
      const keys = Object.entries(item.keys).map(([id, key]) => [id + copy, key]);
      return { ...item, id: itemId, content, keys: Object.fromEntries(keys) };
    }

    /** A session as it was when the attempt of `seed` was submitted. */
    function finishedBefore(seed: FakeAttempt, index: number): Stored['attempts'][number] {
      const lang = seed.lang ?? 'ru';
      // A minute apart, the last one a minute ago.
      const finished = Date.now() - ((opts.attempts?.length ?? 0) - index) * 60_000;
      const took = seed.tookMs ?? 600_000;
      const pauses = seed.pauses ?? { count: 0, total_ms: 0 };
      const session: Session = {
        id: `seed-${index}`,
        subject: 'mathematics',
        mode: seed.mode ?? 'subject_drill',
        lang,
        started: finished - took - pauses.total_ms,
        limit_ms: seed.limitMs === undefined ? 4_800_000 : seed.limitMs,
        deadline: null,
        remaining_ms: null,
        paused: false,
        pauses,
        pausedAt: 0,
        items: seed.items,
        tasks: seed.items.flatMap((itemId) =>
          Object.entries(keyed(lang, itemId).keys).map(([taskId, key]) => {
            const other = seed.answers?.[taskId];
            const answer =
              other === undefined ? key : other === null ? null : { ...key, selected: other };
            return {
              id: taskId,
              answer,
              flagged: false,
              elapsed_ms: seed.elapsed?.[taskId] ?? 30000,
            };
          }),
        ),
      };
      return { session, finished, full: seed.full, gone: seed.gone };
    }

    const blank = (answer: Answer) =>
      Array.isArray(answer.selected)
        ? answer.selected.every((s) => s === null)
        : answer.selected === null;

    const worth = (key: Answer) => (key.kind === 'single' ? 1 : 2);

    function points(answer: Answer | null, key: Answer): number {
      if (!answer) return 0;
      if (key.kind === 'matching') {
        const picked = answer.selected as Array<number | null>;
        return (key.selected as number[]).filter((s, i) => picked[i] === s).length;
      }
      const same = JSON.stringify(answer.selected) === JSON.stringify(key.selected);
      return same ? (key.kind === 'multiple' ? 2 : 1) : 0;
    }

    const cites = [
      {
        n: 1,
        document_id: 'calc',
        title: 'Calculus notes',
        quote: 'It is the slope of the tangent line.',
        start_utf16: 0,
        end_utf16: 10,
        source_sha256: 'abc',
      },
    ];

    /** An item as the attempt keeps it, with its key, and a formula in every text. */
    function snapshotItem(item: BankItem, lang: 'ru' | 'kk', gone: boolean) {
      const why =
        lang === 'kk'
          ? `${item.id}: туынды $f'(x)$ жанаманың көлбеулігіне тең [1].`
          : `${item.id}: производная $f'(x)$ равна наклону касательной [1].`;
      const keys = Object.values(item.keys);
      const content =
        item.content.kind === 'context'
          ? {
              ...item.content,
              questions: item.content.questions.map((q) => ({
                ...q,
                difficulty: 'A',
                explanation: why,
                correct: item.keys[q.id].selected,
              })),
            }
          : { ...item.content, correct: keys[0].selected };
      const quote =
        lang === 'kk'
          ? "Туынды $f'(x)$ жанаманың бұрыштық коэффициенті."
          : "Производная $f'(x)$ есть угловой коэффициент касательной.";
      return {
        schema: 1,
        id: item.id,
        topic: `${item.topic}`,
        difficulty: 'A',
        lang,
        explanation: why,
        cites: [{ ...cites[0], quote, page: 84, ...(gone ? { document_id: 'removed' } : {}) }],
        content,
        verified: item.verified,
      };
    }

    /** What `ent_get_attempt` says about a finished attempt, apart from the review states. */
    function readAttempt(snapshot: Stored['attempts'][number]) {
      const { session, finished } = snapshot;
      const total = session.tasks.reduce((ms, t) => ms + t.elapsed_ms, 0);
      const items = session.items.map((itemId) => {
        const item = keyed(session.lang, itemId);
        const lines = Object.entries(item.keys).map(([taskId, key]) => {
          const task = session.tasks.find((t) => t.id === taskId) as Task;
          return {
            task_id: taskId,
            item_id: itemId,
            points: points(task.answer, key),
            maximum: worth(key),
            elapsed_ms: task.elapsed_ms,
            skipped: !task.answer,
            slow:
              session.tasks.length >= 5 &&
              task.elapsed_ms >= 60000 &&
              task.elapsed_ms * session.tasks.length >= 2 * total,
            answer: task.answer ?? {
              ...key,
              selected:
                key.kind === 'matching' ? [null, null] : key.kind === 'multiple' ? [] : null,
            },
          };
        });
        return { item, lines };
      });
      const tasks = items.flatMap((entry) => entry.lines);
      const sum = (lines: typeof tasks) => ({
        score: lines.reduce((n, t) => n + t.points, 0),
        maximum: lines.reduce((n, t) => n + t.maximum, 0),
      });
      const grouped = <K>(key: (item: BankItem) => K) =>
        [...new Set(items.map((e) => key(e.item)))].map((value) => ({
          value,
          ...sum(items.filter((e) => key(e.item) === value).flatMap((e) => e.lines)),
        }));
      const { score, maximum } = sum(tasks);
      const full = snapshot.full ?? false;
      return {
        attempt: {
          schema: 1,
          id: session.id,
          subject: session.subject,
          mode: session.mode,
          started: session.started,
          finished,
          limit_ms: session.limit_ms,
          pauses: session.pauses,
          items: items.map(({ item, lines }) => ({
            item: snapshotItem(item, session.lang, snapshot.gone?.includes(item.id) ?? false),
            results: lines.map(({ task_id, answer, points, elapsed_ms }) => ({
              task_id,
              answer,
              points,
              elapsed_ms,
              flagged: false,
            })),
          })),
        },
        results: {
          score,
          maximum,
          threshold: 5,
          full,
          passed: full ? score >= 5 : null,
          unverified: items.some((e) => !e.item.verified),
          types: grouped((item) => item.kind).map(({ value, ...of }) => ({ kind: value, ...of })),
          topics: grouped((item) => item.topic).map(({ value, ...of }) => ({
            topic: `${value}`,
            title: TOPICS[session.lang][value - 1],
            ...of,
          })),
          tasks: tasks.map((task) => ({ ...task, answer: undefined })),
          missed: [...new Set(tasks.filter((t) => t.points < t.maximum).map((t) => t.item_id))],
        },
      };
    }

    /** A task card as `ent/review.rs` writes it. */
    function reviewCard(item: BankItem, id: string, lang: 'ru' | 'kk') {
      const c = item.content;
      const q = c.kind === 'context' ? c.questions.find((q) => q.id === id)! : c;
      const options = ('right' in q ? q.right : q.options).map((s, i) => 'ABCDEF'[i] + ') ' + s);
      const rows = c.kind === 'matching' ? c.left.map((s, i) => `**${i + 1}.** ${s}`) : [];
      const selected = item.keys[id].selected as number | number[];
      const key = (Array.isArray(selected) ? selected : [selected]).map((k, i) =>
        rows[i] ? rows[i] + ' — ' + options[k] : options[k],
      );
      const explanation =
        lang === 'ru'
          ? 'Сверьте выбранные варианты с приведённым правилом.'
          : 'Таңдалған жауаптарды берілген ережемен салыстырыңыз.';
      return {
        id,
        title: q.stem,
        task: [c.kind === 'context' ? c.stimulus : '', q.stem, ...rows, ...options]
          .filter(Boolean)
          .join('\n\n'),
        definition: [...key, explanation].join('\n\n'),
        sources: [
          {
            note: 'calc',
            path: 'Sources/calc.md',
            quote: cites[0].quote,
            start: cites[0].start_utf16,
            end: cites[0].end_utf16,
          },
        ],
        aliases: [],
        requires: [] as string[],
        path: 'Concepts/' + id + '.md',
      };
    }

    function view(session: Session) {
      const items = session.items.map((itemId) => {
        const item = keyed(session.lang, itemId);
        return {
          id: item.id,
          topic: `${item.topic}`,
          topic_title: TOPICS[session.lang][item.topic - 1],
          verified: item.verified,
          content: item.content,
          tasks: Object.entries(item.keys).map(([taskId, key]) => {
            const task = session.tasks.find((t) => t.id === taskId) as Task;
            const closed = session.mode === 'topic_practice' && task.answer;
            return {
              ...task,
              ...(closed
                ? {
                    reveal: {
                      key,
                      points: points(task.answer, key),
                      explanation:
                        session.lang === 'kk'
                          ? 'Туынды жанаманың көлбеулігіне тең [1].'
                          : 'Производная равна наклону касательной [1].',
                      cites,
                    },
                  }
                : {}),
            };
          }),
        };
      });
      const { id, subject, mode, lang, started, tasks, paused } = session;
      const { limit_ms, deadline, remaining_ms, pauses } = session;
      return {
        id,
        subject,
        mode,
        lang,
        started,
        limit_ms,
        deadline,
        remaining_ms,
        paused,
        pauses,
        tasks: tasks.length,
        answered: tasks.filter((t) => t.answer).length,
        items: paused ? [] : items,
      };
    }

    function submit(stored: Stored) {
      const session = stored.session as Session;
      const expired = session.deadline !== null && Date.now() >= session.deadline;
      const finished = expired ? (session.deadline as number) : Date.now();
      stored.attempts.push({ session, finished });
      stored.session = null;
      return { state: 'finished', attempt: stored.attempts.length };
    }

    type Test = { mode: string; types?: Kind[]; count?: number; ids?: string[] };

    function chosen(stored: Stored, subject: string, request: Args) {
      const test = request.test as Test;
      const lang = request.lang as 'ru' | 'kk';
      // With the second check on, the core takes only the items that passed it.
      const usable = (item: BankItem) =>
        (!stored.subject || stored.subject === subject) &&
        stored.bank.includes(baseId(item.id)) &&
        (request.unverified === true || item.verified);
      if (test.mode === 'items') return test.ids!.map((id) => keyed(lang, id)).filter(usable);
      const all = bank(lang).filter(usable);
      return test.mode === 'subject_drill'
        ? all
        : all.filter((item) => test.types?.includes(item.kind)).slice(0, test.count);
    }

    function preview(stored: Stored, subject: string, request: Args) {
      const test = request.test as Test;
      const items = chosen(stored, subject, request);
      const wanted =
        test.mode === 'subject_drill'
          ? BLUEPRINT
          : test.mode === 'items'
            ? [...new Set(items.map((item) => item.kind))].map((kind) => ({ kind, tasks: 0 }))
            : (test.types ?? []).map((kind) => ({
                kind,
                tasks: Math.ceil((test.count ?? 0) / (test.types?.length ?? 1)),
              }));
      const types = wanted.map(({ kind, tasks }) => {
        const of = items.filter((item) => item.kind === kind);
        const have = of.reduce((n, item) => n + Object.keys(item.keys).length, 0);
        return { kind, items: of.length, tasks: have, missing: Math.max(0, tasks - have) };
      });
      const tasks = types.reduce((n, type) => n + type.tasks, 0);
      const lang = request.lang as 'ru' | 'kk';
      return {
        subject,
        items: items.length,
        tasks,
        maximum: items
          .flatMap((item) => Object.values(item.keys))
          .reduce((n, k) => n + worth(k), 0),
        unverified: items.filter((item) => !item.verified).length,
        limit_ms: request.timed ? (opts.limitMs ?? tasks * 120_000) : null,
        full: false,
        types,
        missing_topics: topics(lang).filter((t) => !items.some((item) => `${item.topic}` === t.id)),
        missing_ids: [],
      };
    }

    let failures = opts.failAnswers ?? 0;
    let failedAdds = opts.failAdds ?? 0;
    const failing = {
      ent_start_test: opts.failStarts ?? 0,
      ent_list_attempts: opts.failLists ?? 0,
      ent_preview_test: opts.failPreviews ?? 0,
    };
    /** Fails `cmd` while it has failures left. */
    function fail(cmd: keyof typeof failing) {
      if (failing[cmd] <= 0) return;
      failing[cmd] -= 1;
      throw 'io';
    }
    const cancelled = new Set<string>();

    async function generate(args: Args, stored: Stored) {
      const channel = args.onEvent as { id: number };
      const requestId = args.requestId as string;
      const id = args.notebookId as string;
      const batches = [['i-single', 'i-context'], ['i-matching'], ['i-multiple']];
      const missing = [topics(args.lang as 'ru' | 'kk')[3]];
      let index = 0;
      let accepted = 0;
      for (const [batch, ids] of batches.entries()) {
        await new Promise((resolve) => setTimeout(resolve, opts.delay ?? 80));
        while (opts.hold && batch > 0 && !cancelled.has(requestId)) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        if (cancelled.has(requestId)) break;
        stored.bank = [...new Set([...stored.bank, ...ids])];
        write(id, stored);
        accepted += ids.length;
        const dropped = batch === 0 ? [{ topic: '2', kind: 'single', reason: 'citation' }] : [];
        callbacks.get(channel.id)?.({
          message: { batch: batch + 1, batches: batches.length, accepted, dropped, missing: [] },
          index: index++,
        });
      }
      const stopped = cancelled.has(requestId);
      return {
        requested: 36,
        planned: 36,
        accepted,
        dropped: [{ topic: '2', kind: 'single', reason: 'citation' }],
        missing: stopped ? [] : missing,
        cancelled: stopped,
      };
    }

    async function ent(cmd: string, args: Args): Promise<unknown> {
      if (cmd === 'ent_cancel') {
        cancelled.add(args.requestId as string);
        return null;
      }
      if (cmd === 'ent_subject_info') {
        return {
          topics: topics(args.lang as 'ru' | 'kk'),
          tasks: 40,
          types: BLUEPRINT,
        };
      }
      const id = args.notebookId as string;
      const list = (await base('list_notebooks')) as Array<{
        id: string;
        ent_subject?: string;
        sources: string[];
      }>;
      const notebook = list.find((n) => n.id === id);
      if (!notebook) throw 'not_found';
      const stored = read(id);
      const done = (value: unknown) => {
        write(id, stored);
        return value;
      };
      const expired = () =>
        stored.session?.deadline != null && Date.now() >= stored.session.deadline;
      const open = () => ({ state: 'open', session: view(stored.session as Session) });

      switch (cmd) {
        case 'ent_preview_test':
          if (((args.request as Args).test as Test).mode === 'items') fail('ent_preview_test');
          return preview(stored, notebook.ent_subject ?? '', args.request as Args);
        case 'ent_start_test': {
          if (stored.session) throw 'session_open';
          const request = args.request as Args;
          const test = request.test as Test;
          fail('ent_start_test');
          const subject = notebook.ent_subject ?? '';
          const items = chosen(stored, subject, request);
          if (!items.length) throw 'no_items';
          const lang = request.lang as 'ru' | 'kk';
          const limit = preview(stored, subject, request).limit_ms;
          stored.session = {
            id: `session-${Date.now()}`,
            subject: notebook.ent_subject as string,
            mode: test.mode === 'subject_drill' ? 'subject_drill' : 'topic_practice',
            lang,
            started: Date.now(),
            limit_ms: limit,
            deadline: limit === null ? null : Date.now() + limit,
            remaining_ms: null,
            paused: false,
            pauses: { count: 0, total_ms: 0 },
            pausedAt: 0,
            items: items.map((item) => item.id),
            tasks: items.flatMap((item) =>
              Object.keys(item.keys).map((taskId) => ({
                id: taskId,
                answer: null,
                flagged: false,
                elapsed_ms: 0,
              })),
            ),
          };
          return done(open());
        }
        case 'ent_session':
          if (stored.damaged) return { state: 'damaged' };
          if (!stored.session) return { state: 'none' };
          return expired() ? done(submit(stored)) : open();
        case 'ent_discard':
          stored.damaged = false;
          stored.session = null;
          return done(null);
        case 'ent_list_attempts':
          fail('ent_list_attempts');
          return stored.attempts
            .map((snapshot, index) => {
              const { attempt, results } = readAttempt(snapshot);
              const { subject, mode, started, finished, limit_ms, pauses } = attempt;
              const { score, maximum, threshold, full, passed, unverified } = results;
              return {
                ...{ attempt: index + 1, subject, mode, started, finished, limit_ms, pauses },
                ...{ score, maximum, threshold, full, passed, unverified },
              };
            })
            .reverse();
        case 'ent_add_to_review':
        case 'ent_get_attempt': {
          const snapshot = stored.attempts[(args.attempt as number) - 1];
          if (!snapshot) throw 'not_found';
          const read = readAttempt(snapshot);
          const { session } = snapshot;
          const cards = JSON.parse(sessionStorage.getItem('fake-ent-cards') ?? '[]') as ReturnType<
            typeof reviewCard
          >[];
          const library = (await base('list_documents')) as { id: string }[];
          const review: Record<string, 'can_add' | 'in_review' | 'no_source'> = {};
          for (const task of read.results.tasks) {
            if (task.points === task.maximum) continue;
            const item = read.attempt.items.find((e) => e.item.id === task.item_id)!.item;
            review[task.task_id] = cards.some((c) => c.id === task.task_id)
              ? 'in_review'
              : library.some((d) => d.id === item.cites[0].document_id)
                ? 'can_add'
                : 'no_source';
          }
          if (cmd === 'ent_get_attempt') return { ...read, review };
          if (failedAdds > 0) {
            failedAdds -= 1;
            throw 'io';
          }
          const ids = args.taskIds as string[];
          if (
            !ids.length ||
            new Set(ids).size !== ids.length ||
            ids.some((id) => !Object.hasOwn(review, id))
          )
            throw 'invalid_input';
          for (const id of ids.filter((id) => review[id] === 'can_add')) {
            const line = read.results.tasks.find((t) => t.task_id === id)!;
            cards.push(reviewCard(keyed(session.lang, line.item_id), id, session.lang));
            review[id] = 'in_review';
          }
          sessionStorage.setItem('fake-ent-cards', JSON.stringify(cards));
          return review;
        }
        case 'ent_estimate': {
          if (!(await base('get_default_model'))) throw 'no_model';
          if (!notebook.sources.length) throw 'no_passages';
          const model = (await base('get_default_model')) as { provider: string; model: string };
          const local = model.provider === 'ollama';
          return {
            items: 36,
            tasks: 40,
            min_calls: 44,
            max_calls: 132,
            provider: model.provider,
            provider_name: local ? 'Ollama' : 'Anthropic',
            model: model.model,
            leaves_device: !local,
          };
        }
        case 'ent_generate':
          return generate(args, stored);
      }

      // The rest act on the open session; past its deadline they only end it.
      const session = stored.session;
      if (!session) throw 'not_found';
      if (cmd === 'ent_record_time') {
        const task = session.tasks.find((t) => t.id === args.taskId);
        if (task) task.elapsed_ms += args.elapsedMs as number;
      }
      if (expired() || cmd === 'ent_submit') return done(submit(stored));
      const task = session.tasks.find((t) => t.id === args.taskId) as Task;
      if (cmd === 'ent_answer') {
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (failures > 0) {
          failures -= 1;
          throw 'io';
        }
        const answer = args.answer as Answer;
        task.answer = blank(answer) ? null : answer;
      }
      if (cmd === 'ent_flag') task.flagged = args.flagged as boolean;
      if (cmd === 'ent_pause' && !session.paused && session.deadline !== null) {
        session.paused = true;
        session.pausedAt = Date.now();
        session.remaining_ms = session.deadline - Date.now();
        session.deadline = null;
      }
      if (cmd === 'ent_resume' && session.paused) {
        session.paused = false;
        session.deadline = Date.now() + (session.remaining_ms as number);
        session.remaining_ms = null;
        session.pauses.count += 1;
        session.pauses.total_ms += Date.now() - session.pausedAt;
      }
      return done(open());
    }

    internals.invoke = (cmd, args = {}) => {
      if (!cmd.startsWith('ent_')) return base(cmd, args);
      w.__fakeCalls.push({ cmd, args });
      return ent(cmd, args);
    };
  }, options);
}
