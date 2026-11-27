import { Check, Copy } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';

/** Copies text; falls back to a hidden textarea where the clipboard API is missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    const active = document.activeElement;
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
      if (active instanceof HTMLElement) active.focus();
    }
  }
}

/** A fenced code block: language label, Copy button, scrolls sideways. */
export const CodeBlock = memo(function CodeBlock({ text, lang }: { text: string; lang: string }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);
  const message =
    result === 'copied' ? t('notebooks.code.copied') : result ? t('notebooks.code.copyFailed') : '';
  return (
    <div className="mt-3 overflow-hidden rounded-control bg-control first:mt-0">
      <div className="flex items-center justify-between gap-2 border-b-[0.5px] border-border-subtle py-1 pl-3 pr-1">
        <span className="font-mono text-callout text-fg-muted">{lang}</span>
        <Button
          variant="plain"
          size="sm"
          icon={
            result === 'copied' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />
          }
          aria-label={t('notebooks.code.copyCode')}
          onClick={() => void copyText(text).then((ok) => setResult(ok ? 'copied' : 'failed'))}
        >
          {message || t('notebooks.code.copy')}
        </Button>
        <span role="status" className="sr-only">
          {message}
        </span>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-callout">
        <code>{text}</code>
      </pre>
    </div>
  );
});
