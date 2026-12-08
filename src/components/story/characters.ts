import anchorImage from '@/assets/avatars/anchor.webp';
import generalImage from '@/assets/avatars/general.webp';
import type { SpeakerId } from '@/types/story.types';

export interface Character {
  name: string;
  role: string;
  image: string;
}

/** The voices of the outside world. */
export const CHARACTERS: Record<SpeakerId, Character> = {
  anchor: { name: 'Tomás Ferro', role: 'Emergency Broadcast Network', image: anchorImage },
  general: { name: 'Gen. Inés Duarte', role: 'Army Rescue Command', image: generalImage },
};
