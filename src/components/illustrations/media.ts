/**
 * Every bundled picture, found by folder: a file added to one of these folders (by hand or from
 * the Studio) is available by its name, without touching code.
 *
 * - pictures: the tall illustrations of story popups (560×1003): src/assets/intro and
 *   src/assets/disasters.
 * - avatars: the portraits of who speaks (about 480×460): src/assets/avatars.
 * - photos: wide scene photos shown across the top of a popup instead of a drawn scene
 *   (1376×768): src/assets/photos.
 *
 * In the studio build, pictures uploaded this session show up straight away (from this browser)
 * while the deploy that ships them runs.
 */

export type MediaFolder = 'pictures' | 'avatars' | 'photos';

const byName = (files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).map(([path, url]) => [
      path.replace(/^.*\//, '').replace(/\.\w+$/, ''),
      url,
    ]),
  );

const BUNDLED: Record<MediaFolder, Record<string, string>> = {
  pictures: {
    ...byName(
      import.meta.glob<string>('/src/assets/disasters/*.{webp,png,jpg}', {
        eager: true,
        import: 'default',
      }),
    ),
    ...byName(
      import.meta.glob<string>('/src/assets/intro/*.{webp,png,jpg}', {
        eager: true,
        import: 'default',
      }),
    ),
  },
  avatars: byName(
    import.meta.glob<string>('/src/assets/avatars/*.{webp,png,jpg}', {
      eager: true,
      import: 'default',
    }),
  ),
  photos: byName(
    import.meta.glob<string>('/src/assets/photos/*.{webp,png,jpg}', {
      eager: true,
      import: 'default',
    }),
  ),
};

/** Where uploads go in the repository, by folder. */
export const UPLOAD_DIR: Record<MediaFolder, string> = {
  pictures: 'intro',
  avatars: 'avatars',
  photos: 'photos',
};

/** Size uploads are cropped to, by folder. */
export const MEDIA_SIZE: Record<MediaFolder, { w: number; h: number }> = {
  pictures: { w: 560, h: 1003 },
  avatars: { w: 480, h: 460 },
  photos: { w: 1376, h: 768 },
};

const LOCAL_KEY = 'shelter.studio.media.v1';

/** Pictures uploaded from this browser that the current build may not ship yet. */
export function localMedia(): Record<string, string> {
  if (typeof __STUDIO__ === 'undefined' || !__STUDIO__ || typeof localStorage === 'undefined')
    return {};
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function rememberLocalMedia(folder: MediaFolder, name: string, dataUrl: string | null) {
  const all = localMedia();
  const k = `${folder}/${name}`;
  const next = Object.fromEntries(Object.entries(all).filter(([key]) => key !== k));
  if (dataUrl) next[k] = dataUrl;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  } catch {
    // Storage full: the picture still shows after the deploy.
  }
}

/** Every picture of a folder by name: bundled ones, then this browser's uploads. */
export function mediaIn(folder: MediaFolder): Record<string, string> {
  const local = Object.fromEntries(
    Object.entries(localMedia())
      .filter(([k]) => k.startsWith(`${folder}/`))
      .map(([k, url]) => [k.slice(folder.length + 1), url]),
  );
  return { ...BUNDLED[folder], ...local };
}

export function mediaUrl(folder: MediaFolder, name: string | undefined): string | undefined {
  return name ? mediaIn(folder)[name] : undefined;
}

/** Names in the build itself (not just uploaded here). */
export function bundledNames(folder: MediaFolder): string[] {
  return Object.keys(BUNDLED[folder]);
}
