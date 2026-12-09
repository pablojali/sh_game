import { mediaUrl } from '@/components/illustrations/media';
import { dataValues } from '@/data/files';
import type { SpeakerId } from '@/types/story.types';

export interface Character {
  name: string;
  role: string;
  image: string;
}

export interface CharacterData {
  name: string;
  role: string;
  /** A picture name in src/assets/avatars. */
  avatar: string;
}

/** The voices of the outside world: data/characters/characters.json, avatars by name. */
export const CHARACTERS: Record<SpeakerId, Character> = Object.fromEntries(
  Object.entries(dataValues().characters as Record<SpeakerId, CharacterData>).map(([id, c]) => [
    id,
    { name: c.name, role: c.role, image: mediaUrl('avatars', c.avatar) ?? '' },
  ]),
) as Record<SpeakerId, Character>;
