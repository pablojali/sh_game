import { useEffect, useRef } from 'react';
import { radioScript, spoken } from '@/audio/radioScript';
import { radioVoice } from '@/audio/radioVoice';
import { getLocale, t } from '@/i18n/i18n';
import type { SimulationState } from '@/types/simulation.types';

/** The written descriptions of interference that may open a message: played as static. */
const CUES = [
  'log.rxStatic',
  'log.rxBreaking',
  'log.rxFragments',
  'log.rxVoiceLost',
  'log.rxInterrupted',
];

const lastSeq = (game: SimulationState) => game.events.at(-1)?.seq ?? 0;

/**
 * Reads aloud what comes in over the radio as it happens (never what was already in the log when
 * the game opened, never the survivor's own calls). Draws nothing.
 */
export function RadioVoiceLayer({ game }: { game: SimulationState }) {
  const seen = useRef({ seed: game.seed, seq: lastSeq(game) });

  useEffect(() => {
    if (seen.current.seed !== game.seed) {
      seen.current = { seed: game.seed, seq: lastSeq(game) };
      return;
    }
    const fresh = game.events.filter((e) => e.seq > seen.current.seq && spoken(e));
    seen.current.seq = lastSeq(game);
    const cues = CUES.map((k) => t(k));
    for (const entry of fresh)
      radioVoice.play(radioScript(entry, t('log.rxGap'), cues), getLocale());
  }, [game]);

  useEffect(() => () => radioVoice.stop(), []);
  return null;
}
