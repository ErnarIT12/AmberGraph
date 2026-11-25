import type { AiErrorCode, ChatEvent, StopReason } from '@/lib/api/ai';

export interface TryItState {
  phase: 'idle' | 'streaming' | 'done' | 'error';
  text: string;
  stopReason: StopReason | null;
  error: AiErrorCode | null;
}

export type TryItAction =
  { type: 'start' } | { type: 'event'; event: ChatEvent } | { type: 'fail'; error: AiErrorCode };

export const TRY_IT_IDLE: TryItState = { phase: 'idle', text: '', stopReason: null, error: null };

export function tryItReducer(state: TryItState, action: TryItAction): TryItState {
  switch (action.type) {
    case 'start':
      return { phase: 'streaming', text: '', stopReason: null, error: null };
    case 'fail':
      return { ...state, phase: 'error', error: action.error };
    case 'event': {
      // Late events from a finished request are ignored.
      if (state.phase !== 'streaming') return state;
      const { event } = action;
      if (event.type === 'delta') return { ...state, text: state.text + event.text };
      if (event.type === 'done') return { ...state, phase: 'done', stopReason: event.stop_reason };
      return { ...state, phase: 'error', error: event.error };
    }
  }
}
