import type { EventLogEntry, Reception } from '@/types/event.types';

/**
 * What the radio voice reads aloud for a log entry: only what comes in over the air (broadcasts,
 * answers, voices found by scanning), never the survivor's own calls. Pure: the browser part is
 * in radioVoice.ts.
 */

/** How the air sounds while a message plays: static under the voice, louder as it gets worse. */
export type AirSound = 'clear' | 'partial' | 'garbled' | 'unintelligible' | 'lost';

export interface RadioScript {
  /** The pieces spoken, in order; between two pieces a gap was lost to static. */
  pieces: string[];
  /** Who speaks (picks the voice), if anyone could be made out. */
  speaker: string | undefined;
  air: AirSound;
}

/** Whether an entry is heard over the radio (and so read aloud). */
export function spoken(entry: EventLogEntry): boolean {
  return entry.category === 'radio' && entry.radio !== 'outgoing';
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Splits a message into what the voice says. `gap` is the written mark of lost words ("[…]");
 * `cues` are the written descriptions of interference that may open a message ("Heavy
 * static."): they describe the air, so they are played as static, not read. Quotation marks
 * are dropped.
 */
export function radioScript(
  entry: EventLogEntry,
  gap: string,
  cues: readonly string[],
): RadioScript {
  const air: AirSound = (entry.reception ?? 'clear') as Reception;
  if (air === 'unintelligible' || air === 'lost') return { pieces: [], speaker: undefined, air };
  let text = entry.message.trim();
  for (const cue of cues) {
    if (cue && text.startsWith(cue)) {
      text = text.slice(cue.length).trim();
      break;
    }
  }
  text = text.replace(/[“”«»„"「」『』]/g, '');
  const pieces = gap
    ? text
        .split(new RegExp(`\\s*${escape(gap)}\\s*`))
        // A piece starting after a gap may open with the punctuation that followed the lost words.
        .map((p) => p.trim().replace(/^[.,;:!?。，、！？；：]+\s*/u, ''))
        .filter((p) => /[\p{L}\p{N}]/u.test(p))
    : [text];
  return { pieces, speaker: entry.speaker, air };
}
