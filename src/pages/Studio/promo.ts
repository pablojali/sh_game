import type { InboxFile } from './inbox';
import { studioApi } from './api';

/** The voice-over languages (the game's). */
export const LANGS = [
  ['es', 'Spanish'],
  ['en', 'English'],
  ['pt', 'Portuguese'],
  ['fr', 'French'],
  ['de', 'German'],
  ['ja', 'Japanese'],
  ['zh', 'Chinese'],
] as const;

/** The name a promo's uploads go under (null: not usable). */
export const promoName = (name: string): string | null => {
  const slug = name.trim().toLowerCase();
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 20 ? slug : null;
};

/** The inbox files uploaded for promo videos. */
export const uploadsOf = (files: InboxFile[]) => files.filter((f) => f.name.startsWith('promo-'));

/** Where the studio plays (or downloads) a finished video. */
export const promoUrl = (file: InboxFile, download = false) =>
  studioApi(
    `promo/raw?name=${encodeURIComponent(file.name)}&v=${file.sha ?? String(file.size)}${download ? '&download' : ''}`,
  );

export async function listPromo(): Promise<InboxFile[]> {
  const res = await fetch(studioApi('promo'));
  const body = (await res.json().catch(() => ({}))) as { files?: InboxFile[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body.files ?? [];
}
