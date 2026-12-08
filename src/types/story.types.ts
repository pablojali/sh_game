/** Who speaks in the story: the news anchor or the army general. Same ids as radio speakers. */
export type SpeakerId = 'anchor' | 'general';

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
