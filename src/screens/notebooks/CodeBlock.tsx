import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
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
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}

/** A fenced code block: language label, Copy button, scrolls sideways. */
export function CodeBlock({ text, lang }: { text: string; lang: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="mt-3 overflow-hidden rounded-control bg-control first:mt-0">
      <div className="flex items-center justify-between gap-2 border-b-[0.5px] border-border-subtle py-1 pl-3 pr-1">
        <span className="font-mono text-callout text-fg-muted">{lang}</span>
        <Button
          variant="plain"
          size="sm"
          icon={copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          aria-label={copied ? undefined : t('notebooks.code.copyCode')}
          onClick={() => void copyText(text).then(setCopied)}
        >
          <span aria-live="polite">
            {copied ? t('notebooks.code.copied') : t('notebooks.code.copy')}
          </span>
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-callout">
        <code>{text}</code>
      </pre>
    </div>
  );
}
