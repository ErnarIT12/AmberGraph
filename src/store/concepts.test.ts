import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Candidate, Concept, Draft, ExtractEvent } from '@/lib/api/concepts';
import * as api from '@/lib/api/concepts';
import {
  IDLE,
  MEMORY_CHUNK,
  acceptedConcepts,
  addCandidates,
  applyEvent,
  conceptCounts,
  editItem,
  fromDraft,
  mergeDraft,
  newItem,
  renames,
  rewriteRequires,
  selectedCount,
  titleKey,
  toggleItem,
  useConceptsStore,
  type Extraction,
} from './concepts';

vi.mock('@/lib/api/concepts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/concepts')>()),
  listConcepts: vi.fn(),
  conceptMarks: vi.fn(),
  conceptMemory: vi.fn(),
  planExtraction: vi.fn(),
  extractConcepts: vi.fn(),
  cancelExtraction: vi.fn(),
  loadConceptDraft: vi.fn(),
  discardConceptDraft: vi.fn(),
  saveConcepts: vi.fn(),
}));

const mocked = vi.mocked(api);

const cand = (key: string, over: Partial<Candidate> = {}): Candidate => ({
  key,
  title: `Title ${key}`,
  definition: `Definition ${key}`,
  quote: `Quote ${key}`,
  start: 10,
  end: 20,
  requires: [],
  part: 0,
  existing: null,
  duplicate: false,
  ...over,
});

const draftOf = (candidates: Candidate[], over: Partial<Draft> = {}): Draft => ({
  document_id: 'doc',
  candidates,
  skipped: 0,
  parts: 2,
  failed_parts: [],
  finished: true,
  provider: 'openai',
  model: 'gpt-4o',
  created_at: 1,
  ...over,
});

const running = (over: Partial<Extraction> = {}): Extraction => ({
  ...IDLE,
  status: 'running',
  documentId: 'doc',
  ...over,
});

describe('applyEvent', () => {
  it('tracks the part being read, counting from 1', () => {
    let state = applyEvent(running(), { type: 'started', parts: 3 });
    expect(state).toMatchObject({ parts: 3, part: 0 });
    state = applyEvent(state, { type: 'part', index: 0 });
    expect(state.part).toBe(1);
    state = applyEvent(state, { type: 'part', index: 2 });
    expect(state.part).toBe(3);
  });

  it('appends candidates with duplicates unchecked', () => {
    const state = applyEvent(running(), {
      type: 'candidates',
      items: [cand('a'), cand('b', { duplicate: true, existing: 'c1' })],
    });
    expect(state.items.map((i) => [i.candidate.key, i.checked])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('records failed parts once and the final counts', () => {
    let state = applyEvent(running(), { type: 'part_failed', index: 1, error: 'bad_response' });
    state = applyEvent(state, { type: 'part_failed', index: 1, error: 'bad_response' });
    expect(state.failedParts).toEqual([1]);
    state = applyEvent(state, { type: 'done', found: 4, skipped: 2, failed_parts: [1, 3] });
    expect(state).toMatchObject({ skipped: 2, failedParts: [1, 3] });
  });
});

describe('addCandidates', () => {
  it('refreshes a known key without losing the user’s choices', () => {
    let items = addCandidates([], [cand('a')]);
    items = items.map((i) => ({ ...i, checked: false, title: 'Mine' }));
    items = addCandidates(items, [cand('a', { quote: 'Fresh' }), cand('b')]);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ checked: false, title: 'Mine' });
    expect(items[0].candidate.quote).toBe('Fresh');
  });
});

describe('mergeDraft', () => {
  it('replaces the list with the draft but keeps checks and edits by key', () => {
    let state = running({ items: [newItem(cand('a')), newItem(cand('b')), newItem(cand('gone'))] });
    state = toggleItem(state, 'a');
    state = editItem(state, 'b', { title: 'Renamed', definition: 'New text' });
    state = { ...state, selectedKey: 'gone' };

    const merged = mergeDraft(
      state,
      draftOf([cand('b'), cand('a'), cand('c', { duplicate: true })], {
        skipped: 3,
        failed_parts: [1],
      }),
    );
    expect(merged.items.map((i) => i.candidate.key)).toEqual(['b', 'a', 'c']);
    expect(merged.items[0]).toMatchObject({
      title: 'Renamed',
      definition: 'New text',
      checked: true,
    });
    expect(merged.items[1].checked).toBe(false);
    expect(merged.items[2].checked).toBe(false);
    expect(merged).toMatchObject({ skipped: 3, failedParts: [1], parts: 2, selectedKey: null });
  });

  it('opens a saved draft for review', () => {
    const state = fromDraft(draftOf([cand('a')]));
    expect(state).toMatchObject({ status: 'review', documentId: 'doc' });
    expect(selectedCount(state.items)).toBe(1);
  });
});

describe('accepted concepts', () => {
  it('sends only checked candidates, trimmed, with edits and the original anchor', () => {
    let state = running({
      items: [
        newItem(cand('a', { existing: 'c9' })),
        newItem(cand('b')),
        newItem(cand('c', { duplicate: true })),
      ],
    });
    state = editItem(state, 'a', { title: '  Better  ', definition: ' Mine ' });
    expect(acceptedConcepts(state.items)).toEqual([
      {
        title: 'Better',
        definition: 'Mine',
        quote: 'Quote a',
        start: 10,
        end: 20,
        requires: [],
        existing: 'c9',
      },
      expect.objectContaining({ title: 'Title b', definition: 'Definition b', existing: null }),
    ]);
  });

  it('falls back to the original text when an edit is blank', () => {
    const state = editItem(running({ items: [newItem(cand('a'))] }), 'a', {
      title: ' ',
      definition: '',
    });
    expect(acceptedConcepts(state.items)[0]).toMatchObject({
      title: 'Title a',
      definition: 'Definition a',
    });
  });

  it('rewrites a renamed title inside other candidates’ requires', () => {
    let state = running({
      items: [
        newItem(cand('a', { title: 'Chlorophyll' })),
        newItem(cand('b', { requires: ['Chlorophyll', 'Light', 'Chlorophyll'] })),
      ],
    });
    state = editItem(state, 'a', { title: 'Хлорофилл' });
    expect([...renames(state.items)]).toEqual([['chlorophyll', 'Хлорофилл']]);
    expect(acceptedConcepts(state.items)[1].requires).toEqual(['Хлорофилл', 'Light']);
    expect(rewriteRequires(['x'], new Map())).toEqual(['x']);
  });
});

describe('title keys', () => {
  it('match titles the way the backend does', () => {
    expect(titleKey('  Ёлка — «Зелёная»!  ')).toBe('елка зеленая');
    expect(titleKey('COVID-19')).toBe('covid 19');
  });

  it('lets a rename reach requires written in another case or spelling', () => {
    let state = running({
      items: [
        newItem(cand('a', { title: 'Photosynthesis' })),
        newItem(cand('b', { requires: ['photosynthesis', 'Photo-synthesis'] })),
      ],
    });
    state = editItem(state, 'a', { title: 'Фотосинтез' });
    expect(acceptedConcepts(state.items)[1].requires).toEqual(['Фотосинтез', 'Photo-synthesis']);
  });
});

describe('conceptCounts', () => {
  const concept = (id: string, notes: string[]): Concept => ({
    id,
    title: id,
    aliases: [],
    definition: '',
    requires: [],
    path: `Concepts/${id}.md`,
    sources: notes.map((note) => ({ note, path: `${note}.md`, quote: 'q', start: 0, end: 1 })),
  });

  it('counts each concept once per document', () => {
    const counts = conceptCounts([
      concept('a', ['n1', 'n1', 'n2']),
      concept('b', ['n1']),
      concept('c', []),
    ]);
    expect(counts.get('n1')).toBe(2);
    expect(counts.get('n2')).toBe(1);
    expect(counts.has('n3')).toBe(false);
  });
});

describe('store flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useConceptsStore.setState({
      concepts: [],
      conceptsFailed: false,
      memory: {},
      memoryFailed: false,
      marks: {},
      draft: null,
      extraction: IDLE,
      added: null,
    });
    mocked.cancelExtraction.mockResolvedValue(null);
    mocked.loadConceptDraft.mockResolvedValue(null);
    mocked.listConcepts.mockResolvedValue([]);
    mocked.conceptMarks.mockResolvedValue([]);
  });

  const plan = {
    words: 900,
    parts: 2,
    provider: { id: 'openai', name: 'OpenAI', local: false },
    model: 'gpt-4o',
  };
  const extraction = () => useConceptsStore.getState().extraction;

  it('plans, runs, streams candidates and ends in review with the draft', async () => {
    mocked.planExtraction.mockResolvedValue(plan);
    await useConceptsStore.getState().plan('doc');
    expect(extraction()).toMatchObject({ status: 'planning', plan });

    mocked.extractConcepts.mockImplementation(async (_doc, _id, onEvent) => {
      const events: ExtractEvent[] = [
        { type: 'started', parts: 2 },
        { type: 'part', index: 0 },
        { type: 'candidates', items: [cand('a')] },
      ];
      events.forEach(onEvent);
      expect(extraction()).toMatchObject({ status: 'running', part: 1, parts: 2 });
      expect(extraction().items).toHaveLength(1);
      return draftOf([cand('a'), cand('b')]);
    });
    await useConceptsStore.getState().start();
    expect(extraction().status).toBe('review');
    expect(extraction().items).toHaveLength(2);
    expect(mocked.extractConcepts.mock.calls[0][0]).toBe('doc');
    expect(mocked.extractConcepts.mock.calls[0][1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(useConceptsStore.getState().draft?.candidates).toHaveLength(2);
  });

  it('stop cancels the running request and keeps what was found', async () => {
    mocked.planExtraction.mockResolvedValue(plan);
    await useConceptsStore.getState().plan('doc');
    let release: (draft: Draft) => void = () => undefined;
    mocked.extractConcepts.mockImplementation(
      (_doc, _id, onEvent) =>
        new Promise<Draft>((resolve) => {
          onEvent({ type: 'candidates', items: [cand('a')] });
          release = resolve;
        }),
    );
    const run = useConceptsStore.getState().start();
    const requestId = extraction().requestId;
    await useConceptsStore.getState().stop();
    expect(mocked.cancelExtraction).toHaveBeenCalledWith(requestId);
    release(draftOf([cand('a')], { finished: false }));
    await run;
    expect(extraction().status).toBe('review');
    expect(extraction().items).toHaveLength(1);
  });

  it('shows the saved draft together with the error when the run rejects', async () => {
    mocked.planExtraction.mockResolvedValue(plan);
    await useConceptsStore.getState().plan('doc');
    mocked.extractConcepts.mockRejectedValue('rate_limited');
    mocked.loadConceptDraft.mockResolvedValue(draftOf([cand('a')], { finished: false }));
    await useConceptsStore.getState().start();
    expect(extraction()).toMatchObject({ status: 'error', error: 'rate_limited' });
    expect(extraction().items).toHaveLength(1);
  });

  it('does not start without a model in the plan', async () => {
    mocked.planExtraction.mockResolvedValue({ ...plan, provider: null, model: null });
    await useConceptsStore.getState().plan('doc');
    await useConceptsStore.getState().start();
    expect(mocked.extractConcepts).not.toHaveBeenCalled();
    expect(extraction().status).toBe('planning');
  });

  it('saves the checked candidates, then reloads concepts and marks', async () => {
    useConceptsStore.setState({
      extraction: running({
        status: 'review',
        items: [newItem(cand('a')), newItem(cand('b'))],
      }),
    });
    useConceptsStore.getState().toggle('b');
    mocked.saveConcepts.mockResolvedValue([]);
    await useConceptsStore.getState().save();
    expect(mocked.saveConcepts).toHaveBeenCalledWith('doc', [
      expect.objectContaining({ title: 'Title a' }),
    ]);
    expect(extraction()).toEqual(IDLE);
    expect(useConceptsStore.getState().added).toEqual({ documentId: 'doc', count: 1 });
    expect(mocked.listConcepts).toHaveBeenCalled();
    expect(mocked.conceptMarks).toHaveBeenCalledWith('doc');
  });

  it('keeps the review open when saving fails', async () => {
    useConceptsStore.setState({
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    mocked.saveConcepts.mockRejectedValue('io');
    await useConceptsStore.getState().save();
    expect(extraction()).toMatchObject({ status: 'review', error: 'io' });
    expect(extraction().items).toHaveLength(1);
  });

  it('discard removes the draft and clears the review', async () => {
    useConceptsStore.setState({
      draft: draftOf([cand('a')]),
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    mocked.discardConceptDraft.mockResolvedValue(null);
    await useConceptsStore.getState().discard();
    expect(mocked.discardConceptDraft).toHaveBeenCalledWith('doc');
    expect(extraction()).toEqual(IDLE);
    expect(useConceptsStore.getState().draft).toBeNull();
  });

  it('loads a draft and opens it for review', async () => {
    mocked.loadConceptDraft.mockResolvedValue(draftOf([cand('a'), cand('b')]));
    await useConceptsStore.getState().loadDraft('doc');
    useConceptsStore.getState().openDraft();
    expect(extraction()).toMatchObject({ status: 'review', documentId: 'doc' });
    expect(extraction().items).toHaveLength(2);
  });

  const startRun = async (reply: () => Promise<Draft>) => {
    mocked.planExtraction.mockResolvedValue(plan);
    await useConceptsStore.getState().plan('doc');
    mocked.extractConcepts.mockImplementation(reply);
    await useConceptsStore.getState().start();
  };

  it('stopping before any part finished shows the earlier draft instead of an empty list', async () => {
    mocked.loadConceptDraft.mockResolvedValue(draftOf([cand('old')]));
    await startRun(async () => draftOf([], { finished: false }));
    expect(extraction().status).toBe('review');
    expect(extraction().items.map((i) => i.candidate.key)).toEqual(['old']);
    expect(extraction().finished).toBe(true);
  });

  it('stopping before any part finished with no draft closes the panel', async () => {
    mocked.loadConceptDraft.mockResolvedValue(null);
    await startRun(async () => draftOf([], { finished: false }));
    expect(extraction()).toEqual(IDLE);
    expect(useConceptsStore.getState().draft).toBeNull();
  });

  it('a finished run with no candidates is an empty review that can be discarded', async () => {
    await startRun(async () => draftOf([], { finished: true }));
    expect(extraction()).toMatchObject({ status: 'review', finished: true, items: [] });
  });

  it('dismiss closes the panel and keeps the draft', () => {
    useConceptsStore.setState({
      draft: draftOf([cand('a')]),
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    useConceptsStore.getState().dismiss();
    expect(extraction()).toEqual(IDLE);
    expect(useConceptsStore.getState().draft).not.toBeNull();
    expect(mocked.discardConceptDraft).not.toHaveBeenCalled();
  });

  it('a draft load that resolves after the run started does not replace its state', async () => {
    let late: (draft: Draft | null) => void = () => undefined;
    mocked.loadConceptDraft.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const loading = useConceptsStore.getState().loadDraft('doc');
    await startRun(async () => draftOf([cand('a')]));
    late(draftOf([cand('stale')]));
    await loading;
    expect(useConceptsStore.getState().draft?.candidates.map((c) => c.key)).toEqual(['a']);
  });

  it('a save that resolves after the reader moved to another note leaves that note alone', async () => {
    useConceptsStore.setState({
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    let finish: (concepts: Concept[]) => void = () => undefined;
    mocked.saveConcepts.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const saving = useConceptsStore.getState().save();
    useConceptsStore.setState({
      extraction: { ...IDLE, status: 'review', documentId: 'other', items: [newItem(cand('z'))] },
    });
    finish([]);
    await saving;
    expect(extraction()).toMatchObject({ documentId: 'other', status: 'review' });
    expect(extraction().items).toHaveLength(1);
    expect(useConceptsStore.getState().added).toBeNull();
    expect(mocked.conceptMarks).toHaveBeenCalledWith('doc');
  });

  it('a failing save for a note that was left does not touch the new one', async () => {
    useConceptsStore.setState({
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    let fail: (error: string) => void = () => undefined;
    mocked.saveConcepts.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const saving = useConceptsStore.getState().save();
    useConceptsStore.setState({ extraction: IDLE });
    fail('io');
    await saving;
    expect(extraction()).toEqual(IDLE);
  });

  it('ignores a second save while one is in flight', async () => {
    useConceptsStore.setState({
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    let finish: (concepts: Concept[]) => void = () => undefined;
    mocked.saveConcepts.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const first = useConceptsStore.getState().save();
    await useConceptsStore.getState().save();
    finish([]);
    await first;
    expect(mocked.saveConcepts).toHaveBeenCalledTimes(1);
  });

  it('does not save while the run is still going', async () => {
    useConceptsStore.setState({
      extraction: running({ items: [newItem(cand('a'))] }),
    });
    await useConceptsStore.getState().save();
    expect(mocked.saveConcepts).not.toHaveBeenCalled();
  });

  it('shows a busy refusal from save or discard and keeps the review', async () => {
    useConceptsStore.setState({
      extraction: running({ status: 'review', items: [newItem(cand('a'))] }),
    });
    mocked.saveConcepts.mockRejectedValue('busy');
    await useConceptsStore.getState().save();
    expect(extraction()).toMatchObject({ status: 'review', error: 'busy' });
    mocked.discardConceptDraft.mockRejectedValue('busy');
    await useConceptsStore.getState().discard();
    expect(extraction()).toMatchObject({ status: 'review', error: 'busy' });
    expect(extraction().items).toHaveLength(1);
  });

  it('reset stops a running request', () => {
    useConceptsStore.setState({ extraction: running({ requestId: 'req-1' }) });
    useConceptsStore.getState().reset();
    expect(mocked.cancelExtraction).toHaveBeenCalledWith('req-1');
    expect(extraction()).toEqual(IDLE);
  });

  describe('loadMemory', () => {
    const concept = (id: string): Concept => ({
      id,
      title: id,
      aliases: [],
      definition: '',
      requires: [],
      sources: [],
      path: `Concepts/${id}.md`,
    });
    const row = (id: string, retrievability: number | null) => ({
      id,
      retrievability,
      due: retrievability === null ? null : 1_700_000_000,
      reviews: retrievability === null ? 0 : 2,
    });

    it('asks for the ids of the loaded concepts and keys the answer by id', async () => {
      useConceptsStore.setState({ concepts: [concept('a'), concept('b')] });
      mocked.conceptMemory.mockResolvedValue([row('a', 0.82), row('b', null)]);
      await useConceptsStore.getState().loadMemory();
      expect(mocked.conceptMemory).toHaveBeenCalledWith(['a', 'b']);
      expect(useConceptsStore.getState().memory).toEqual({
        a: row('a', 0.82),
        b: row('b', null),
      });
    });

    it('does not ask without concepts, nor outside the desktop app', async () => {
      await useConceptsStore.getState().loadMemory();
      expect(mocked.conceptMemory).not.toHaveBeenCalled();
      useConceptsStore.setState({ concepts: [concept('a')] });
      mocked.conceptMemory.mockResolvedValue(null);
      await useConceptsStore.getState().loadMemory();
      expect(useConceptsStore.getState().memory).toEqual({});
    });

    it('asks in chunks the backend accepts', async () => {
      const many = Array.from({ length: MEMORY_CHUNK + 2 }, (_, i) => concept(`c${i}`));
      useConceptsStore.setState({ concepts: many });
      const answer = async (ids: string[]) => ids.map((id) => row(id, 0.8));
      mocked.conceptMemory.mockImplementationOnce(answer).mockImplementationOnce(answer);
      await useConceptsStore.getState().loadMemory();
      expect(mocked.conceptMemory.mock.calls.map(([ids]) => ids.length)).toEqual([MEMORY_CHUNK, 2]);
      expect(Object.keys(useConceptsStore.getState().memory)).toHaveLength(many.length);
    });

    it('keeps the previous state and flags a failed read, then recovers', async () => {
      useConceptsStore.setState({ concepts: [concept('a')], memory: { a: row('a', 0.5) } });
      mocked.conceptMemory.mockRejectedValueOnce({ kind: 'invalid_input' });
      await useConceptsStore.getState().loadMemory();
      expect(useConceptsStore.getState()).toMatchObject({
        memory: { a: row('a', 0.5) },
        memoryFailed: true,
      });
      mocked.conceptMemory.mockResolvedValueOnce([row('a', 0.9)]);
      await useConceptsStore.getState().loadMemory();
      expect(useConceptsStore.getState()).toMatchObject({
        memory: { a: row('a', 0.9) },
        memoryFailed: false,
      });
    });

    it('lets the newest read win over a slower earlier one', async () => {
      useConceptsStore.setState({ concepts: [concept('a')] });
      let slow: (rows: ReturnType<typeof row>[]) => void = () => undefined;
      mocked.conceptMemory.mockReturnValueOnce(new Promise((resolve) => (slow = resolve)));
      const first = useConceptsStore.getState().loadMemory();
      mocked.conceptMemory.mockResolvedValueOnce([row('a', 0.9)]);
      await useConceptsStore.getState().loadMemory();
      slow([row('a', 0.1)]);
      await first;
      expect(useConceptsStore.getState().memory.a.retrievability).toBe(0.9);
    });
  });

  describe('loadConcepts', () => {
    const one = (id: string): Concept => ({
      id,
      title: id,
      aliases: [],
      definition: '',
      requires: [],
      sources: [],
      path: `Concepts/${id}.md`,
    });

    it('keeps the previous concepts and flags a failure, then recovers', async () => {
      useConceptsStore.setState({ concepts: [one('a')] });
      mocked.listConcepts.mockRejectedValueOnce('io');
      await useConceptsStore.getState().loadConcepts();
      expect(useConceptsStore.getState()).toMatchObject({
        concepts: [one('a')],
        conceptsFailed: true,
      });
      mocked.listConcepts.mockResolvedValueOnce([one('a'), one('b')]);
      await useConceptsStore.getState().loadConcepts();
      expect(useConceptsStore.getState().conceptsFailed).toBe(false);
      expect(useConceptsStore.getState().concepts).toHaveLength(2);
    });

    it('lets the newest load win over a slower earlier one', async () => {
      let slow: (concepts: Concept[]) => void = () => undefined;
      mocked.listConcepts.mockReturnValueOnce(new Promise((resolve) => (slow = resolve)));
      const first = useConceptsStore.getState().loadConcepts();
      mocked.listConcepts.mockResolvedValueOnce([one('new')]);
      await useConceptsStore.getState().loadConcepts();
      slow([one('stale')]);
      await first;
      expect(useConceptsStore.getState().concepts.map((c) => c.id)).toEqual(['new']);
    });
  });
});
