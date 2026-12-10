import type { Gender } from '@/types/simulation.types';
import femaleFull from '@/assets/survivors/female-full.webp';
import maleFull from '@/assets/survivors/male-full.webp';

/** The survivor standing, whole body, for the survivor choice at the start of a game. */
export const SURVIVOR_FULL: Record<Gender, string> = { male: maleFull, female: femaleFull };

export const SURVIVOR_LABEL: Record<Gender, string> = { male: 'Man', female: 'Woman' };
