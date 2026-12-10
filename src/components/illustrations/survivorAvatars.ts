import type { Gender } from '@/types/simulation.types';
import female from '@/assets/survivors/female.webp';
import male from '@/assets/survivors/male.webp';

/** Portraits for the survivor choice at the start of a game. */
export const SURVIVOR_AVATARS: Record<Gender, string> = { male, female };

export const SURVIVOR_LABEL: Record<Gender, string> = { male: 'Man', female: 'Woman' };
