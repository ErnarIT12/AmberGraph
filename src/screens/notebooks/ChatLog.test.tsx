import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { ChatLog } from './ChatLog';

afterEach(() => useNotebooksStore.setState({ turns: [], live: null, sending: false }));

describe('ChatLog', () => {
  it('hides the tutor memory note in a finished and in a streaming answer', () => {
    useNotebooksStore.setState({
      sending: true,
      turns: [{ role: 'tutor', text: 'Good.\n<preference>likes examples</preference>' } as never],
      live: { text: 'Next.\n<preference>short sessions</preference>', sources: [] } as never,
    });
    const { container } = render(<ChatLog notebook={{ id: 'nb' } as Notebook} />);
    expect(container).toHaveTextContent('Good.');
    expect(container).toHaveTextContent('Next.');
    expect(container).not.toHaveTextContent(/likes examples|short sessions/);
  });
});
