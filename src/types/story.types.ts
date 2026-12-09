/**
 * Who speaks in the story: the id of a character in data/characters/characters.json (e.g. the
 * news anchor "anchor" or the army general "general"). Same ids as radio speakers.
 */
export type SpeakerId = string;

export type SceneId =
  | 'dawn'
  | 'quake'
  | 'ruins'
  | 'hatch'
  | 'radio'
  | 'outside'
  | 'cache'
  | 'supplies'
  | 'scraps'
  | 'nothing'
  | 'injured'
  | 'rescued'
  | 'extraction'
  | 'killed';

/** One step of a scenario's opening sequence. `{days}` and `{lockdown}` are filled in. */
export interface IntroSlide {
  scene: SceneId;
  /** Optional portrait illustration (a key of INTRO_IMAGES) shown instead of the drawn scene. */
  image?: string;
  speaker: SpeakerId;
  text: string;
}
