import { createContext } from 'react';
import type { CharacterData } from '@/components/story/characters';
import type { SceneId } from '@/types/story.types';

/** What the pickers need from the page: the characters being edited and the picture list. */
export interface StudioMedia {
  characters: Record<string, CharacterData>;
  /** Bumped after an upload so pickers list the new picture. */
  version: number;
}

export const MediaContext = createContext<StudioMedia>({ characters: {}, version: 0 });

export const SCENE_IDS: SceneId[] = [
  'dawn',
  'quake',
  'ruins',
  'hatch',
  'radio',
  'outside',
  'cache',
  'supplies',
  'scraps',
  'nothing',
  'injured',
  'rescued',
  'extraction',
  'killed',
];
