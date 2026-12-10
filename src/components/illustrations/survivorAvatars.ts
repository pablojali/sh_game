import type { Gender } from '@/types/simulation.types';

/** Portraits for the survivor choice at the start of a game (none yet: a drawn silhouette). */
export const SURVIVOR_AVATARS: Partial<Record<Gender, string>> = {};

export const SURVIVOR_LABEL: Record<Gender, string> = { male: 'Man', female: 'Woman' };
