import { describe, expect, it } from 'vitest';
import { TRY_IT_IDLE, tryItReducer, type TryItState } from './tryItReducer';

const streaming = tryItReducer(TRY_IT_IDLE, { type: 'start' });

describe('tryItReducer', () => {
  it('streams deltas into one text and finishes with the stop reason', () => {
    let state: TryItState = streaming;
    for (const text of ['При', 'вет']) {
      state = tryItReducer(state, { type: 'event', event: { type: 'delta', text } });
    }
    expect(state).toMatchObject({ phase: 'streaming', text: 'Привет' });
    state = tryItReducer(state, {
      type: 'event',
      event: { type: 'done', usage: null, stop_reason: 'end_turn' },
    });
    expect(state).toEqual({ phase: 'done', text: 'Привет', stopReason: 'end_turn', error: null });
  });

  it('keeps partial text after an error event', () => {
    let state = tryItReducer(streaming, { type: 'event', event: { type: 'delta', text: 'a' } });
    state = tryItReducer(state, { type: 'event', event: { type: 'error', error: 'timeout' } });
    expect(state).toMatchObject({ phase: 'error', text: 'a', error: 'timeout' });
  });

  it('surfaces refusals and cancellation as stop reasons', () => {
    for (const reason of ['refused', 'cancelled'] as const) {
      const state = tryItReducer(streaming, {
        type: 'event',
        event: { type: 'done', usage: null, stop_reason: reason },
      });
      expect(state).toMatchObject({ phase: 'done', stopReason: reason });
    }
  });

  it('a request refused before streaming fails with its code', () => {
    expect(tryItReducer(streaming, { type: 'fail', error: 'missing_key' })).toMatchObject({
      phase: 'error',
      error: 'missing_key',
    });
  });

  it('start clears the previous answer and late events are ignored', () => {
    const done = tryItReducer(streaming, {
      type: 'event',
      event: { type: 'done', usage: null, stop_reason: 'end_turn' },
    });
    expect(tryItReducer(done, { type: 'event', event: { type: 'delta', text: 'late' } })).toBe(
      done,
    );
    expect(tryItReducer(done, { type: 'start' })).toEqual(streaming);
  });
});
