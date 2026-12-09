import { mediaUrl } from '@/components/illustrations/media';
import { dataValues } from '@/data/files';
import type { SpeakerId } from '@/types/story.types';

export interface Character {
  name: string;
  role: string;
  image: string;
}

export interface CharacterData {
  /** What texts use to pick this speaker, e.g. "general". */
  id: string;
  name: string;
  role: string;
  /** A picture name in src/assets/avatars. */
  avatar: string;
}

/** The character list as a lookup by id (the first one wins on a repeated id). */
export function charactersById(list: readonly CharacterData[]): Record<string, CharacterData> {
  const out: Record<string, CharacterData> = {};
  for (const c of list) if (c.id && !(c.id in out)) out[c.id] = c;
  return out;
}

/** The voices of the outside world: data/characters/characters.json, avatars by name. */
const CHARACTERS: Record<string, Character> = Object.fromEntries(
  Object.entries(charactersById(dataValues().characters as CharacterData[])).map(([id, c]) => [
    id,
    { name: c.name, role: c.role, image: mediaUrl('avatars', c.avatar) ?? '' },
  ]),
);

/** Who says a line; null for an id no character has. */
export function characterFor(id: SpeakerId): Character | null {
  return CHARACTERS[id] ?? null;
}
