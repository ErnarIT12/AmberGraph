import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import type { EntSessionView } from '@/lib/api/ent';
import { NO_EXAM, useEntStore } from '@/store/ent';
import { Countdown } from './Countdown';
import { TOOL_ICONS, toolsFor, type Tool } from './tools/tools';
import { ViewHeader } from './ViewHeader';

/** Subject, the subject's tools, the time, pause and finish. */
export function ExamHeader({
  id,
  session,
  tool,
  onTool,
  onFinish,
}: {
  id: string;
  session: EntSessionView;
  tool: Tool | null;
  onTool: (tool: Tool) => void;
  onFinish: () => void;
}) {
  const { t } = useTranslation();
  const busy = useEntStore((s) => (s.exams[id] ?? NO_EXAM).busy);
  const timed = session.limit_ms !== null;
  return (
    <ViewHeader id={id} title={t(`ent.subject.${session.subject}`)}>
      {session.mode === 'topic_practice' && <Badge>{t('ent.start.practice')}</Badge>}
      {!session.paused &&
        toolsFor(session.subject).map((name) => {
          const Icon = TOOL_ICONS[name];
          return (
            <IconButton
              key={name}
              label={t(`ent.tools.${name}`)}
              icon={<Icon size={16} strokeWidth={1.6} aria-hidden="true" />}
              data-tool-toggle={name}
              aria-expanded={tool === name}
              className="aria-expanded:bg-active aria-expanded:text-fg"
              onClick={() => onTool(name)}
            />
          );
        })}
      {timed && <Countdown id={id} session={session} />}
      {timed && !session.paused && (
        <Button disabled={busy} onClick={() => void useEntStore.getState().pause(id)}>
          {t('ent.exam.pause')}
        </Button>
      )}
      {!session.paused && (
        <Button disabled={busy} onClick={onFinish}>
          {t('ent.exam.finish')}
        </Button>
      )}
    </ViewHeader>
  );
}
