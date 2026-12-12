import { useContext, useMemo, useState } from 'react';
import {
  bundledNames,
  MEDIA_SIZE,
  mediaIn,
  rememberLocalMedia,
  rememberSessionMedia,
  UPLOAD_DIR,
  type MediaFolder,
} from '@/components/illustrations/media';
import { Scene } from '@/components/story/Scene';
import type { SceneId } from '@/types/story.types';
import { removePlainBackground } from './background';
import type { Json } from './json';
import { MediaContext, SCENE_IDS } from './mediaContext';
import { uploadMedia, type SaveTarget } from './save';
import styles from './StudioPage.module.css';

function usePictures(folder: MediaFolder) {
  const { version } = useContext(MediaContext);
  // `version` changes after an upload: read the library again.
  return useMemo(() => (version >= 0 ? mediaIn(folder) : {}), [folder, version]);
}

/** Pictures and videos of several folders, by name (videos last). */
function useMedia(folders: MediaFolder[]) {
  const { version } = useContext(MediaContext);
  const key = folders.join(',');
  return useMemo(() => {
    if (version < 0) return {};
    const all: Record<string, { url: string; folder: MediaFolder }> = {};
    for (const f of key.split(',') as MediaFolder[])
      for (const [name, url] of Object.entries(mediaIn(f))) all[name] = { url, folder: f };
    return all;
  }, [key, version]);
}

/** A picture, or a video's first frame (it plays while hovered). */
export function Thumb({
  src,
  folder,
  className,
}: {
  src: string;
  folder: MediaFolder;
  className: string | undefined;
}) {
  if (folder !== 'videos')
    return <img src={src} alt="" className={className} data-folder={folder} />;
  return (
    <video
      src={src}
      className={className}
      data-folder={folder}
      muted
      loop
      playsInline
      preload="metadata"
      onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)}
      onMouseLeave={(e) => e.currentTarget.pause()}
    />
  );
}

/** Pick a picture (or a video) from the library, seeing them all. */
export function MediaPicker({
  folder,
  also = [],
  value,
  onChange,
  optional = false,
}: {
  folder: MediaFolder;
  /** Other folders to choose from as well (a moment shows a photo or a video). */
  also?: MediaFolder[];
  value: string;
  onChange: (name: string) => void;
  optional?: boolean;
}) {
  const media = useMedia([folder, ...also]);
  const [open, setOpen] = useState(false);
  const current = media[value];
  const url = current?.url;
  return (
    <div className={styles.picker}>
      <div className={styles.pickerCurrent}>
        {current ? (
          <Thumb src={current.url} folder={current.folder} className={styles.thumb} />
        ) : (
          <span className={styles.thumbEmpty} data-folder={folder}>
            {value ? 'missing' : 'none'}
          </span>
        )}
        <div className={styles.pickerInfo}>
          <code>{value || (also.length > 0 ? '(none)' : '(no picture)')}</code>
          {value && !url && <span className={styles.error}>Not in the library</span>}
          <button type="button" className={styles.add} onClick={() => setOpen((o) => !o)}>
            {open ? 'Close' : also.length > 0 ? 'Change' : 'Change picture'}
          </button>
        </div>
      </div>
      {open && (
        <div className={styles.gallery}>
          {optional && (
            <button
              type="button"
              className={styles.tile}
              aria-pressed={!value}
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              <span className={styles.thumbEmpty} data-folder={folder}>
                none
              </span>
              <span>{also.length > 0 ? 'None' : 'No picture'}</span>
            </button>
          )}
          {Object.entries(media).map(([name, m]) => (
            <button
              key={name}
              type="button"
              className={styles.tile}
              aria-pressed={name === value}
              onClick={() => {
                onChange(name);
                setOpen(false);
              }}
            >
              <Thumb src={m.url} folder={m.folder} className={styles.thumb} />
              <span>
                {name}
                {m.folder === 'videos' ? ' ▶' : ''}
              </span>
            </button>
          ))}
          <p className={styles.muted}>New pictures and videos: Global → Media → Library.</p>
        </div>
      )}
    </div>
  );
}

/** Pick who speaks, by face and name. */
export function SpeakerPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { characters } = useContext(MediaContext);
  const avatars = usePictures('avatars');
  return (
    <div className={styles.speakers}>
      {Object.entries(characters).map(([id, c]) => (
        <button
          key={id}
          type="button"
          className={styles.speaker}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {avatars[c.avatar] ? (
            <img src={avatars[c.avatar]} alt="" />
          ) : (
            <span className={styles.thumbEmpty} data-folder="avatars" />
          )}
          <span>
            <strong>{c.name}</strong>
            <small>{c.role}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/** The drawn scene: a choice and a live preview. */
export function SceneField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  // The opening is a moment of its own, not a drawn scene: the video before the intro.
  if (value === 'opening')
    return <code className={styles.muted}>opening · plays before the intro (a video)</code>;
  return (
    <div className={styles.sceneField}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {!SCENE_IDS.includes(value as SceneId) && <option value={value}>{value}</option>}
        {SCENE_IDS.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
      {SCENE_IDS.includes(value as SceneId) && (
        <div className={styles.scenePreview}>
          <Scene id={value as SceneId} />
        </div>
      )}
    </div>
  );
}

/** Small faces and pictures in a collapsed card, so each line shows what goes with it. */
export function ItemThumbs({ item }: { item: Json }) {
  const { characters } = useContext(MediaContext);
  const avatars = usePictures('avatars');
  const pictures = usePictures('pictures');
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const speaker = typeof item.speaker === 'string' ? characters[item.speaker] : undefined;
  const image = typeof item.image === 'string' ? pictures[item.image] : undefined;
  const avatar = typeof item.avatar === 'string' ? avatars[item.avatar] : undefined;
  const face = avatar ?? (speaker ? avatars[speaker.avatar] : undefined);
  if (!face && !image) return null;
  return (
    <span className={styles.itemThumbs}>
      {face && <img src={face} alt="" className={styles.face} title={speaker?.name} />}
      {image && <img src={image} alt="" className={styles.mini} />}
    </span>
  );
}

/* --------------------------------------------------------------- library */

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.\w+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

type PictureFolder = Exclude<MediaFolder, 'videos'>;

/** Videos are uploaded as they are: MP4 (H.264) or WebM, up to this size. */
const MAX_VIDEO_BYTES = 15_000_000;

/** Crops and scales a picture to the folder's size and encodes it as WebP. */
async function toWebp(file: File, folder: PictureFolder): Promise<{ blob: Blob; url: string }> {
  const { w, h } = MEDIA_SIZE[folder];
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  const scale = Math.max(w / bmp.width, h / bmp.height);
  const dw = bmp.width * scale;
  const dh = bmp.height * scale;
  ctx.drawImage(bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
  // Avatars sit on the game's backgrounds: a plain background (white, usually) is removed.
  if (folder === 'avatars') {
    const pixels = ctx.getImageData(0, 0, w, h);
    if (removePlainBackground(pixels.data, w, h)) ctx.putImageData(pixels, 0, 0);
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86));
  if (!blob || blob.type !== 'image/webp')
    throw new Error('This browser cannot make WebP pictures: use Chrome, Edge or Firefox.');
  const url = await new Promise<string>((r) => {
    const fr = new FileReader();
    fr.onload = () => r(String(fr.result));
    fr.readAsDataURL(blob);
  });
  return { blob, url };
}

const FOLDER_LABEL: Record<MediaFolder, string> = {
  pictures: 'Story pictures',
  photos: 'Scene photos',
  avatars: 'Avatars',
  videos: 'Videos',
};

/** Every picture and video, where it is used, and uploads. */
export function MediaLibrary({
  target,
  usage,
  onUploaded,
}: {
  target: SaveTarget;
  usage: (folder: MediaFolder, name: string) => string[];
  onUploaded: (message: string) => void;
}) {
  const [folder, setFolder] = useState<MediaFolder>('pictures');
  const pictures = usePictures(folder);
  const shipped = bundledNames(folder);
  const [draft, setDraft] = useState<{ name: string; url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const videos = folder === 'videos';
  const size = videos ? null : MEDIA_SIZE[folder];
  const replacing = draft ? draft.name in pictures : false;
  const what = videos ? 'video' : 'picture';

  const pick = (file: File) => {
    setError(null);
    const name = slug(file.name) || what;
    if (videos) {
      if (file.type !== 'video/mp4' && file.type !== 'video/webm')
        return setError('Videos: MP4 (H.264) or WebM.');
      if (file.size > MAX_VIDEO_BYTES)
        return setError(
          `This video is ${(file.size / 1e6).toFixed(1)} MB: the most is 15 MB. Export it shorter or at 720p.`,
        );
      setDraft({ name, url: URL.createObjectURL(file), blob: file });
      return;
    }
    toWebp(file, folder)
      .then(({ blob, url }) => setDraft({ name, url, blob }))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };

  return (
    <div className={styles.form}>
      <div className={styles.tabs} role="tablist">
        {(['pictures', 'photos', 'avatars', 'videos'] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === folder}
            onClick={() => {
              setFolder(f);
              setDraft(null);
              setError(null);
            }}
          >
            {FOLDER_LABEL[f]}
          </button>
        ))}
      </div>

      <section className={styles.extra}>
        <h2>Upload {FOLDER_LABEL[folder].toLowerCase().replace(/s$/, '')}</h2>
        <p className={styles.muted}>
          {size
            ? `Any JPG, PNG or WebP: it is cropped to ${String(size.w)}×${String(size.h)} and saved as WebP.`
            : 'An MP4 (H.264) or WebM file of up to 15 MB, uploaded as it is: 720p and under a minute keep it light. It plays with its sound before the intro (opening), or silently looped in place of a scene photo.'}{' '}
          Uploading with the name of an existing {what} replaces it everywhere it is used.
        </p>
        <input
          type="file"
          accept={videos ? 'video/mp4,video/webm' : 'image/png,image/jpeg,image/webp'}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) pick(file);
          }}
        />
        {draft && (
          <div className={styles.uploadRow}>
            {videos ? (
              <video src={draft.url} className={styles.thumbLarge} data-folder={folder} controls />
            ) : (
              <img src={draft.url} alt="" className={styles.thumbLarge} data-folder={folder} />
            )}
            <div className={styles.fields}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Name</span>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: slug(e.target.value) })}
                />
              </label>
              <p className={styles.muted}>
                {draft.blob.size > 1e6
                  ? `${(draft.blob.size / 1e6).toFixed(1)} MB`
                  : `${String(Math.round(draft.blob.size / 1024))} KB`}{' '}
                · {replacing ? `replaces “${draft.name}”` : `new ${what}`}
              </p>
              <button
                type="button"
                className={styles.add}
                disabled={busy || target.target === 'none' || !draft.name}
                onClick={() => {
                  setBusy(true);
                  setError(null);
                  uploadMedia(UPLOAD_DIR[folder], draft.name, draft.blob)
                    .then((message) => {
                      // Shown from this browser until the deploy ships it (videos: this session).
                      if (videos) rememberSessionMedia(folder, draft.name, draft.url);
                      else rememberLocalMedia(folder, draft.name, draft.url);
                      setDraft(null);
                      onUploaded(message);
                    })
                    .catch((err: unknown) =>
                      setError(err instanceof Error ? err.message : String(err)),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                {busy
                  ? 'Uploading…'
                  : target.target === 'github'
                    ? `Upload and commit to ${target.branch}`
                    : 'Upload to the project'}
              </button>
              {target.target === 'none' && (
                <p className={styles.muted}>Uploading needs the dev server or the studio site.</p>
              )}
            </div>
          </div>
        )}
        {error && <p className={styles.error}>{error}</p>}
      </section>

      <div className={styles.library}>
        {Object.keys(pictures).length === 0 && <p className={styles.muted}>No {what}s yet.</p>}
        {Object.entries(pictures).map(([name, src]) => {
          const used = usage(folder, name);
          return (
            <figure key={name} className={styles.libraryItem}>
              <Thumb src={src} folder={folder} className={styles.thumbLarge} />
              <figcaption>
                <code>{name}</code>
                {!shipped.includes(name) && <small className={styles.pending}>deploying</small>}
                <small className={styles.muted}>
                  {used.length > 0 ? `Used by ${used.join(', ')}` : 'Not used'}
                </small>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
