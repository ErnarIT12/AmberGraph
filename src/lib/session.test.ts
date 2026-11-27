import { describe, expect, it } from 'vitest';
import type { Check } from './api/session';
import {
  MAX_ATTEMPTS,
  buildConnect,
  buildQueue,
  buildSummary,
  fading,
  formatInterval,
  initialStep,
  inSources,
  nextDue,
  stepOf,
  step,
  ratingReason,
  suggestRating,
  unlockedNew,
  type Memory,
  type SessionConcept,
  type StepEvent,
  type StepState,
} from './session';

const NOW = 1_000_000;
const c = (id: string, requires: string[] = [], title = id): SessionConcept => ({
  id,
  title,
  requires,
});
const mem = (id: string, r: number | null, due: number | null, reviews = 1): Memory => ({
  [id]: { id, retrievability: r, due, reviews },
});
const merge = (...parts: Memory[]): Memory => Object.assign({}, ...parts);

describe('inSources', () => {
  const anchored = (id: string, ...notes: string[]) => ({
    ...c(id),
    sources: notes.map((note) => ({ note })),
  });
  it('keeps the concepts anchored in at least one of the sources', () => {
    const all = [
      anchored('a', 'n1'),
      anchored('b', 'n2', 'n1'),
      anchored('c', 'n3'),
      anchored('d'),
    ];
    expect(inSources(all, ['n1']).map((x) => x.id)).toEqual(['a', 'b']);
    expect(inSources(all, ['n3', 'n2']).map((x) => x.id)).toEqual(['b', 'c']);
    expect(inSources(all, [])).toEqual([]);
  });
});

describe('buildQueue', () => {
  it('puts due concepts first, most forgotten first, then unlocked new ones', () => {
    const concepts = [c('a'), c('b'), c('c'), c('d')];
    const memory = merge(mem('a', 0.9, NOW - 1), mem('b', 0.4, NOW), mem('c', 0.2, NOW + 5));
    const queue = buildQueue(concepts, memory, NOW);
    expect(queue.items).toEqual([
      { id: 'b', kind: 'due' },
      { id: 'a', kind: 'due' },
      { id: 'd', kind: 'new' },
    ]);
    expect([queue.due, queue.fresh]).toEqual([2, 1]);
  });

  it('keeps a new concept locked until every prerequisite sticks at 0.8', () => {
    const concepts = [c('base'), c('next', ['base'])];
    const at = (r: number | null, reviews = 1) =>
      unlockedNew(concepts, mem('base', r, NOW + 99, reviews)).map((x) => x.id);
    expect(at(0.79)).toEqual([]);
    expect(at(0.8)).toEqual(['next']);
    expect(at(null, 0)).toEqual(['base']); // the foundation itself, not what builds on it
  });

  it('never queues a studied concept as new and ignores unknown prerequisites', () => {
    const concepts = [c('a', ['gone']), c('b')];
    const memory = mem('b', 0.5, NOW + 9);
    expect(buildQueue(concepts, memory, NOW).items).toEqual([{ id: 'a', kind: 'new' }]);
  });

  it('orders new concepts by layer, then title, and caps them at 5', () => {
    const concepts = [
      c('late', ['root'], 'Aardvark'),
      c('root', [], 'Zebra'),
      ...['f', 'e', 'd', 'c', 'b'].map((id) => c(id, [], `T${id}`)),
    ];
    const memory = mem('root', 0.95, NOW + 9);
    const ids = buildQueue(concepts, memory, NOW).items.map((i) => i.id);
    expect(ids).toEqual(['b', 'c', 'd', 'e', 'f']);
    expect(unlockedNew(concepts, memory).map((x) => x.id)).toEqual([
      'b',
      'c',
      'd',
      'e',
      'f',
      'late',
    ]);
  });

  it('caps due at 20 and the total at 20', () => {
    const concepts = Array.from({ length: 30 }, (_, i) => c(`d${String(i).padStart(2, '0')}`));
    const memory = merge(...concepts.map((x, i) => mem(x.id, i / 100, NOW - 1)));
    const queue = buildQueue([...concepts, c('new')], memory, NOW);
    expect(queue.items).toHaveLength(20);
    expect(queue.items[0].id).toBe('d00');
    expect(queue.fresh).toBe(0);
    const some = concepts.slice(0, 18);
    const queue2 = buildQueue(
      [...some, ...Array.from({ length: 9 }, (_, i) => c(`n${i}`))],
      merge(...some.map((x) => mem(x.id, 0.5, NOW - 1))),
      NOW,
    );
    expect([queue2.due, queue2.fresh, queue2.items.length]).toEqual([18, 2, 20]);
  });
});

describe('fading and nextDue', () => {
  it('lists studied concepts below 90%, the lowest first', () => {
    const concepts = [c('a'), c('b'), c('n'), c('s'), c('t')];
    const memory = merge(mem('a', 0.89, 1), mem('b', 0.3, 1), mem('s', 0.9, 1), mem('t', 0.99, 1));
    expect(fading(concepts, memory).map((x) => x.id)).toEqual(['b', 'a']);
    expect(fading(concepts, memory, 1)).toHaveLength(1);
    expect(fading(concepts, mem('s', 0.95, 1))).toEqual([]);
  });

  it('finds the earliest future due time', () => {
    const memory = merge(mem('a', 0.9, NOW + 50), mem('b', 0.3, NOW + 20), mem('c', 0.3, NOW - 5));
    expect(nextDue(memory, NOW)).toBe(NOW + 20);
    expect(nextDue({}, NOW)).toBeNull();
  });
});

describe('buildConnect', () => {
  const all = [c('a', ['b']), c('b'), c('x'), c('y'), c('z'), c('w')];

  it('asks which prerequisite a concept builds on, with four options', () => {
    const q = buildConnect(all[0], all)!;
    expect(q.kind).toBe('buildsOn');
    expect(q.answer).toBe('b');
    expect(q.options).toHaveLength(4);
    expect(new Set(q.options).size).toBe(4);
    expect(q.options).toContain('b');
    expect(q.options).not.toContain('a');
  });

  it('asks which concept builds on this one when there are no prerequisites', () => {
    const q = buildConnect(all[1], all)!;
    expect(q.kind).toBe('leadsTo');
    expect(q.answer).toBe('a');
  });

  it('is deterministic and varies with the concept id', () => {
    expect(buildConnect(all[0], all)).toEqual(buildConnect(all[0], [...all].reverse()));
    const other = [c('a2', ['b']), ...all.slice(1)];
    expect(buildConnect(other[0], other)?.options).not.toEqual(buildConnect(all[0], all)?.options);
  });

  it('never offers a prerequisite as a distractor', () => {
    const concept = c('t', ['p', 'q']);
    const set = [concept, c('p'), c('q'), c('x'), c('y'), c('z')];
    const q = buildConnect(concept, set)!;
    expect(q.options.filter((id) => ['p', 'q'].includes(id))).toEqual([q.answer]);
  });

  it('is skipped without links, with fewer than two others, or without distractors', () => {
    expect(buildConnect(c('solo'), [c('solo'), c('x'), c('y')])).toBeNull();
    expect(buildConnect(c('a', ['b']), [c('a', ['b']), c('b')])).toBeNull();
    expect(buildConnect(c('a', ['b', 'x']), [c('a', ['b', 'x']), c('b'), c('x')])).toBeNull();
  });
});

const check = (verdict: Check['verdict'], hint: string | null = null): Check => ({
  verdict,
  feedback: 'f',
  covered: [],
  missing: [],
  misconception: null,
  hint,
});

const run = (events: StepEvent[], from: StepState = initialStep(false)) =>
  events.reduce(step, from);

describe('step machine', () => {
  it('goes straight from a correct check to the reveal, then connect and retain', () => {
    let s = run([{ type: 'submit' }]);
    expect(s).toMatchObject({ phase: 'checking', attempt: 1 });
    s = run([{ type: 'checked', check: check('correct') }], s);
    expect(s.phase).toBe('reveal');
    expect(run([{ type: 'continue', connect: true }], s).phase).toBe('connect');
    expect(run([{ type: 'continue', connect: false }], s).phase).toBe('retain');
    expect(
      run(
        [
          { type: 'continue', connect: true },
          { type: 'continue', connect: true },
        ],
        s,
      ).phase,
    ).toBe('retain');
  });

  it('keeps the hint through a retry', () => {
    const s = run([
      { type: 'submit' },
      { type: 'checked', check: check('partial', 'Think about slope') },
    ]);
    expect(s).toMatchObject({ phase: 'feedback', hints: ['Think about slope'] });
    const again = run([{ type: 'retry' }], s);
    expect(again).toMatchObject({ phase: 'recall', hints: ['Think about slope'], attempt: 1 });
  });

  it('allows at most three attempts', () => {
    let s = initialStep(false);
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      s = run([{ type: 'submit' }, { type: 'checked', check: check('partial', `h${i}`) }], s);
      if (i < MAX_ATTEMPTS - 1) s = run([{ type: 'retry' }], s);
    }
    expect(s.attempt).toBe(3);
    expect(run([{ type: 'retry' }], s).phase).toBe('feedback');
    expect(run([{ type: 'source' }], s).phase).toBe('reveal');
  });

  it('takes the "I don\'t know" path: reveal, say it, check, continue', () => {
    let s = run([{ type: 'idk' }]);
    expect(s).toMatchObject({ phase: 'reveal', idk: true, said: false });
    expect(run([{ type: 'continue', connect: false }], s).phase).toBe('reveal');
    s = run([{ type: 'submit' }], s);
    expect(s.phase).toBe('checking');
    s = run([{ type: 'checked', check: check('partial', 'unused') }], s);
    expect(s).toMatchObject({ phase: 'reveal', said: true, hints: [] });
    expect(run([{ type: 'continue', connect: false }], s).phase).toBe('retain');
  });

  it('skips the say-it attempt to Connect or Retain, still suggesting Again', () => {
    const idk = run([{ type: 'idk' }]);
    const toConnect = run([{ type: 'skip', connect: true }], idk);
    expect(toConnect.phase).toBe('connect');
    const toRetain = run([{ type: 'skip', connect: false }], idk);
    expect(toRetain.phase).toBe('retain');
    expect(suggestRating(toRetain)).toBe('again');
    // Only the open say-it attempt can be skipped.
    const said = run([{ type: 'submit' }, { type: 'failed' }], idk);
    expect(run([{ type: 'skip', connect: false }], said)).toBe(said);
    expect(run([{ type: 'skip', connect: false }])).toEqual(initialStep(false));
  });

  it('lets the user continue when the say-it check fails', () => {
    const s = run([{ type: 'idk' }, { type: 'submit' }, { type: 'failed' }]);
    expect(s).toMatchObject({ phase: 'reveal', said: true, notice: true });
  });

  it('falls back to self-check after a failed check, keeping the attempt count honest', () => {
    const s = run([{ type: 'submit' }, { type: 'failed' }]);
    expect(s).toMatchObject({ phase: 'recall', selfCheck: true, notice: true, attempt: 0 });
    expect(run([{ type: 'compare' }], s).phase).toBe('reveal');
  });

  it('self-check compares and never calls the model', () => {
    const s = initialStep(true);
    expect(run([{ type: 'compare' }], s).phase).toBe('reveal');
    expect(run([{ type: 'compare' }], initialStep(false)).phase).toBe('recall');
  });

  it('ignores events that do not fit the phase', () => {
    const s = initialStep(false);
    for (const e of [
      { type: 'retry' },
      { type: 'source' },
      { type: 'checked', check: check('correct') },
      { type: 'failed' },
    ] as StepEvent[]) {
      expect(step(s, e)).toBe(s);
    }
  });

  it('maps phases to the four visible steps', () => {
    expect(
      (['recall', 'checking', 'feedback', 'reveal', 'connect', 'retain'] as const).map(stepOf),
    ).toEqual(['recall', 'explain', 'explain', 'explain', 'connect', 'retain']);
  });
});

describe('suggestRating', () => {
  const after = (events: StepEvent[], selfCheck = false) =>
    suggestRating(run(events, initialStep(selfCheck)));
  const submit: StepEvent = { type: 'submit' };

  it.each([
    ['correct first time', [submit, { type: 'checked', check: check('correct') }], 'good'],
    [
      'correct after a retry',
      [
        submit,
        { type: 'checked', check: check('partial', 'h') },
        { type: 'retry' },
        submit,
        { type: 'checked', check: check('correct') },
      ],
      'hard',
    ],
    [
      'partial and moved on',
      [submit, { type: 'checked', check: check('partial', 'h') }, { type: 'source' }],
      'hard',
    ],
    [
      'incorrect then source',
      [submit, { type: 'checked', check: check('incorrect', 'h') }, { type: 'source' }],
      'again',
    ],
    [
      "I don't know, even if said well",
      [{ type: 'idk' }, submit, { type: 'checked', check: check('correct') }],
      'again',
    ],
  ] as Array<[string, StepEvent[], string]>)('%s -> %s', (_name, events, rating) => {
    expect(after(events)).toBe(rating);
  });

  it('has no suggestion in self-check', () => {
    expect(after([{ type: 'compare' }], true)).toBeNull();
  });
});

describe('ratingReason', () => {
  const submit: StepEvent = { type: 'submit' };
  const reason = (events: StepEvent[], selfCheck = false) =>
    ratingReason(run(events, initialStep(selfCheck)));

  it('explains each suggestion', () => {
    expect(reason([submit, { type: 'checked', check: check('correct') }])).toBe('first');
    expect(
      reason([
        submit,
        { type: 'checked', check: check('partial', 'h') },
        { type: 'retry' },
        submit,
        { type: 'checked', check: check('correct') },
      ]),
    ).toBe('hint');
    expect(
      reason([submit, { type: 'checked', check: check('partial', 'h') }, { type: 'source' }]),
    ).toBe('source');
    expect(reason([{ type: 'idk' }])).toBe('source');
    expect(reason([{ type: 'compare' }], true)).toBe('self');
  });
});

describe('formatInterval', () => {
  it('uses the largest fitting unit', () => {
    expect(formatInterval(NOW + 600, NOW, 'en')).toBe('in 10 min');
    expect(formatInterval(NOW + 3 * 86400, NOW, 'en')).toBe('in 3 days');
    expect(formatInterval(NOW + 7200, NOW, 'en')).toMatch(/^in 2 hr/);
    expect(formatInterval(NOW + 5, NOW, 'en')).toBe('in 1 min');
    expect(formatInterval(NOW + 86399, NOW, 'en')).toBe('in 1 day');
    expect(formatInterval(NOW + 2400, NOW, 'en')).toBe('in 40 min');
  });

  it('follows the locale', () => {
    expect(formatInterval(NOW + 3 * 86400, NOW, 'ru')).toMatch(/3 дн/);
  });
});

describe('buildSummary', () => {
  it('counts the session, names the weakest and what got unlocked', () => {
    const concepts = [c('a'), c('b', ['a']), c('x'), c('y')];
    const before = unlockedNew(concepts, {}).map((x) => x.id);
    expect(before).toEqual(['a', 'x', 'y']);
    const memory = merge(mem('a', 0.97, NOW + 3600), mem('x', 0.9, NOW + 600));
    const summary = buildSummary({
      results: [
        { id: 'a', kind: 'new', rating: 'good' },
        { id: 'x', kind: 'new', rating: 'again' },
      ],
      concepts,
      memory,
      before,
      now: NOW,
    });
    expect(summary).toMatchObject({ reviewed: 2, learned: 2, unlocked: ['b'], tomorrow: 2 });
    expect(summary.weakest).toEqual([{ id: 'x', kind: 'new', rating: 'again' }]);
    expect(summary.queue.items.map((i) => i.id)).toEqual(['y', 'b']);
    expect(summary.next).toBe(NOW + 600);
  });
});
