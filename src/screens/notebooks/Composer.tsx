import { ArrowUp, Square } from 'lucide-react';
import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { ChatMode } from '@/lib/api/notebooks';
import type { Notebook } from '@/lib/api/notebooks';
import { currentDraft, useNotebooksStore } from '@/store/notebooks';
import { ModelNote } from './ModelNote';
import { noneSelected } from './selection';

export interface ComposerHandle {
  focus: () => void;
}

/** Message box: Enter sends, Shift+Enter starts a new line. Becomes Stop while the tutor answers. */
export function Composer({ notebook, ref }: { notebook: Notebook; ref?: Ref<ComposerHandle> }) {
  const { t } = useTranslation();
  const text = useNotebooksStore(currentDraft);
  const field = useRef<HTMLTextAreaElement>(null);
  const sending = useNotebooksStore((s) => s.sending);
  const sendError = useNotebooksStore((s) => s.sendError);
  const mode = useNotebooksStore((s) => s.mode);
  const blocked = noneSelected(notebook);
  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }));

  useLayoutEffect(() => {
    const el = field.current;
    if (el) {
      el.style.height = 'auto';
      if (text) el.style.height = `${el.scrollHeight}px`;
    }
  }, [text]);

  const submit = () => {
    if (!text.trim() || sending || blocked) return;
    void useNotebooksStore.getState().send();
    field.current?.focus();
  };

  return (
    <div className="px-4 pb-4 pt-2">
      {sendError && (
        <p role="alert" className="mb-2 text-callout text-danger">
          {t(sendError)}
        </p>
      )}
      <div className="focus-ring-within rounded-panel border-[0.5px] border-border bg-elevated p-3 shadow-pane">
        <textarea
          ref={field}
          data-composer
          rows={1}
          value={text}
          aria-label={t('notebooks.chat.placeholder')}
          placeholder={t('notebooks.chat.placeholder')}
          onChange={(event) => useNotebooksStore.getState().setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          className="block max-h-40 min-h-7 w-full resize-none bg-transparent px-1.5 py-1 text-chat text-fg outline-none placeholder:text-fg-faint"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <SegmentedControl<ChatMode>
            label={t('notebooks.chat.mode.label')}
            value={mode}
            onChange={(value) => useNotebooksStore.getState().setMode(value)}
            options={[
              { value: 'tutor', label: t('notebooks.chat.mode.tutor') },
              { value: 'reference', label: t('notebooks.chat.mode.reference') },
            ]}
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
      </div>
      <div className="mt-2 flex min-h-4 flex-col gap-1 px-1">
        <p className="text-footnote text-fg-muted">{t(`notebooks.chat.mode.${mode}Hint`)}</p>
        {blocked && (
          <p className="text-footnote text-fg-muted">{t('notebooks.chat.selectSources')}</p>
        )}
        <ModelNote />
      </div>
    </div>
  );
}
