import type { Page } from '@playwright/test';
import { installFakeEnt, type FakeEntOptions } from './fakeEnt';

export interface FakeOptions {
  /** Notes already in the library when the app starts. */
  skipped?: Array<{ path: string; error: string }>;
  seeded?: boolean;
  /** The ENT commands (`fakeEnt.ts`), which come with `notebooks`. */
  ent?: FakeEntOptions;
  /** A Word and a PowerPoint file can be imported (/Users/demo/Course/lecture.docx and deck.pptx). */
  formats?: boolean;
  /** The AI commands. Omit for a fresh install with nothing connected. */
  ai?: {
    /** Providers that already have a key (or, for local ones, answered once). */
    connected?: string[];
    /** The stream stops after its first chunk until `cancel_chat` arrives. */
    holdStream?: boolean;
    /** Provider id to the error code its connection test fails with. */
    failing?: Record<string, string>;
    /** `list_providers` reports the system keychain as unavailable. */
    keychainUnavailable?: boolean;
  };
  /**
   * The Graph screen: twelve concepts about calculus, connected and anchored in the `calc` note
   * (use with `seeded`), with `concept_memory` answers. Two have no links.
   */
  graph?: boolean;
  /** The library also holds `physics`, an imported PDF textbook with pages 44 and 45. */
  book?: boolean;
  /**
   * The learning session (use with `seeded`): six calculus concepts, two due, one new and
   * unlocked, two locked behind Derivative, with `concept_memory` that `record_review` moves.
   * `check_explanation` judges by keyword: "half" (or "полов") is partial, "wrong" incorrect, "boom" fails
   * with `timeout`, anything else is correct.
   */
  session?: {
    /** No default model is chosen: the session is a self-check. */
    noModel?: boolean;
    /** The default model is Ollama. */
    local?: boolean;
    /** `record_review` rejects once with `{ kind: 'worker_failed' }`, like the scheduler, then works. */
    failRecordOnce?: boolean;
  };
  /**
   * The concept commands. Omit to leave them unanswered. With it, the library also holds a
   * Russian note (`bio`) next to the English one (`calc`), both with scripted concepts.
   */
  concepts?: {
    /** The run waits after its first part until `cancel_extraction` arrives. */
    hold?: boolean;
    /** Second and later runs wait before their first part until `cancel_extraction` arrives. */
    holdBefore?: boolean;
    /** This part (counted from 0) cannot be read: `part_failed`, no candidates. */
    failPart?: number;
    /** No default model is chosen: the plan has no provider and the run fails with `no_model`. */
    noModel?: boolean;
    /** The default model runs on this device (Ollama). */
    local?: boolean;
    /** Parts in the plan, instead of one per scripted concept. */
    parts?: number;
    /** The first run rejects with this code after its first part (a draft is kept). */
    failWith?: string;
    /** The library already holds the concepts of `bio`. */
    saved?: boolean;
  };
  /**
   * The notebook commands (use with `seeded` for library documents). The tutor answers with two
   * cited passages from the notebook's sources, in Russian when the question has Cyrillic, and
   * stores `<preference>` notes when the question mentions "short".
   */
  notebooks?: {
    /** Notebooks that already exist; `examDays` counts from today. */
    seed?: Array<{
      title: string;
      goal?: string;
      examDays?: number;
      sources?: string[];
      preferences?: string[];
      excluded?: string[];
      /** The ENT subject saved in the notebook. */
      subject?: string;
      chats?: Array<{ title: string; mode?: 'tutor' | 'reference'; turns: SeedTurn[] }>;
    }>;
    /** The reply stops after its first chunk until `cancel_chat` arrives. */
    hold?: boolean;
    /** The reply waits before its first chunk until `cancel_chat` arrives. */
    holdBefore?: boolean;
    /** The first message is refused with this code before anything streams. */
    failWith?: string;
    /** `local`: the default model is Ollama; `none`: no default model. Cloud (Anthropic) otherwise. */
    model?: 'local' | 'none';
    /** The search model is already on disk and every chunk embedded. */
    modelReady?: boolean;
    /** Download and indexing wait after their first step until `window.__fakeRelease()`. */
    pauseModel?: boolean;
    /**
     * Studio items are made in memory and kept in sessionStorage. The notebook title picks the
     * language of what is made: Cyrillic gives Russian (quiz), Kazakh letters give Kazakh (cards).
     */
    studio?: {
      /** Generating waits until `cancel_chat` arrives. */
      hold?: boolean;
      /** Milliseconds a generation takes (80 by default). */
      delay?: number;
    };
    /** Milliseconds between the chunks of a tutor reply (40 by default). */
    chunkDelay?: number;
  };
}

/** A turn of a seeded chat; the fake fills in the passage titles and offsets. */
interface SeedTurn {
  role: 'user' | 'tutor';
  text: string;
  sources?: Array<{ n: number; document_id: string; quote: string }>;
}

interface FakeWindow {
  __TAURI_INTERNALS__?: unknown;
  __TAURI_EVENT_PLUGIN_INTERNALS__?: unknown;
  __fakeEmit?: (event: string, payload: unknown) => void;
  __fakeCalls?: Array<{ cmd: string; args: unknown }>;
  /** Lets a paused model download or indexing run take its next step. */
  __fakeRelease?: () => void;
}

/**
 * Stands in for the Rust side: a tiny in-memory library behind `__TAURI_INTERNALS__.invoke`,
 * enough for the screens to run in plain Chromium. `window.__fakeEmit` delivers native events
 * (drag and drop); `window.__fakeCalls` records every command.
 */
export async function installFakeTauri(page: Page, options: FakeOptions = {}) {
  await page.addInitScript((opts: FakeOptions) => {
    const w = globalThis as unknown as FakeWindow;
    const NOTE_A =
      '---\nid: calc\ntitle: Calculus notes\nkind: md\n---\n' +
      'Limits 😀 and continuity.\n\nThe derivative measures how fast a function changes. ' +
      'It is the slope of the tangent line.\n';
    const NOTE_B = 'Лекция о производной: скорость изменения функции.\n';
    const catalogue = [
      {
        id: 'calc',
        title: 'Calculus notes',
        path: 'Sources/calc.md',
        kind: 'md',
        text: NOTE_A,
        source: '/Users/demo/Course/calculus.md',
      },
      {
        id: 'lec',
        title: 'Лекция 2',
        path: 'Sources/lec.txt',
        kind: 'txt',
        text: NOTE_B,
        source: '/Users/demo/Course/lecture.txt',
      },
    ];
    const NOTE_BIO =
      '---\nid: bio\ntitle: Фотосинтез\nkind: md\n---\n' +
      'Фотосинтез — это процесс образования органических веществ из углекислого газа и воды на свету. ' +
      'Он идёт в хлоропластах — клеточных органеллах, которые содержат хлорофилл.\n\n' +
      'Хлорофилл поглощает красный и синий свет. ' +
      'Поглощённая энергия запускает световые реакции, в которых образуются АТФ и кислород.\n\n' +
      'В темновой фазе цикл Кальвина использует АТФ, чтобы связать углекислый газ в глюкозу.\n';
    if (opts.concepts) {
      catalogue.push({
        id: 'bio',
        title: 'Фотосинтез',
        path: 'Sources/bio.md',
        kind: 'md',
        text: NOTE_BIO,
        source: '/Users/demo/Course/photosynthesis.md',
      });
    }
    if (opts.formats) {
      for (const [id, kind, title] of [
        ['word', 'docx', 'Lecture 3'],
        ['deck', 'pptx', 'Cell biology'],
      ]) {
        catalogue.push({
          id,
          title,
          path: `Sources/${id}.md`,
          kind,
          text: `---\nid: ${id}\ntitle: ${title}\nkind: ${kind}\n---\n# ${title}\n`,
          source: `/Users/demo/Course/${id === 'word' ? 'lecture.docx' : 'deck.pptx'}`,
        });
      }
    }
    if (opts.book) {
      catalogue.push({
        id: 'physics',
        title: 'Physics 10',
        path: 'Sources/physics.md',
        kind: 'pdf',
        text:
          '---\nid: 00000000-0000-4000-8000-000000000045\ntitle: Physics 10\nsource_sha256: x\nimported_at: 0\nkind: pdf\n---\n' +
          '<!-- page 44 -->\n§ 12. Light\n\nLight is an electromagnetic wave. In a vacuum it travels at\n' +
          '<!-- page 45 -->\nabout three hundred thousand kilometres per second.\n\n' +
          'In water and glass it is slower.\n',
        source: '/Users/demo/Course/physics.pdf',
      });
    }
    /** The pages on which the text between two offsets of a note starts and ends. */
    const pagesIn = (text: string, start: number, end: number) => {
      const at = (offset: number) => {
        const found = [...text.slice(0, offset).matchAll(/<!-- page (\d+) -->/g)].pop();
        return found ? Number(found[1]) : undefined;
      };
      return { page: at(start), page_end: at(end) };
    };
    let documents = opts.seeded ? [...catalogue] : [];
    let vault = '/Users/demo/Documents/Amber';
    const calls: Array<{ cmd: string; args: unknown }> = [];
    const callbacks = new Map<number, (message: unknown) => void>();
    const listeners = new Map<string, number>();
    let nextId = 1;

    w.__fakeCalls = calls;
    w.__fakeEmit = (event, payload) => {
      const id = listeners.get(event);
      if (id !== undefined) callbacks.get(id)?.({ event, id, payload });
    };
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };

    const ai = opts.ai ?? {};
    const aiConnected = new Set(ai.connected ?? []);
    let aiDefault: { provider: string; model: string } | null = null;
    const aiBases: Record<string, string> = {};
    const cancelled = new Set<string>();
    let nextChat = 1;
    const aiProviders: Array<[string, string, 'api_key' | 'local']> = [
      ['openai', 'OpenAI', 'api_key'],
      ['anthropic', 'Anthropic', 'api_key'],
      ['gemini', 'Google Gemini', 'api_key'],
      ['xai', 'xAI Grok', 'api_key'],
      ['deepseek', 'DeepSeek', 'api_key'],
      ['openrouter', 'OpenRouter', 'api_key'],
      ['ollama', 'Ollama', 'local'],
      ['lmstudio', 'LM Studio', 'local'],
    ];
    const aiModels: Record<string, string[]> = {
      openai: ['gpt-4o', 'o3-mini'],
      anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
      ollama: ['llama3.2:3b'],
    };
    const claudeNames: Record<string, string> = {
      'claude-opus-5-5': 'Claude Opus 5.5',
      'claude-sonnet-5-5': 'Claude Sonnet 5.5',
      'claude-haiku-5-5': 'Claude Haiku 5.5',
    };
    const aiModelList = (id: string) =>
      (aiModels[id] ?? ['model-1']).map((model) => ({
        id: model,
        name: claudeNames[model] ?? model,
        recommended: id === 'anthropic',
      }));
    const defaultBase = (id: string) =>
      id === 'lmstudio' ? 'http://localhost:1234/v1' : 'http://localhost:11434/v1';
    const aiInfo = ([id, name, kind]: (typeof aiProviders)[number]) => ({
      id,
      name,
      kind,
      protocol: id === 'anthropic' ? 'anthropic' : 'openai_compatible',
      default_base_url: defaultBase(id),
      key_url: `https://keys.example/${id}`,
      key_required: kind === 'api_key',
      has_key: kind === 'api_key' && aiConnected.has(id),
      base_url: aiBases[id] ?? defaultBase(id),
      enabled: aiConnected.has(id),
    });
    const aiStream = async (args: Record<string, unknown>) => {
      const channel = args.onEvent as { id: number };
      const id = `req-${nextChat++}`;
      const events: unknown[] = ['Hello ', 'from ', 'Amber.'].map((text) => ({
        type: 'delta',
        text,
      }));
      void (async () => {
        let index = 0;
        const send = (message: unknown) => callbacks.get(channel.id)?.({ message, index: index++ });
        for (const event of events) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          if (cancelled.has(id)) break;
          send(event);
          while (ai.holdStream && !cancelled.has(id)) {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
        }
        const stop = cancelled.has(id) ? 'cancelled' : 'end_turn';
        send({ type: 'done', usage: null, stop_reason: stop });
      })();
      return id;
    };

    // Concepts: scripted candidates per note, an in-memory vault and one draft per note.
    interface Scripted {
      title: string;
      definition: string;
      quote: string;
      requires: string[];
      existing?: string;
      duplicate?: boolean;
    }
    const script: Record<string, Scripted[][]> = {
      calc: [
        [
          {
            title: 'Limit',
            definition: 'The value a function approaches as its input gets close to a point.',
            quote: 'Limits 😀 and continuity.',
            requires: [],
          },
        ],
        [
          {
            title: 'Derivative',
            definition: 'How fast a function changes at a point: the slope of its tangent line.',
            quote: 'The derivative measures how fast a function changes.',
            requires: ['Limit'],
            existing: 'c-deriv',
          },
        ],
        [
          {
            title: 'Tangent line',
            definition:
              'A straight line that touches a curve at one point and has the same slope there.',
            quote: 'It is the slope of the tangent line.',
            requires: ['Derivative'],
          },
        ],
      ],
      bio: [
        [
          {
            title: 'Фотосинтез',
            definition:
              'Процесс, в котором растения на свету превращают углекислый газ и воду в органические вещества и кислород.',
            quote:
              'Фотосинтез — это процесс образования органических веществ из углекислого газа и воды на свету.',
            requires: ['Хлорофилл', 'Световые реакции'],
          },
          {
            title: 'Хлоропласт',
            definition: 'Органелла растительной клетки, в которой идёт фотосинтез.',
            quote: 'Он идёт в хлоропластах — клеточных органеллах, которые содержат хлорофилл.',
            requires: [],
          },
        ],
        [
          {
            title: 'Хлорофилл',
            definition: 'Зелёный пигмент, который поглощает красный и синий свет.',
            quote: 'Хлорофилл поглощает красный и синий свет.',
            requires: [],
            existing: 'c-chl',
          },
          {
            title: 'Световые реакции',
            definition: 'Стадия фотосинтеза, где энергия света превращается в АТФ и кислород.',
            quote:
              'Поглощённая энергия запускает световые реакции, в которых образуются АТФ и кислород.',
            requires: ['Хлорофилл'],
          },
        ],
        [
          {
            title: 'Цикл Кальвина',
            definition:
              'Темновая стадия, где АТФ используется для связывания углекислого газа в глюкозу.',
            quote:
              'В темновой фазе цикл Кальвина использует АТФ, чтобы связать углекислый газ в глюкозу.',
            requires: ['Световые реакции'],
            existing: 'c-calvin',
            duplicate: true,
          },
        ],
      ],
    };
    const cx = opts.concepts ?? {};
    interface FakeConcept {
      id: string;
      title: string;
      aliases: string[];
      task?: string;
      definition: string;
      requires: string[];
      sources: Array<{ note: string; path: string; quote: string; start: number; end: number }>;
      path: string;
    }
    const vaultConcept = (id: string, title: string, note = 'other'): FakeConcept => ({
      id,
      title,
      aliases: [],
      definition: `${title}.`,
      requires: [],
      sources: [{ note, path: `Sources/${note}.md`, quote: title, start: 0, end: title.length }],
      path: `Concepts/${title}.md`,
    });
    let concepts: FakeConcept[] = opts.concepts
      ? [vaultConcept('c-deriv', 'Derivative'), vaultConcept('c-chl', 'Хлорофилл')]
      : [];
    // The Graph screen: id, title, requires (ids), quote in `calc`, retrievability, days to review.
    type GraphRow = [string, string, string[], string, number | null, number];
    const graphRows: GraphRow[] = [
      ['g-limit', 'Limit', [], 'Limits 😀 and continuity.', 0.96, 9],
      ['g-cont', 'Continuity', ['g-limit'], 'continuity', 0.91, 6],
      [
        'g-deriv',
        'Derivative',
        ['g-limit', 'g-cont'],
        'The derivative measures how fast a function changes.',
        0.72,
        2,
      ],
      ['g-tan', 'Tangent line', ['g-deriv'], 'the slope of the tangent line', 0.55, 1],
      ['g-chain', 'Chain rule', ['g-deriv'], 'how fast a function changes', 0.84, 4],
      ['g-int', 'Integral', ['g-deriv'], 'Limits', 0.4, 0],
      ['g-ftc', 'Fundamental theorem of calculus', ['g-deriv', 'g-int'], 'Limits', null, 0],
      ['g-opt', 'Optimisation', ['g-deriv', 'g-tan'], 'slope', null, 0],
      ['g-series', 'Series', ['g-limit'], 'Limits', 0.66, 3],
      ['g-taylor', 'Taylor series', ['g-series', 'g-deriv'], 'derivative', null, 0],
      ['g-vec', 'Vectors', [], 'Limits', 0.3, 0],
      ['g-mat', 'Matrices', [], 'Limits', null, 0],
    ];
    // Vectors and Matrices come from the lecture, the rest from the calculus notes.
    const anchorIn = (quote: string, note = 'calc') => ({
      note,
      path: `Sources/${note}.md`,
      quote,
      start: NOTE_A.indexOf(quote),
      end: NOTE_A.indexOf(quote) + quote.length,
    });
    if (opts.graph) {
      concepts = graphRows.map(([id, title, requires, quote]) => ({
        id,
        title,
        aliases: [],
        definition: `${title} is explained in the calculus notes.`,
        requires,
        sources: [anchorIn(quote, id === 'g-vec' || id === 'g-mat' ? 'lec' : 'calc')],
        path: `Concepts/${title}.md`,
      }));
    }
    // The learning session: [id, title, requires, quote, retrievability, due in seconds from now].
    const sx = opts.session;
    type SessionRow = [string, string, string[], string, number | null, number];
    const sessionRows: SessionRow[] = [
      ['s-limit', 'Limit', [], 'Limits 😀 and continuity.', 0.95, 9 * 86400],
      [
        's-deriv',
        'Derivative',
        ['s-limit'],
        'The derivative measures how fast a function changes.',
        0.35,
        -86400,
      ],
      ['s-tan', 'Tangent line', ['s-deriv'], 'the slope of the tangent line', 0.6, -3600],
      ['s-int', 'Integral', ['s-deriv'], 'Limits', null, 0],
      ['s-chain', 'Chain rule', ['s-deriv'], 'how fast a function changes', null, 0],
      ['s-vec', 'Vectors', [], 'Limits', null, 0],
    ];
    const live: Record<string, { r: number | null; due: number | null; reviews: number }> = {};
    if (sx) {
      const start = Math.floor(Date.now() / 1000);
      for (const [id, , , , r, due] of sessionRows) {
        live[id] = { r, due: r === null ? null : start + due, reviews: r === null ? 0 : 3 };
      }
      concepts = sessionRows.map(([id, title, requires, quote]) => ({
        id,
        title,
        aliases: [],
        definition: `${title} is explained in the calculus notes.`,
        requires,
        sources: [anchorIn(quote)],
        path: `Concepts/${title}.md`,
      }));
      if (!sx.noModel) {
        const id = sx.local ? 'ollama' : 'anthropic';
        aiConnected.add(id);
        aiDefault = sx.local
          ? { provider: 'ollama', model: 'llama3.2:3b' }
          : { provider: 'anthropic', model: 'claude-sonnet-5-5' };
      }
    }
    const previewTimes = () => {
      const now = Math.floor(Date.now() / 1000);
      return { again: now + 600, hard: now + 86400, good: now + 3 * 86400, easy: now + 7 * 86400 };
    };
    let recordFailed = false;
    const checkAnswer = (answer: string, hints: string[]) => {
      const text = answer.toLowerCase();
      if (text.includes('boom')) throw 'timeout';
      if (text.includes('полов')) {
        return {
          verdict: 'partial',
          feedback: 'Идея изменения у вас есть, но не сказано, относительно чего она измеряется.',
          covered: ['скорость изменения'],
          missing: ['касательная', 'в одной точке'],
          misconception: null,
          hint: 'Как выглядит наклон графика в одной точке?',
        };
      }
      if (text.includes('half')) {
        return {
          verdict: 'partial',
          feedback: 'You have the idea of change, but not what it is measured against.',
          covered: ['rate of change'],
          missing: ['the tangent line', 'at a single point'],
          misconception: null,
          hint:
            hints.length === 0
              ? 'What does the slope at one point look like on the graph?'
              : 'Think of a line that only touches the curve.',
        };
      }
      if (text.includes('wrong')) {
        return {
          verdict: 'incorrect',
          feedback: 'The answer does not match your notes.',
          covered: [],
          missing: ['rate of change'],
          misconception: 'A derivative is not an area.',
          hint: 'Start from how fast something changes.',
        };
      }
      return {
        verdict: 'correct',
        feedback: 'This matches your notes.',
        covered: ['rate of change', 'tangent slope'],
        missing: [],
        misconception: null,
        hint: null,
      };
    };
    const drafts = new Map<string, Record<string, unknown>>();
    const cancelledRuns = new Set<string>();
    const planFor = (documentId: string) => {
      const doc = catalogue.find((d) => d.id === documentId);
      if (!doc) throw 'not_found';
      const local = cx.local === true;
      return {
        words: doc.text.split(/\s+/).filter(Boolean).length,
        parts: cx.parts ?? (script[documentId]?.length || 1),
        provider: cx.noModel
          ? null
          : local
            ? { id: 'ollama', name: 'Ollama', local: true }
            : { id: 'anthropic', name: 'Anthropic', local: false },
        model: cx.noModel ? null : local ? 'llama3.2:3b' : 'claude-sonnet-5-5',
      };
    };
    const candidatesOf = (documentId: string, part: number) => {
      const doc = catalogue.find((d) => d.id === documentId);
      return (script[documentId]?.[part] ?? []).map((item, index) => {
        const start = doc?.text.indexOf(item.quote) ?? -1;
        return {
          key: `${documentId}-${part}-${index}`,
          title: item.title,
          definition: item.definition,
          quote: item.quote,
          start,
          end: start + item.quote.length,
          requires: item.requires,
          part,
          existing: item.existing ?? null,
          duplicate: item.duplicate ?? false,
        };
      });
    };
    let runs = 0;
    const running = new Set<string>();
    const extract = async (args: Record<string, unknown>) => {
      const documentId = args.documentId as string;
      const requestId = args.requestId as string;
      const channel = args.onEvent as { id: number };
      if (cx.noModel) throw 'no_model';
      const plan = planFor(documentId);
      const run = ++runs;
      let index = 0;
      const send = (message: unknown) => callbacks.get(channel.id)?.({ message, index: index++ });
      const pause = () => new Promise((resolve) => setTimeout(resolve, 90));
      const stopped = () => cancelledRuns.has(requestId);
      const found: Array<ReturnType<typeof candidatesOf>[number]> = [];
      const failedParts: number[] = [];
      let skipped = 0;
      let doneParts = 0;
      let failure: string | null = null;
      const draftNow = (finished: boolean) => ({
        document_id: documentId,
        candidates: found,
        skipped,
        parts: plan.parts,
        failed_parts: failedParts,
        finished,
        provider: plan.provider?.id ?? '',
        model: plan.model ?? '',
        created_at: 1,
      });
      running.add(documentId);
      try {
        send({ type: 'started', parts: plan.parts });
        while (cx.holdBefore && run > 1 && !stopped()) await pause();
        for (let part = 0; part < plan.parts && !stopped(); part++) {
          await pause();
          if (stopped()) break;
          send({ type: 'part', index: part });
          await pause();
          if (stopped()) break;
          if (cx.failPart === part) {
            failedParts.push(part);
            send({ type: 'part_failed', index: part, error: 'bad_response' });
          } else {
            const items = candidatesOf(documentId, part);
            found.push(...items);
            send({ type: 'candidates', items });
          }
          doneParts += 1;
          // Like the backend: the draft is on disk after every part.
          drafts.set(documentId, draftNow(false));
          if (cx.failWith && run === 1 && part === 0) {
            failure = cx.failWith;
            break;
          }
          while (cx.hold && part === 0 && !stopped()) await pause();
        }
        if (failure) throw failure;
        const finished = !stopped();
        if (finished) {
          skipped = found.length > 0 ? 1 : 0;
          send({ type: 'done', found: found.length, skipped, failed_parts: failedParts });
          drafts.set(documentId, draftNow(true));
        } else if (doneParts > 0) {
          drafts.set(documentId, draftNow(false));
        }
        // Stopped before any part finished: nothing is saved and an earlier draft stays.
        return draftNow(finished);
      } finally {
        running.delete(documentId);
      }
    };
    const saveConcepts = (documentId: string, accepted: Array<Record<string, unknown>>) => {
      if (running.has(documentId)) throw 'busy';
      const doc = catalogue.find((d) => d.id === documentId);
      for (const item of accepted) {
        const anchor = {
          note: documentId,
          path: doc?.path ?? '',
          quote: item.quote as string,
          start: item.start as number,
          end: item.end as number,
        };
        const target = concepts.find(
          (c) =>
            c.id === item.existing || c.title.toLowerCase() === String(item.title).toLowerCase(),
        );
        if (target) {
          target.sources.push(anchor);
        } else {
          concepts.push({
            id: `c-${concepts.length + 1}`,
            title: item.title as string,
            aliases: [],
            definition: item.definition as string,
            requires: item.requires as string[],
            sources: [anchor],
            path: `Concepts/${item.title}.md`,
          });
        }
      }
      drafts.delete(documentId);
      return concepts;
    };
    if (opts.concepts) {
      // Already in the vault, and already anchored where `bio` explains it.
      const [calvin] = candidatesOf('bio', 2);
      const anchor = { note: 'bio', path: 'Sources/bio.md', quote: calvin.quote };
      concepts.push({
        ...vaultConcept('c-calvin', calvin.title),
        sources: [{ ...anchor, start: calvin.start, end: calvin.end }],
      });
    }
    if (cx.saved) {
      saveConcepts(
        'bio',
        [0, 1, 2].flatMap((part) => candidatesOf('bio', part)).filter((c) => !c.duplicate),
      );
    }

    // Notebooks: an in-memory notebook list, chats and a tutor that cites the notebook's sources.
    const nx = opts.notebooks;
    interface FakeChat {
      id: string;
      title: string;
      created: string;
      mode: 'tutor' | 'reference';
      turns: Array<{ role: string; text: string; sources: unknown[] }>;
    }
    interface FakeNotebook {
      id: string;
      title: string;
      goal: string;
      exam_date: string | null;
      sources: string[];
      excluded_sources: string[];
      preferences: string[];
      notes: string;
      path: string;
      created: string;
      updated: string;
      ent_subject?: string;
    }
    const notebooks: FakeNotebook[] = [];
    const chatsOf: Record<string, FakeChat[]> = {};
    // Chat ids are 8 hex digits, like the backend's.
    const chatIdOf = (notebook: number, chat: number) =>
      `c0de${String(notebook + 1).padStart(2, '0')}${String(chat + 1).padStart(2, '0')}`;
    const passage = (documentId: string, quote: string, n: number) => {
      const doc = catalogue.find((d) => d.id === documentId);
      const text = doc?.text ?? '';
      // A quote of the book may run over the break onto page 45.
      const saved = text.includes(quote) ? quote : quote.replace('\n', '\n<!-- page 45 -->\n');
      const start = text.indexOf(saved);
      return {
        n,
        document_id: documentId,
        title: doc?.title ?? '',
        quote,
        start_utf16: start,
        end_utf16: start + saved.length,
        ...pagesIn(text, start, start + saved.length),
      };
    };
    const dayString = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    for (const [index, seed] of (nx?.seed ?? []).entries()) {
      const id = `nb-${index + 1}`;
      notebooks.push({
        id,
        title: seed.title,
        goal: seed.goal ?? '',
        exam_date: seed.examDays === undefined ? null : dayString(seed.examDays),
        sources: seed.sources ?? [],
        excluded_sources: seed.excluded ?? [],
        preferences: seed.preferences ?? [],
        notes: '',
        path: `Notebooks/${seed.title}`,
        ent_subject: seed.subject,
        created: `2026-11-0${index + 1}T09:00:00Z`,
        updated: `2026-11-1${index + 1}T09:00:00Z`,
      });
      chatsOf[id] = (seed.chats ?? []).map((chat, i) => ({
        id: chatIdOf(index, i),
        title: chat.title,
        created: `2026-11-0${i + 1}T10:00:00Z`,
        mode: chat.mode ?? 'tutor',
        turns: chat.turns.map((turn) => ({
          role: turn.role,
          text: turn.text,
          sources: (turn.sources ?? []).map((src) => passage(src.document_id, src.quote, src.n)),
        })),
      }));
    }
    if (nx) {
      if (nx.model !== 'none') {
        const local = nx.model === 'local';
        aiConnected.add(local ? 'ollama' : 'anthropic');
        aiDefault = local
          ? { provider: 'ollama', model: 'llama3.2:3b' }
          : { provider: 'anthropic', model: 'claude-sonnet-5-5' };
      }
    }
    const CHUNKS_TOTAL = 1200;
    const model = {
      downloaded: nx?.modelReady === true,
      embedded: nx?.modelReady ? CHUNKS_TOTAL : 340,
    };
    let released = false;
    w.__fakeRelease = () => {
      released = true;
    };
    const pauseStep = async () => {
      while (nx?.pauseModel && !released) await new Promise((resolve) => setTimeout(resolve, 20));
      released = false;
    };
    const runProgress = async (
      args: Record<string, unknown>,
      steps: number[],
      total: number,
      apply: (done: number) => void,
    ) => {
      const channel = args.onProgress as { id: number };
      let index = 0;
      const send = (message: unknown) => callbacks.get(channel.id)?.({ message, index: index++ });
      for (const [i, fraction] of steps.entries()) {
        await new Promise((resolve) => setTimeout(resolve, 60));
        const done = Math.ceil(total * fraction);
        apply(done);
        send({ type: 'progress', done, total });
        if (i === 0) await pauseStep();
      }
      send({ type: 'done', cancelled: false });
      return null;
    };
    let tutorFailed = false;
    const tutorSend = async (args: Record<string, unknown>) => {
      const nb = notebooks.find((n) => n.id === args.notebookId);
      if (!nb) throw 'not_found';
      if (nx?.failWith && !tutorFailed) {
        tutorFailed = true;
        throw nx.failWith;
      }
      const message = String(args.message);
      const requestId = args.requestId as string;
      const russian = /[а-яё]/i.test(message);
      const first = nb.sources[0] ?? 'calc';
      const second = nb.sources[1] ?? first;
      const items = russian
        ? [
            passage('lec', 'Лекция о производной: скорость изменения функции.', 1),
            passage('lec', 'скорость изменения функции', 2),
          ]
        : [
            passage(first, 'The derivative measures how fast a function changes.', 1),
            passage(
              second,
              second === 'lec' ? 'производной' : 'It is the slope of the tangent line.',
              2,
            ),
          ];
      // A demo answer with formulas, a table and code, for the math e2e and the screenshots.
      const lang = russian ? (/[әғқңөұүһі]/i.test(message) ? 'kk' : 'ru') : 'en';
      const FORMULA = {
        en: [
          'The derivative of $f$ at $a$ is a limit [1]:',
          'Common rules',
          'Function',
          'Derivative',
          'Can you say it in your own words?',
        ],
        ru: [
          'Производная $f$ в точке $a$ — это предел [1]:',
          'Основные правила',
          'Функция',
          'Производная',
          'Как бы вы объяснили это своими словами?',
        ],
        kk: [
          '$f$ функциясының $a$ нүктесіндегі туындысы — шек [1]:',
          'Негізгі ережелер',
          'Функция',
          'Туынды',
          'Мұны өз сөзіңізбен қалай түсіндірер едіңіз?',
        ],
      }[lang];
      const formulaParts = [
        `${FORMULA[0]}\n\n`,
        String.raw`$$f'(a)=\lim_{h\to 0}\frac{f(a+h)-f(a)}{h}$$` + `\n\n`,
        `**${FORMULA[1]}** [2]\n\n| ${FORMULA[2]} | ${FORMULA[3]} |\n|:--|:-:|\n`,
        String.raw`| $x^n$ | $nx^{n-1}$ |` + `\n` + String.raw`| $\sin x$ | $\cos x$ |` + `\n\n`,
        '```python\ndef slope(f, a, h=1e-6):\n    return (f(a + h) - f(a)) / h\n```\n\n',
        FORMULA[4],
      ];
      const parts = /formula|формул/i.test(message)
        ? formulaParts
        : russian
          ? [
              'Производная — это **скорость изменения** функции [1]. ',
              'Подумайте об этом так:\n\n- скорость автомобиля в момент времени [2]\n- наклон касательной\n\n',
              'Как бы вы объяснили это своими словами?',
            ]
          : [
              'A **derivative** measures how fast a function changes [1]. ',
              'Two things to remember:\n\n- it is the slope of the tangent line [2]\n- it is built from a `limit`\n\n',
              'Can you say it in your own words?',
            ];
      if (/short/i.test(message)) {
        parts.push('\n<preference>prefers short sessions</preference>');
        if (!nb.preferences.includes('prefers short sessions')) {
          nb.preferences = [...nb.preferences, 'prefers short sessions'];
        }
      }
      let chat = chatsOf[nb.id]?.find((c) => c.id === args.chatId);
      if (!chat) {
        chat = {
          id: chatIdOf(notebooks.indexOf(nb), chatsOf[nb.id]?.length ?? 0),
          title: message.slice(0, 40),
          created: new Date().toISOString(),
          mode: 'tutor',
          turns: [],
        };
        chatsOf[nb.id] = [...(chatsOf[nb.id] ?? []), chat];
      }
      if (args.mode) chat.mode = args.mode as 'tutor' | 'reference';
      const channel = args.onEvent as { id: number };
      let index = 0;
      const send = (event: unknown) =>
        callbacks.get(channel.id)?.({ message: event, index: index++ });
      send({ type: 'sources', items });
      let text = '';
      while (nx?.holdBefore && !cancelled.has(requestId)) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      for (const part of parts) {
        await new Promise((resolve) => setTimeout(resolve, nx?.chunkDelay ?? 40));
        if (cancelled.has(requestId)) break;
        text += part;
        send({ type: 'delta', text: part });
        while (nx?.hold && !cancelled.has(requestId)) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }
      // Like the backend: a cancel before the first word saves nothing and rejects.
      if (!text) throw 'cancelled';
      send({ type: 'done', stop_reason: cancelled.has(requestId) ? 'cancelled' : 'end_turn' });
      // A saved turn keeps only the passages its text cites.
      const cited = items.filter((item) => text.includes(`[${item.n}]`));
      chat.turns.push({ role: 'user', text: message, sources: [] });
      chat.turns.push({ role: 'tutor', text, sources: cited });
      return { id: chat.id, title: chat.title, created: chat.created, mode: chat.mode };
    };

    // Studio: generated items, kept in sessionStorage so they survive a reload of the page.
    interface FakeStudioItem {
      id: string;
      kind: string;
      title: string;
      topic: string | null;
      created: string;
      sources: unknown[];
      data: Record<string, unknown>;
      progress: Record<string, unknown> | null;
    }
    const STUDIO_KEY = 'fake-studio';
    const studioOf: Record<string, FakeStudioItem[]> = JSON.parse(
      sessionStorage.getItem(STUDIO_KEY) ?? '{}',
    );
    const saveStudio = () => sessionStorage.setItem(STUDIO_KEY, JSON.stringify(studioOf));
    const studioContent = (lang: 'en' | 'ru' | 'kk', topic: string | null) => {
      const en = {
        quiz: {
          questions: [
            {
              kind: 'mcq',
              prompt: 'What does the derivative of a function measure?',
              options: [
                'The area under the curve',
                'How fast the function changes',
                'The largest value of the function',
              ],
              answer_index: 1,
              explanation: 'The derivative measures how fast a function changes at a point.',
              cites: [1],
            },
            {
              kind: 'mcq',
              prompt: 'Geometrically, the derivative at a point is…',
              options: [
                'The slope of the tangent line',
                'The length of the curve',
                'The distance to the origin',
              ],
              answer_index: 0,
              explanation: 'It is the slope of the tangent line to the graph at that point.',
              cites: [2],
            },
            {
              kind: 'short',
              prompt: 'Explain in your own words what the derivative tells you about a graph.',
              answer: 'It is the slope of the tangent line at a point.',
              explanation: 'The steeper the tangent line, the faster the function changes there.',
              cites: [1, 2],
            },
          ],
        },
        flashcards: {
          cards: [
            { front: 'Derivative', back: 'How fast a function changes at a point.', cites: [1] },
            { front: 'Tangent line', back: 'The line whose slope is the derivative.', cites: [2] },
            { front: 'Limit', back: 'The value a function approaches near a point.', cites: [1] },
            { front: 'Continuity', back: 'No jumps: the limit equals the value.', cites: [] },
          ],
        },
        mindmap: {
          root: {
            title: 'Calculus',
            children: [
              {
                title: 'Limits',
                children: [
                  { title: 'One-sided limits' },
                  { title: 'Limits at infinity' },
                  { title: 'Continuity' },
                ],
              },
              {
                title: 'Derivatives',
                children: [
                  { title: 'Definition' },
                  {
                    title: 'Rules',
                    children: [{ title: 'Power rule' }, { title: 'Chain rule' }],
                  },
                  { title: 'Applications' },
                ],
              },
              {
                title: 'Integrals',
                children: [{ title: 'Riemann sums' }, { title: 'Fundamental theorem' }],
              },
            ],
          },
        },
        plan: {
          days: [
            {
              date: dayString(-1),
              focus: 'Limits',
              tasks: ['Read the notes on limits', 'Do five exercises'],
            },
            {
              date: dayString(0),
              focus: 'Derivatives',
              tasks: ['Read the definition', 'Work the tangent line example', 'Quiz yourself'],
            },
            { date: dayString(1), focus: 'Integrals', tasks: ['Read about Riemann sums'] },
            { date: dayString(2), focus: 'Review', tasks: [] },
          ],
        },
        theory: {
          title: topic ?? 'Derivatives',
          markdown:
            '## What it is\n\nThe derivative measures how fast a function changes [1]. ' +
            'It is built from a **limit**.\n\n## Geometry\n\n- It is the slope of the tangent line [2]\n' +
            '- A steeper line means faster change\n\n## Formulas\n\n' +
            String.raw`For $f(x)=x^2$ the slope at $x=a$ is $2a$. In general:` +
            '\n\n' +
            String.raw`$$f'(a)=\lim_{h\to 0}\frac{f(a+h)-f(a)}{h}$$` +
            '\n\n| Function | Derivative |\n|:--|:-:|\n' +
            String.raw`| $x^n$ | $nx^{n-1}$ |` +
            '\n' +
            String.raw`| $\sin x$ | $\cos x$ |` +
            '\n',
        },
      };
      const ru = {
        theory: {
          title: topic ?? 'Производная',
          markdown:
            '## Что это\n\nПроизводная показывает, как быстро меняется функция [1]. ' +
            'Это наклон касательной [2].\n\n## Формулы\n\n' +
            String.raw`Для $f(x)=x^2$ наклон в точке $x=a$ равен $2a$. В общем случае:` +
            '\n\n' +
            String.raw`$$f'(a)=\lim_{h\to 0}\frac{f(a+h)-f(a)}{h}$$` +
            '\n\n| Функция | Производная |\n|:--|:-:|\n' +
            String.raw`| $x^n$ | $nx^{n-1}$ |` +
            '\n' +
            String.raw`| $\sin x$ | $\cos x$ |` +
            '\n',
        },
        quiz: {
          questions: [
            {
              kind: 'mcq',
              prompt: 'Что измеряет производная функции?',
              options: [
                'Площадь под кривой',
                'Скорость изменения функции',
                'Наибольшее значение функции',
              ],
              answer_index: 1,
              explanation: 'Производная показывает, как быстро функция меняется в точке.',
              cites: [1],
            },
            {
              kind: 'mcq',
              prompt: 'Геометрически производная в точке — это…',
              options: ['Наклон касательной', 'Длина кривой', 'Расстояние до начала координат'],
              answer_index: 0,
              explanation: 'Это угловой коэффициент касательной к графику в этой точке.',
              cites: [2],
            },
            {
              kind: 'short',
              prompt: 'Своими словами: что производная говорит о графике?',
              answer: 'Это наклон касательной в точке.',
              explanation: 'Чем круче касательная, тем быстрее меняется функция.',
              cites: [1, 2],
            },
          ],
        },
      };
      const kk = {
        theory: {
          title: topic ?? 'Туынды',
          markdown:
            '## Бұл не\n\nТуынды функцияның қаншалықты жылдам өзгеретінін көрсетеді [1]. ' +
            'Бұл жанаманың көлбеуі [2].\n\n## Формулалар\n\n' +
            String.raw`$f(x)=x^2$ үшін $x=a$ нүктесіндегі көлбеу $2a$ тең. Жалпы жағдайда:` +
            '\n\n' +
            String.raw`$$f'(a)=\lim_{h\to 0}\frac{f(a+h)-f(a)}{h}$$` +
            '\n\n| Функция | Туынды |\n|:--|:-:|\n' +
            String.raw`| $x^n$ | $nx^{n-1}$ |` +
            '\n' +
            String.raw`| $\sin x$ | $\cos x$ |` +
            '\n',
        },
        flashcards: {
          cards: [
            { front: 'Туынды', back: 'Функцияның нүктедегі өзгеру жылдамдығы.', cites: [1] },
            { front: 'Жанама', back: 'Көлбеуі туындыға тең түзу.', cites: [2] },
            { front: 'Шек', back: 'Функцияның нүктеге жақындағанда ұмтылатын мәні.', cites: [1] },
            { front: 'Үздіксіздік', back: 'Секірістер жоқ: шек мәнге тең.', cites: [] },
          ],
        },
      };
      return { ...en, ...(lang === 'ru' ? ru : {}), ...(lang === 'kk' ? kk : {}) };
    };
    const studioGenerate = async (args: Record<string, unknown>) => {
      const nb = notebooks.find((n) => n.id === args.notebookId);
      if (!nb) throw 'not_found';
      const kind = args.kind as keyof ReturnType<typeof studioContent>;
      const topic = (args.topic as string | null) ?? null;
      if (kind === 'theory' && !topic) throw 'invalid_input';
      const used =
        (args.sourceIds as string[] | null) ??
        nb.sources.filter((id) => !nb.excluded_sources.includes(id));
      if (used.length === 0) throw 'no_passages';
      const requestId = args.requestId as string;
      await new Promise((resolve) => setTimeout(resolve, nx?.studio?.delay ?? 80));
      while (nx?.studio?.hold && !cancelled.has(requestId)) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      if (cancelled.has(requestId)) throw 'cancelled';
      const lang = /[әғқңөұүһі]/i.test(nb.title) ? 'kk' : /[а-яё]/i.test(nb.title) ? 'ru' : 'en';
      const first = nb.sources[0] ?? 'calc';
      const second = nb.sources[1] ?? first;
      const sources =
        lang === 'en'
          ? [
              passage(first, 'The derivative measures how fast a function changes.', 1),
              passage(
                second,
                second === 'lec' ? 'производной' : 'It is the slope of the tangent line.',
                2,
              ),
            ]
          : [
              passage('lec', 'Лекция о производной: скорость изменения функции.', 1),
              passage('lec', 'скорость изменения функции', 2),
            ];
      const item: FakeStudioItem = {
        id: `s${Date.now().toString(36)}`,
        kind,
        title: topic ?? nb.title,
        topic,
        created: new Date().toISOString(),
        sources,
        data: studioContent(lang, topic)[kind] as Record<string, unknown>,
        progress: null,
      };
      (studioOf[nb.id] ??= []).push(item);
      saveStudio();
      return item;
    };
    const studioItem = (args: Record<string, unknown>) => {
      const found = studioOf[args.notebookId as string]?.find((i) => i.id === args.itemId);
      if (!found) throw 'not_found';
      return found;
    };
    const keepFlashcards = (args: Record<string, unknown>) => {
      const item = studioItem(args);
      const cards = item.data.cards as Array<{ front: string; back: string; cites: number[] }>;
      const indexes = (args.indexes as number[]).filter((i) => (cards[i]?.cites.length ?? 0) > 0);
      // Like the core: cards without a passage are skipped, and `kept` joins the progress.
      const kept = new Set([...((item.progress?.kept as number[] | undefined) ?? []), ...indexes]);
      item.progress = { ...item.progress, kept: [...kept].sort((x, y) => x - y) };
      saveStudio();
      return indexes.map((index) => {
        const card = cards[index];
        const source = item.sources[(card?.cites[0] ?? 1) - 1] as { document_id: string };
        const concept: FakeConcept = {
          ...vaultConcept(`c-kept-${concepts.length + 1}`, card?.front ?? '', source?.document_id),
          definition: card?.back ?? '',
        };
        concepts.push(concept);
        return concept;
      });
    };

    const strip = ({ id, title, path, kind }: (typeof catalogue)[number]) => ({
      id,
      title,
      path,
      kind,
    });

    const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
      calls.push({ cmd, args });
      switch (cmd) {
        case 'plugin:event|listen':
          listeners.set(args.event as string, args.handler as number);
          return args.handler;
        case 'plugin:event|unlisten':
          return undefined;
        case 'plugin:dialog|open': {
          const dialog = args.options as { directory?: boolean };
          return dialog.directory
            ? '/Users/demo/Notes'
            : ['/Users/demo/Course/calculus.md', '/Users/demo/Course/lecture.txt'];
        }
        case 'get_vault':
          return vault;
        case 'set_vault':
          vault = args.path as string;
          return vault;
        case 'list_documents':
          return documents.map(strip);
        case 'list_skipped':
          return opts.skipped ?? [];
        case 'import_files': {
          const paths = args.paths as string[];
          return paths.map((path) => {
            const doc = catalogue.find((d) => d.source === path);
            if (!doc) return { path, status: 'failed', error: 'no_text' };
            const existing = documents.some((d) => d.id === doc.id);
            if (!existing) documents = [...documents, doc];
            return { path, status: existing ? 'existing' : 'imported', document_id: doc.id };
          });
        }
        case 'import_url': {
          const url = String(args.url);
          if (/localhost|127\.0\.0\.1/.test(url)) {
            return { path: url, status: 'failed', error: 'invalid_url' };
          }
          const yt = /(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{11})/.exec(url)?.[1];
          if (yt === 'nosubtitle0') return { path: url, status: 'failed', error: 'no_transcript' };
          const id = yt ? `youtube-${yt}` : `web-${url.replace(/\W+/g, '-')}`;
          const existing = documents.some((d) => d.id === id);
          if (yt && !existing) {
            const title = 'Light and shadow';
            const source = `https://www.youtube.com/watch?v=${yt}`;
            const text = `Channel\n\n## [00:00]\n\nSunlight reaches the leaves.\n\n## [01:15]\n\nShadows grow longer at dusk.\n\n## [1:02:03]\n\nThe lesson ends.\n`;
            documents = [
              ...documents,
              {
                id,
                title,
                path: `Sources/${id}.md`,
                kind: 'youtube',
                text: `---\nid: ${id}\ntitle: ${title}\nsource_url: ${source}\nkind: youtube\n---\n${text}`,
                source,
              },
            ];
          } else if (!existing) {
            const title = 'Example article';
            documents = [
              ...documents,
              {
                id,
                title,
                path: `Sources/${id}.md`,
                kind: 'web',
                text: `---\nid: ${id}\ntitle: ${title}\nsource_url: ${url}\nkind: web\n---\nText.\n`,
                source: url,
              },
            ];
          }
          return { path: url, status: existing ? 'existing' : 'imported', document_id: id };
        }
        case 'import_text': {
          const text = String(args.text);
          const title =
            String(args.title).trim() || text.trim().split('\n')[0].slice(0, 80) || 'Pasted text';
          const slug = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
          const id = `text-${slug}`;
          const existing = documents.some((d) => d.id === id);
          if (!existing) {
            documents = [
              ...documents,
              {
                id,
                title,
                path: `Sources/${id}.md`,
                kind: 'text',
                text: `---\nid: ${id}\ntitle: ${title}\nkind: text\n---\n${text}\n`,
                source: '',
              },
            ];
          }
          return { path: title, status: existing ? 'existing' : 'imported', document_id: id };
        }
        case 'search': {
          const query = String(args.query).toLowerCase();
          return documents.flatMap((doc) => {
            const at = doc.text.toLowerCase().indexOf(query);
            if (at < 0) return [];
            const end = at + query.length;
            const from = Math.max(at - 20, 0);
            // Like the core, a snippet never shows a page marker.
            const clean = (text: string) => text.replace(/<!-- page \d+ -->\n/g, '');
            const snippet = `${clean(doc.text.slice(from, at))}⟦${doc.text.slice(at, end)}⟧${clean(doc.text.slice(end)).slice(0, 30)}`;
            return [
              {
                document_id: doc.id,
                title: doc.title,
                chunk_id: `${doc.id}#0`,
                snippet,
                start: at,
                end,
                start_utf16: at,
                end_utf16: end,
                // The whole book is the one passage the fake finds.
                ...(doc.id === 'physics' ? pagesIn(doc.text, at, doc.text.length) : {}),
              },
            ];
          });
        }
        case 'read_note': {
          const doc = documents.find((d) => d.id === args.documentId);
          if (!doc) throw 'not_found';
          return doc.text;
        }
        case 'list_providers':
          return {
            keychain: ai.keychainUnavailable ? 'unavailable' : 'ok',
            providers: aiProviders.map(aiInfo),
          };
        case 'plugin:opener|open_url':
          return null;
        case 'set_api_key': {
          if (String(args.key).trim().length < 8) throw 'invalid_key_format';
          aiConnected.add(args.provider as string);
          return null;
        }
        case 'delete_api_key':
          aiConnected.delete(args.provider as string);
          if (aiDefault?.provider === args.provider) aiDefault = null;
          return null;
        case 'set_base_url':
          aiBases[args.provider as string] = args.baseUrl as string;
          return args.baseUrl;
        case 'test_provider':
        case 'list_models': {
          const provider = args.provider as string;
          if (ai.failing?.[provider]) throw ai.failing[provider];
          const models = aiModelList(provider);
          if (cmd === 'list_models') return models;
          if (aiProviders.find(([id]) => id === provider)?.[2] === 'local')
            aiConnected.add(provider);
          return { models: models.length };
        }
        case 'get_default_model':
          return aiDefault;
        case 'set_default_model':
          aiDefault = { provider: args.provider as string, model: args.model as string };
          return null;
        case 'chat_stream':
          if (!aiDefault) throw 'no_model';
          return aiStream(args);
        case 'cancel_chat':
          cancelled.add(args.requestId as string);
          return null;
        // Copies, as if serialised: the app must not share objects with the fake.
        case 'list_notebooks':
          return notebooks.map((n) => ({ ...n }));
        case 'create_notebook': {
          const nb: FakeNotebook = {
            id: `nb-${notebooks.length + 1}`,
            title: args.title as string,
            goal: '',
            exam_date: null,
            sources: [],
            excluded_sources: [],
            preferences: [],
            notes: '',
            path: `Notebooks/${args.title}`,
            created: new Date().toISOString(),
            updated: new Date().toISOString(),
          };
          notebooks.push(nb);
          return { ...nb };
        }
        case 'update_notebook': {
          const nb = notebooks.find((n) => n.id === args.id);
          if (!nb) throw 'not_found';
          Object.assign(nb, args.patch, { updated: new Date().toISOString() });
          return { ...nb };
        }
        case 'list_chats':
          return (chatsOf[args.notebookId as string] ?? []).map(({ id, title, created, mode }) => ({
            id,
            title,
            created,
            mode,
          }));
        case 'list_recent_chats': {
          const recent = notebooks.flatMap((nb) =>
            (chatsOf[nb.id] ?? []).map(({ id, title, created, mode }) => ({
              notebook_id: nb.id,
              notebook_title: nb.title,
              chat: { id, title, created, mode },
            })),
          );
          recent.sort((a, b) => b.chat.created.localeCompare(a.chat.created));
          return recent.slice(0, args.limit as number);
        }
        case 'load_chat': {
          const chat = chatsOf[args.notebookId as string]?.find((c) => c.id === args.chatId);
          if (!chat) throw 'not_found';
          return {
            id: chat.id,
            title: chat.title,
            created: chat.created,
            mode: chat.mode,
            turns: chat.turns,
          };
        }
        case 'delete_chat':
          chatsOf[args.notebookId as string] = (chatsOf[args.notebookId as string] ?? []).filter(
            (c) => c.id !== args.chatId,
          );
          return null;
        case 'tutor_send':
          return tutorSend(args);
        case 'studio_generate':
          return studioGenerate(args);
        case 'list_studio':
          return (studioOf[args.notebookId as string] ?? []).map(
            ({ id, kind, title, created }) => ({ id, kind, title, created }),
          );
        case 'load_studio_item':
          return JSON.parse(JSON.stringify(studioItem(args)));
        case 'delete_studio_item':
          studioItem(args);
          studioOf[args.notebookId as string] = (studioOf[args.notebookId as string] ?? []).filter(
            (i) => i.id !== args.itemId,
          );
          saveStudio();
          return null;
        case 'update_studio_progress':
          studioItem(args).progress = args.progress as Record<string, unknown>;
          saveStudio();
          return null;
        case 'keep_flashcards':
          return keepFlashcards(args);
        case 'check_quiz_answer': {
          const correct = /slope|tangent|наклон|касательн/i.test(String(args.answer));
          return {
            correct,
            feedback: correct
              ? 'Yes: the tangent line is the key idea.'
              : 'Not quite: think about the tangent line.',
          };
        }
        case 'embedding_status':
          return {
            model: 'multilingual-e5-small',
            downloaded: model.downloaded,
            bytes_total: 487_724_985,
            chunks_total: CHUNKS_TOTAL,
            chunks_embedded: model.embedded,
          };
        case 'download_embedding_model':
          return runProgress(args, [0.25, 0.6, 1], 487_724_985, (done) => {
            model.downloaded = done >= 487_724_985;
          });
        case 'index_embeddings':
          return runProgress(args, [0.4, 0.8, 1], CHUNKS_TOTAL, (done) => {
            model.embedded = done;
          });
        case 'cancel_embeddings':
          return null;
        case 'list_concepts':
          // A fresh array, like real IPC: the store compares lists by reference.
          return [
            ...concepts,
            ...(JSON.parse(sessionStorage.getItem('fake-ent-cards') ?? '[]') as FakeConcept[]),
          ];
        case 'check_explanation':
          return checkAnswer(args.answer as string, args.hints as string[]);
        case 'preview_review':
          return previewTimes();
        case 'record_review': {
          if (sx?.failRecordOnce && !recordFailed) {
            recordFailed = true;
            // Scheduler errors reach the frontend as objects, not strings.
            throw { kind: 'worker_failed' };
          }
          const row = live[args.cardId as string];
          if (row) {
            const rating = args.rating as 'again' | 'hard' | 'good' | 'easy';
            row.r = { again: 0.3, hard: 0.6, good: 0.95, easy: 0.99 }[rating];
            row.due = previewTimes()[rating];
            row.reviews += 1;
          }
          return { state: null, warning: null };
        }
        case 'concept_memory': {
          if (sx) {
            return (args.conceptIds as string[]).map((id) => ({
              id,
              retrievability: live[id]?.r ?? null,
              due: live[id]?.due ?? null,
              reviews: live[id]?.reviews ?? 0,
            }));
          }
          const now = Math.floor(Date.now() / 1000);
          return (args.conceptIds as string[]).map((id) => {
            const row = graphRows.find((r) => r[0] === id);
            const r = row?.[4] ?? null;
            return {
              id,
              retrievability: r,
              due: r === null ? null : now + (row?.[5] ?? 0) * 86400,
              reviews: r === null ? 0 : 3,
            };
          });
        }
        case 'concept_marks':
          return concepts.flatMap((c) =>
            c.sources
              .filter((a) => a.note === args.documentId)
              .map((a) => ({ concept_id: c.id, title: c.title, start: a.start, end: a.end })),
          );
        case 'delete_concept': {
          const cards = JSON.parse(
            sessionStorage.getItem('fake-ent-cards') ?? '[]',
          ) as FakeConcept[];
          sessionStorage.setItem(
            'fake-ent-cards',
            JSON.stringify(cards.filter((c) => c.id !== args.conceptId)),
          );
          concepts = concepts.filter((c) => c.id !== args.conceptId);
          return null;
        }
        case 'plan_extraction':
          return planFor(args.documentId as string);
        case 'extract_concepts':
          return extract(args);
        case 'cancel_extraction':
          cancelledRuns.add(args.requestId as string);
          return null;
        case 'load_concept_draft':
          return drafts.get(args.documentId as string) ?? null;
        case 'discard_concept_draft':
          if (running.has(args.documentId as string)) throw 'busy';
          drafts.delete(args.documentId as string);
          return null;
        case 'save_concepts':
          return saveConcepts(
            args.documentId as string,
            args.concepts as Array<Record<string, unknown>>,
          );
        default:
          return undefined;
      }
    };

    w.__TAURI_INTERNALS__ = {
      invoke,
      transformCallback: (callback: (message: unknown) => void) => {
        callbacks.set(nextId, callback);
        return nextId++;
      },
      unregisterCallback: () => undefined,
      convertFileSrc: (path: string) => path,
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { windowLabel: 'main', label: 'main' },
      },
    };
  }, options);
  if (options.notebooks) await installFakeEnt(page, options.ent);
}

/** Delivers a native event (for example a drag-drop) to the app's listeners. */
export async function emitNative(page: Page, event: string, payload: unknown) {
  await page.waitForFunction(() => '__fakeEmit' in globalThis);
  await page.evaluate(
    ([name, data]) => (globalThis as unknown as FakeWindow).__fakeEmit?.(name as string, data),
    [event, payload],
  );
}

/** Arguments of every call to one command, in order. */
export async function callsTo(page: Page, command: string): Promise<unknown[]> {
  return page.evaluate(
    (cmd) =>
      ((globalThis as unknown as FakeWindow).__fakeCalls ?? [])
        .filter((call) => call.cmd === cmd)
        .map((call) => call.args),
    command,
  );
}

/** Lets a paused model download or indexing run take its next step. */
export async function releaseModel(page: Page) {
  await page.evaluate(() => (globalThis as unknown as FakeWindow).__fakeRelease?.());
}
