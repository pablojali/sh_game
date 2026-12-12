import { useContext, useMemo, useState } from 'react';
import {
  bundledNames,
  MEDIA_SIZE,
  mediaIn,
  rememberLocalMedia,
  UPLOAD_DIR,
  type MediaFolder,
} from '@/components/illustrations/media';
import { Scene } from '@/components/story/Scene';
import type { SceneId } from '@/types/story.types';
import { removePlainBackground } from './background';
import type { Json } from './json';
import { MediaContext, SCENE_IDS } from './mediaContext';
import { uploadPicture, type SaveTarget } from './save';
import styles from './StudioPage.module.css';

function usePictures(folder: MediaFolder) {
  const { version } = useContext(MediaContext);
  // `version` changes after an upload: read the library again.
  return useMemo(() => (version >= 0 ? mediaIn(folder) : {}), [folder, version]);
}

/** Pick a picture from the library, seeing them all. */
export function MediaPicker({
  folder,
  value,
  onChange,
  optional = false,
}: {
  folder: MediaFolder;
  value: string;
  onChange: (name: string) => void;
  optional?: boolean;
}) {
  const pictures = usePictures(folder);
  const [open, setOpen] = useState(false);
  const url = pictures[value];
  return (
    <div className={styles.picker}>
      <div className={styles.pickerCurrent}>
        {url ? (
          <img src={url} alt="" className={styles.thumb} data-folder={folder} />
        ) : (
          <span className={styles.thumbEmpty} data-folder={folder}>
            {value ? 'missing' : 'none'}
          </span>
        )}
        <div className={styles.pickerInfo}>
          <code>{value || '(no picture)'}</code>
          {value && !url && <span className={styles.error}>Not in the library</span>}
          <button type="button" className={styles.add} onClick={() => setOpen((o) => !o)}>
            {open ? 'Close' : 'Change picture'}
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
              <span>No picture</span>
            </button>
          )}
          {Object.entries(pictures).map(([name, src]) => (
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
              <img src={src} alt="" className={styles.thumb} data-folder={folder} />
              <span>{name}</span>
            </button>
          ))}
          <p className={styles.muted}>New pictures: Characters &amp; pictures → Pictures.</p>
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

/** Crops and scales a picture to the folder's size and encodes it as WebP. */
async function toWebp(file: File, folder: MediaFolder): Promise<{ blob: Blob; url: string }> {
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
};

/** Every picture, where it is used, and uploads. */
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
  const { w, h } = MEDIA_SIZE[folder];
  const replacing = draft ? draft.name in pictures : false;

  return (
    <div className={styles.form}>
      <div className={styles.tabs} role="tablist">
        {(['pictures', 'photos', 'avatars'] as const).map((f) => (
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
          Any JPG, PNG or WebP: it is cropped to {w}×{h} and saved as WebP. Uploading with the name
          of an existing picture replaces it everywhere it is used.
        </p>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            setError(null);
            if (!file) return;
            toWebp(file, folder)
              .then(({ blob, url }) => setDraft({ name: slug(file.name) || 'picture', url, blob }))
              .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
          }}
        />
        {draft && (
          <div className={styles.uploadRow}>
            <img src={draft.url} alt="" className={styles.thumbLarge} data-folder={folder} />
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
                {Math.round(draft.blob.size / 1024)} KB ·{' '}
                {replacing ? `replaces “${draft.name}”` : 'new picture'}
              </p>
              <button
                type="button"
                className={styles.add}
                disabled={busy || target.target === 'none' || !draft.name}
                onClick={() => {
                  setBusy(true);
                  setError(null);
                  uploadPicture(UPLOAD_DIR[folder], draft.name, draft.blob)
                    .then((message) => {
                      rememberLocalMedia(folder, draft.name, draft.url);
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
        {Object.entries(pictures).map(([name, src]) => {
          const used = usage(folder, name);
          return (
            <figure key={name} className={styles.libraryItem}>
              <img src={src} alt="" className={styles.thumbLarge} data-folder={folder} />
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
