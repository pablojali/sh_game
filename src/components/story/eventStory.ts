import { logTimestamp, radioHeadline, radioKind } from '@/engine';
import { t } from '@/i18n/i18n';
import type { EventLogEntry } from '@/types/event.types';
import type { SimulationContent } from '@/types/simulation.types';
import type { SceneId } from '@/types/story.types';
import type { StoryDialogProps } from './StoryDialog';
import { sceneryMedia, visual } from '@/components/illustrations/media';

export type EventStory = Pick<
  StoryDialogProps,
  | 'scene'
  | 'image'
  | 'video'
  | 'speaker'
  | 'inPerson'
  | 'kicker'
  | 'title'
  | 'text'
  | 'tone'
  | 'variant'
> & {
  /** Label of the button that closes the popup. */
  action?: string;
};

/**
 * The scene of a popup, with the scenario's photo or video for it in place of the drawing (if it
 * has one).
 */
function staged(
  scene: SceneId,
  content: SimulationContent,
): Pick<EventStory, 'scene' | 'image' | 'video'> {
  const shown = visual(sceneryMedia(content, scene));
  return { scene, image: shown?.url, video: shown?.video };
}

const OUTCOME_SCENES: Record<string, SceneId> = {
  'expedition-cache': 'cache',
  'expedition-supplies': 'supplies',
  'expedition-scraps': 'scraps',
  'expedition-nothing': 'nothing',
  'expedition-injured': 'injured',
  'expedition-rescued': 'rescued',
  'expedition-killed': 'killed',
};

/**
 * The log entries that interrupt play with a popup: radio news and army orders, the end of the lockdown,
 * forced departures and every return from outside. (A trip the player chose was already
 * confirmed in a dialog, so its departure is not repeated.)
 */
export function storyFor(event: EventLogEntry, content: SimulationContent): EventStory | null {
  const when = logTimestamp(event.tick, content);
  const stamp = `${when.date} · ${when.time}`;
  if (event.category === 'radio') {
    // Weather, survivor chatter and family messages come up as small radio toasts; news and
    // orders interrupt play.
    const kind = radioKind(event);
    // The survivor's own transmissions and what scanning picks up show in the radio itself.
    if (
      kind === 'chatter' ||
      kind === 'weather' ||
      kind === 'personal' ||
      kind === 'outgoing' ||
      kind === 'scan'
    )
      return null;
    const title = radioHeadline(event);
    // Scripted lines may repeat the title ("Weather: …"); the popup already shows it.
    const text = title
      ? event.message.replace(new RegExp(`^${title}:\\s*`, 'i'), '')
      : event.message;
    return {
      variant: 'radio',
      speaker: event.speaker ?? 'anchor',
      kicker: stamp,
      title: title || undefined,
      text: text.charAt(0).toUpperCase() + text.slice(1),
    };
  }
  if (event.eventId === 'survived' || event.eventId === 'radio-rescue') {
    return {
      ...staged('extraction', content),
      speaker: event.speaker ?? 'general',
      inPerson: true,
      kicker: t('story.dayStamp', { day: content.scenario.durationDays, stamp }),
      title: event.title,
      text: event.message,
      tone: 'good',
      action: t('story.leaveShelter'),
    };
  }
  if (event.eventId === 'lockdown-over') {
    return {
      ...staged('hatch', content),
      kicker: stamp,
      title: event.title,
      text: event.message,
      tone: 'good',
    };
  }
  if (event.eventId === 'expedition-depart' && event.origin !== 'player') {
    return {
      ...staged('outside', content),
      kicker: stamp,
      title: event.title,
      text: event.message,
      tone: 'bad',
    };
  }
  const scene = OUTCOME_SCENES[event.eventId];
  if (scene) {
    return {
      ...staged(scene, content),
      kicker: t('story.backFromOutside', { stamp }),
      title: event.title,
      text: event.message,
      tone: event.severity === 'critical' ? 'bad' : 'good',
    };
  }
  return null;
}
