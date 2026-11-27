import { ArrowUp, Square } from 'lucide-react';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { ChatMode } from '@/lib/api/notebooks';
import type { Notebook } from '@/lib/api/notebooks';
import { useNotebooksStore } from '@/store/notebooks';
import { ModelNote } from './ModelNote';
import { noneSelected } from './selection';

export interface ComposerHandle {
  focus: () => void;
}

/** Message box: Enter sends, Shift+Enter starts a new line. Becomes Stop while the tutor answers. */
export function Composer({ notebook, ref }: { notebook: Notebook; ref?: Ref<ComposerHandle> }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const sending = useNotebooksStore((s) => s.sending);
  const sendError = useNotebooksStore((s) => s.sendError);
  const mode = useNotebooksStore((s) => s.mode);
  const blocked = noneSelected(notebook);
  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }));

  const grow = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const submit = () => {
    if (!text.trim() || sending || blocked) return;
    void useNotebooksStore.getState().send(text);
    setText('');
    if (field.current) field.current.style.height = 'auto';
    field.current?.focus();
  };

  return (
    <div className="border-t-[0.5px] border-border-subtle px-4 pb-3 pt-3">
      {sendError && (
        <p role="alert" className="mb-2 text-callout text-danger">
          {t(sendError)}
        </p>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <SegmentedControl<ChatMode>
          label={t('notebooks.chat.mode.label')}
          value={mode}
          onChange={(value) => useNotebooksStore.getState().setMode(value)}
          options={[
            { value: 'tutor', label: t('notebooks.chat.mode.tutor') },
            { value: 'reference', label: t('notebooks.chat.mode.reference') },
          ]}
        />
        <p className="min-w-0 flex-1 text-footnote text-fg-muted">
          {t(`notebooks.chat.mode.${mode}Hint`)}
        </p>
      </div>
      <div className="focus-ring-within flex items-end gap-2 rounded-card border-[0.5px] border-border bg-btn p-2 shadow-button">
        <textarea
          ref={field}
          data-composer
          rows={1}
          value={text}
          aria-label={t('notebooks.chat.placeholder')}
          placeholder={t('notebooks.chat.placeholder')}
          onChange={(event) => {
            setText(event.target.value);
            grow(event.target);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          className="max-h-40 min-h-7 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-body text-fg outline-none placeholder:text-fg-faint"
        />
        {sending ? (
          <Button
            icon={<Square size={12} strokeWidth={0} fill="currentColor" aria-hidden="true" />}
            onClick={() => useNotebooksStore.getState().stop()}
          >
            {t('notebooks.chat.stop')}
          </Button>
        ) : (
          <Button
            variant="prominent"
            disabled={!text.trim() || blocked}
            icon={<ArrowUp size={16} strokeWidth={2} aria-hidden="true" />}
            onClick={submit}
          >
            {t('notebooks.chat.send')}
          </Button>
        )}
      </div>
      <div className="mt-2 min-h-4">
        {blocked && (
          <p className="mb-1 text-footnote text-fg-muted">{t('notebooks.chat.selectSources')}</p>
        )}
        <ModelNote />
      </div>
    </div>
  );
}
