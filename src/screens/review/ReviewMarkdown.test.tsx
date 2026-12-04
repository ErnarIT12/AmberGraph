import { render, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '@/i18n';
import type { Concept } from '@/lib/api/concepts';
import type { Check } from '@/lib/api/session';
import { initialStep } from '@/lib/session';
import { ConnectStep } from './ConnectStep';
import { FeedbackStep } from './FeedbackStep';
import { RecallStep } from './RecallStep';
import { RetainStep } from './RetainStep';
import { RevealStep } from './RevealStep';
import { SummaryStep } from './SummaryStep';

const traps = 'a * b * c, $5 and $6, snake_case_name _\n<img src="https://example.org/a"> <b>x</b>';
const concept: Concept = {
  id: 'card',
  title: 'Площадь $a^2$',
  aliases: [],
  requires: [],
  path: 'Concepts/a.md',
  definition: traps,
  sources: [{ note: 'note', path: 'n.md', quote: 'Длина стороны $a$.', start: 0, end: 16 }],
};
const task: Concept = {
  ...concept,
  title: 'Найдите площадь квадрата',
  task: 'У квадрата сторона $a$.\n\nНайдите площадь.\n\nA) $a^2$\n\nB) $2a$',
  definition: 'A) $a^2$\n\nУмножьте длину на ширину.',
};
const check: Check = {
  verdict: 'partial',
  feedback: 'Проверьте $a$.',
  covered: ['$a$'],
  missing: ['$a^2$'],
  misconception: '$2a$ — сумма.',
  hint: 'Что измеряет $a$?',
};
const step = initialStep(false);
const answer = '**A** $a^2$';
const actions = {
  onAnswer: vi.fn(),
  onCheck: vi.fn(),
  onCompare: vi.fn(),
  onIdk: vi.fn(),
  onOpen: vi.fn(),
  onContinue: vi.fn(),
  onSkip: vi.fn(),
};
const sourceName = () => 'Источник';
const formulas = (container: HTMLElement, count: number) =>
  waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(count));
const heading = (container: HTMLElement) =>
  within(container).getAllByRole('heading', { level: 2 })[0];

describe('review of a task card', () => {
  it('asks to solve the task at recall, without the key or the title', async () => {
    const { container } = render(
      <RecallStep
        concept={task}
        answer={answer}
        step={{ ...step, hints: [check.hint!] }}
        {...actions}
      />,
    );
    expect(heading(container)).toHaveTextContent('ENT task');
    await formulas(container, 4);
    expect(container).toHaveTextContent('Solve the task and write your answer. You can add why.');
    expect(container).not.toHaveTextContent('in your own words');
    const field = within(container).getByRole('textbox', { name: 'Your answer' });
    expect(field).toHaveAttribute('placeholder', 'Write your answer…');
    expect(field).toHaveValue(answer);
    expect(container).not.toHaveTextContent('Умножьте');
    expect(container).not.toHaveTextContent(task.title);
  });

  it('keeps the task above the feedback, with the typed answer as typed', async () => {
    const { container } = render(
      <FeedbackStep
        concept={task}
        answer={answer}
        check={check}
        hints={[check.hint!]}
        canRetry
        onRetry={vi.fn()}
        onSource={vi.fn()}
      />,
    );
    // Three in the task, then feedback, covered, missing, misconception and the hint.
    await formulas(container, 8);
    expect(within(container).getByText(answer)).toBeInTheDocument();
    expect(within(container).getByText(/Worth checking/)).toHaveClass(
      'text-callout',
      'text-fg-muted',
    );
    expect(container).not.toHaveTextContent('Умножьте');
  });

  it('shows the key under the task at reveal, and a field for an answer after "I don’t know"', async () => {
    const { container } = render(
      <RevealStep
        concept={task}
        step={{ ...step, phase: 'reveal', idk: true }}
        answer=""
        sourceName={sourceName}
        {...actions}
      />,
    );
    await formulas(container, 5);
    expect(
      within(container).getByRole('heading', { name: 'Check against your source' }),
    ).toHaveFocus();
    expect(within(container).getByRole('heading', { name: 'Answer key' })).toBeInTheDocument();
    expect(container).toHaveTextContent('Умножьте');
    expect(within(container).getByRole('textbox', { name: 'Your answer' })).toBeInTheDocument();
    expect(container).not.toHaveTextContent(task.title);
  });

  it('keeps the task at connect and rating, without repeating the title', async () => {
    const connect = render(
      <ConnectStep
        concept={task}
        question={{ kind: 'buildsOn', options: ['x'], answer: 'x' }}
        titles={() => 'Квадрат'}
        onContinue={vi.fn()}
      />,
    );
    await formulas(connect.container, 3);
    const question = within(connect.container).getByRole('heading', { level: 2 });
    expect(question).toHaveTextContent('Which of these does ENT task build on?');
    expect(question).toHaveFocus();
    expect(within(connect.container).getByText('ENT task')).toHaveClass('text-title2');
    expect(connect.container).not.toHaveTextContent(task.title);
    connect.unmount();

    const retain = render(
      <RetainStep
        concept={task}
        suggested={null}
        reason="self"
        intervals={null}
        busy={false}
        failedRating={null}
        onRate={vi.fn()}
      />,
    );
    await formulas(retain.container, 3);
    expect(within(retain.container).getByRole('heading', { level: 2 })).toHaveTextContent(
      'How well did you know it?',
    );
    expect(within(retain.container).getByRole('button', { name: /Good/ })).toHaveFocus();
    expect(retain.container).toHaveTextContent('ENT task');
    expect(retain.container).not.toHaveTextContent(task.title);
  });
});

describe('review of an ordinary concept', () => {
  const reveal = (definition: string, quote = concept.sources[0].quote) =>
    render(
      <RevealStep
        concept={{ ...concept, definition, sources: [{ ...concept.sources[0], quote }] }}
        step={step}
        answer={answer}
        sourceName={sourceName}
        {...actions}
      />,
    ).container;

  it('asks for an explanation under its title', async () => {
    const { container } = render(
      <RecallStep concept={concept} answer="" step={step} {...actions} />,
    );
    await formulas(container, 1);
    expect(heading(container)).toHaveTextContent('Площадь');
    expect(container).toHaveTextContent('Explain it in your own words.');
    expect(
      within(container).getByRole('textbox', { name: 'Your explanation' }),
    ).toBeInTheDocument();
  });

  it('typesets formulas and keeps arithmetic, money, underscores, HTML and line breaks', async () => {
    const container = reveal(traps);
    await formulas(container, 2);
    expect(container.querySelector('em,img,a,b')).toBeNull();
    const paragraph = [...container.querySelectorAll('p')].find((p) => p.textContent === traps);
    expect(paragraph?.closest('[class*="whitespace-pre-wrap"]')).not.toBeNull();
    expect(within(container).getByText(answer)).toBeInTheDocument();
  });

  it('keeps #1, a table, a heading and the numbers of a list', () => {
    const container = reveal(
      '#1 по счёту\n\n3. третий закон\n\n| а | б |\n|---|---|\n| 1 | 2 |\n\n## Вывод',
      'Первая строка\n  вторая строка',
    );
    expect(container).toHaveTextContent('#1 по счёту');
    expect(container.querySelector('ol')).toHaveAttribute('start', '3');
    expect(container.querySelectorAll('td')).toHaveLength(2);
    expect(within(container).getByRole('heading', { name: 'Вывод' })).toBeInTheDocument();
    const passage = container.querySelector('blockquote p');
    expect(passage?.textContent).toBe('Первая строка\n  вторая строка');
    expect(container.querySelector('blockquote')).toHaveClass('[&_p]:whitespace-pre-wrap');
  });

  it('typesets titles in the summary', async () => {
    const { container } = render(
      <SummaryStep
        summary={{
          reviewed: 1,
          learned: 0,
          tomorrow: 0,
          weakest: [{ id: 'card', kind: 'new', rating: 'again' }],
          unlocked: ['card'],
          queue: { items: [], due: 0, fresh: 0 },
          next: null,
        }}
        titles={() => concept.title}
        onContinue={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    await formulas(container, 2);
  });
});
