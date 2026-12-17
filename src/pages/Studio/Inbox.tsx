import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { INBOX_MAX_BYTES } from '../../../studio-server/inbox';
import {
  ACCEPT,
  fileFor,
  INBOX_REQUESTS,
  listInbox,
  rawUrl,
  SHELTER_CANVAS,
  SHELTER_LAYERS,
  saveToInbox,
  sizeLabel,
  type InboxFile,
  type InboxRequest,
} from './inbox';
import type { SaveTarget } from './save';
import styles from './StudioPage.module.css';

const OTHER: InboxRequest = {
  id: '',
  title: 'Something else',
  kind: 'picture or video',
  group: 'Other',
  details: 'Anything not on the list: give it a name Claude will recognise.',
};

const GROUPS = [...new Set(INBOX_REQUESTS.map((r) => r.group))];

/** A file picked in the studio, not saved yet. */
interface Staged {
  file: File;
  url: string;
  video: boolean;
}

type ItemState = 'staged' | 'received' | 'inGame' | 'missing' | 'optional';

const STATE_LABEL: Record<ItemState, string> = {
  staged: 'ready to save',
  received: 'uploaded · waiting for Claude',
  inGame: 'in the game',
  missing: 'missing',
  optional: 'optional',
};

const stateOf = (
  r: InboxRequest,
  files: InboxFile[] | null,
  staged: Record<string, Staged>,
): ItemState =>
  staged[r.id]
    ? 'staged'
    : files && fileFor(files, r.id)
      ? 'received'
      : r.current || r.inGame
        ? 'inGame'
        : r.optional
          ? 'optional'
          : 'missing';

/**
 * Uploads for Claude: what the game uses now, what has arrived, what is still missing. Picked
 * files wait in the page until Save, which commits them all together.
 */
export function Inbox({ target, onCount }: { target: SaveTarget; onCount: (n: number) => void }) {
  const [files, setFiles] = useState<InboxFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staged, setStaged] = useState<Record<string, Staged>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(() => {
    listInbox()
      .then((list) => {
        setFiles(list);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => {
    if (target.target !== 'none') refresh();
  }, [target.target, refresh]);
  useEffect(() => {
    if (files) onCount(INBOX_REQUESTS.filter((r) => stateOf(r, files, {}) === 'missing').length);
  }, [files, onCount]);

  const names = Object.keys(staged);
  // Leaving the page with picked files that are not saved asks first.
  useEffect(() => {
    if (names.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [names.length]);

  const stage = (id: string, file: File) => {
    setSaved(null);
    setStaged((s) => {
      if (s[id]) URL.revokeObjectURL(s[id].url);
      return {
        ...s,
        [id]: { file, url: URL.createObjectURL(file), video: file.type.startsWith('video/') },
      };
    });
  };
  const unstage = (id: string) =>
    setStaged((s) => {
      const { [id]: gone, ...rest } = s;
      if (gone) URL.revokeObjectURL(gone.url);
      return rest;
    });
  const discard = () => {
    for (const s of Object.values(staged)) URL.revokeObjectURL(s.url);
    setStaged({});
  };
  const save = () => {
    setSaving(true);
    setSaved(null);
    saveToInbox(Object.entries(staged).map(([name, s]) => ({ name, file: s.file })))
      .then((text) => {
        setSaved({ kind: 'ok', text });
        discard();
        refresh();
      })
      .catch((e: unknown) =>
        setSaved({ kind: 'error', text: e instanceof Error ? e.message : String(e) }),
      )
      .finally(() => setSaving(false));
  };

  if (target.target === 'none')
    return <p className={styles.muted}>Uploading needs the dev server or the studio site.</p>;

  const states = INBOX_REQUESTS.map((r) => ({ r, state: stateOf(r, files, staged) }));
  const count = (st: ItemState) => states.filter((x) => x.state === st).length;
  const missing = states.filter((x) => x.state === 'missing').map((x) => x.r);
  const others = files?.filter((f) => !INBOX_REQUESTS.some((r) => fileFor([f], r.id))) ?? [];

  return (
    <div className={styles.form}>
      {error && <p className={styles.error}>{error}</p>}
      {files && (
        <section className={styles.inboxSummary}>
          <p>
            <span data-state="inGame">{count('inGame')} in the game</span>
            <span data-state="received">{count('received')} uploaded, waiting for Claude</span>
            <span data-state="missing">{missing.length} missing</span>
            {count('optional') > 0 && (
              <span data-state="optional">{count('optional')} optional, not sent</span>
            )}
          </p>
          {missing.length > 0 && (
            <p className={styles.muted}>Still missing: {missing.map((r) => r.title).join(' · ')}</p>
          )}
        </section>
      )}

      {(names.length > 0 || saved) && (
        <div className={styles.inboxSave} data-kind={saved?.kind}>
          {names.length > 0 ? (
            <>
              <span>
                {names.length === 1 ? '1 file' : `${String(names.length)} files`} ready to save
                {target.target === 'github' ? ' (one commit to GitHub)' : ' (to the inbox folder)'}
              </span>
              <Button variant="ghost" onClick={discard} disabled={saving}>
                Discard
              </Button>
              <Button onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </>
          ) : (
            <span>{saved?.text}</span>
          )}
        </div>
      )}

      {GROUPS.map((group) => (
        <section key={group} className={styles.inboxGroup}>
          <h2>{group}</h2>
          {group === SHELTER_LAYERS[0]?.group && (
            <>
              <p className={styles.muted}>
                Every layer is a PNG of {SHELTER_CANVAS.w}×{SHELTER_CANVAS.h} pixels or larger in
                the same proportions (2752×1536, 2720×1530…), transparent except for its own part,
                drawn exactly where it goes in the whole picture (export them all from the same
                canvas, at the same size). The preview stacks the uploads waiting for Claude, in the
                order of the list.
              </p>
              {files && <LayerStack files={files} />}
            </>
          )}
          <div className={styles.inbox}>
            {states
              .filter(({ r }) => r.group === group)
              .map(({ r, state }) => (
                <InboxItem
                  key={r.id}
                  request={r}
                  state={state}
                  received={files ? fileFor(files, r.id) : undefined}
                  staged={staged[r.id]}
                  onStage={(file) => stage(r.id, file)}
                  onUnstage={() => unstage(r.id)}
                  disabled={saving}
                />
              ))}
          </div>
        </section>
      ))}
      <section className={styles.inboxGroup}>
        <h2>Other</h2>
        <div className={styles.inbox}>
          <OtherItem onStage={stage} disabled={saving} />
        </div>
      </section>
      {others.length > 0 && (
        <section className={styles.extra}>
          <h2>Also in the inbox</h2>
          <ul className={styles.inboxOthers}>
            {others.map((f) => (
              <li key={f.name}>
                <code>{f.name}</code> <small className={styles.muted}>{sizeLabel(f.size)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Checks a picked file against the request; returns why it cannot be used, if it cannot. */
async function problemWith(request: InboxRequest, file: File): Promise<string | null> {
  if (file.size > INBOX_MAX_BYTES)
    return `${sizeLabel(file.size)} is over the ${sizeLabel(INBOX_MAX_BYTES)} limit. A shorter clip or a smaller size will do.`;
  if (request.canvas) {
    const { w, h } = request.canvas;
    if (file.type.startsWith('video/')) {
      // A video layer may be any size of the whole picture's shape: it is scaled to fit.
      const size = await videoSize(file).catch(() => null);
      if (!size) return 'This file does not open as a video here (WebM, MP4 or MOV).';
      if (Math.abs(size.w / size.h / (w / h) - 1) > 0.02)
        return `This video is ${String(size.w)}×${String(size.h)}; a layer must have the shape of the whole picture, ${String(w)}×${String(h)} or the same proportions (1920×1072, 1280×714…).`;
      return null;
    }
    const size = await imageSize(file).catch(() => null);
    if (!size) return 'This file does not open as a picture.';
    // Larger is welcome (sharper on big screens): any size from the whole picture's up, with its
    // proportions. Every layer must still be exported from the same canvas, so they line up.
    if (size.w < w || size.h < h)
      return `This picture is ${String(size.w)}×${String(size.h)}; a layer must be at least ${String(w)}×${String(h)}, the size of the whole picture.`;
    if (Math.abs(size.w / size.h / (w / h) - 1) > 0.02)
      return `This picture is ${String(size.w)}×${String(size.h)}; a layer must have the shape of the whole picture, ${String(w)}×${String(h)} or larger in the same proportions (2752×1536, 2720×1530…).`;
  }
  return null;
}

function InboxItem({
  request,
  state,
  received,
  staged,
  onStage,
  onUnstage,
  disabled,
}: {
  request: InboxRequest;
  state: ItemState;
  received?: InboxFile | undefined;
  staged?: Staged | undefined;
  onStage: (file: File) => void;
  onUnstage: () => void;
  disabled: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const shown = staged
    ? { url: staged.url, video: staged.video }
    : received
      ? { url: rawUrl(received), video: /\.(webm|mp4|mov)$/.test(received.name) }
      : request.current
        ? { url: request.current, video: false, frames: request.currentFrames }
        : null;

  return (
    <section className={styles.inboxItem} data-state={state}>
      <header>
        <h2>{request.title}</h2>
        <span className={styles.inboxKind}>{request.kind}</span>
        <span className={styles.inboxBadge} data-state={state}>
          {STATE_LABEL[state]}
        </span>
      </header>
      <p className={styles.muted}>{request.details}</p>
      {shown && (
        <div className={styles.inboxPreview}>
          {shown.video ? (
            <video src={shown.url} autoPlay loop muted playsInline />
          ) : 'frames' in shown && shown.frames ? (
            <FirstFrame url={shown.url} frames={shown.frames} />
          ) : (
            <img src={shown.url} alt="" />
          )}
        </div>
      )}
      <p className={styles.inboxState}>
        {state === 'staged' ? (
          <>
            New: <code>{staged?.file.name}</code> · {sizeLabel(staged?.file.size ?? 0)} · not saved
            yet
          </>
        ) : state === 'received' ? (
          <>
            Uploaded: <code>{received?.name}</code> · {sizeLabel(received?.size ?? 0)}
          </>
        ) : state === 'inGame' ? (
          request.current ? (
            'What the game shows now'
          ) : (
            'In the game'
          )
        ) : (
          'Not sent yet'
        )}
      </p>
      <div className={styles.inboxActions}>
        <FilePick
          label={state === 'missing' || state === 'optional' ? 'Choose a file…' : 'Replace…'}
          request={request}
          disabled={disabled}
          onPick={(file) => {
            setProblem(null);
            void problemWith(request, file).then((p) => (p ? setProblem(p) : onStage(file)));
          }}
        />
        {staged && (
          <button
            type="button"
            className={styles.inboxPick}
            onClick={onUnstage}
            disabled={disabled}
          >
            Undo
          </button>
        )}
      </div>
      {problem && <p className={styles.error}>{problem}</p>}
    </section>
  );
}

function FilePick({
  label,
  request,
  disabled,
  onPick,
}: {
  label: string;
  request: InboxRequest;
  disabled: boolean;
  onPick: (file: File) => void;
}) {
  return (
    <label className={styles.inboxPick} data-disabled={disabled ? 'yes' : 'no'}>
      {label}
      <input
        type="file"
        accept={ACCEPT[request.kind]}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </label>
  );
}

/** Anything not on the list, under a name of the user's choosing. */
function OtherItem({
  onStage,
  disabled,
}: {
  onStage: (id: string, file: File) => void;
  disabled: boolean;
}) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section className={styles.inboxItem}>
      <header>
        <h2>{OTHER.title}</h2>
        <span className={styles.inboxKind}>{OTHER.kind}</span>
      </header>
      <p className={styles.muted}>{OTHER.details}</p>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Name</span>
        <input
          type="text"
          value={name}
          placeholder="e.g. woman-cough"
          onChange={(e) =>
            setName(
              e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .slice(0, 40),
            )
          }
        />
      </label>
      <div className={styles.inboxActions}>
        <FilePick
          label="Choose a file…"
          request={OTHER}
          disabled={disabled || !name}
          onPick={(file) => {
            setProblem(null);
            void problemWith(OTHER, file).then((p) => {
              if (p) setProblem(p);
              else {
                onStage(name, file);
                setName('');
              }
            });
          }}
        />
      </div>
      {problem && <p className={styles.error}>{problem}</p>}
    </section>
  );
}

/** The first frame of a sprite strip (frames side by side). */
function FirstFrame({ url, frames }: { url: string; frames: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => setSize({ w: img.naturalWidth, h: img.naturalHeight });
    img.src = url;
  }, [url]);
  if (!size) return null;
  return (
    <svg viewBox={`0 0 ${String(size.w / frames)} ${String(size.h)}`} className={styles.inboxFrame}>
      {/* The inner viewport clips to one frame (the outer one letterboxes past its viewBox). */}
      <svg width={size.w / frames} height={size.h}>
        <image href={url} width={size.w} height={size.h} />
      </svg>
    </svg>
  );
}

/** Width and height of a picture file. */
function imageSize(file: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      reject(new Error('Not a picture'));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

/** Width and height of a video file. */
function videoSize(file: Blob): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      resolve({ w: video.videoWidth, h: video.videoHeight });
      URL.revokeObjectURL(url);
    };
    video.onerror = () => {
      reject(new Error('Not a video'));
      URL.revokeObjectURL(url);
    };
    video.src = url;
  });
}

/** The shelter layers that have arrived, stacked in order, each one can be hidden. */
function LayerStack({ files }: { files: InboxFile[] }) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(['shelter-reference']));
  const layers = SHELTER_LAYERS.flatMap((r) => {
    const file = fileFor(files, r.id);
    return file ? [{ request: r, file }] : [];
  });
  if (layers.length === 0) return null;
  const toggle = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <div className={styles.layerStack}>
      <div
        className={styles.layerCanvas}
        style={{ aspectRatio: `${String(SHELTER_CANVAS.w)} / ${String(SHELTER_CANVAS.h)}` }}
      >
        {layers.map(({ request, file }) =>
          hidden.has(request.id) ? null : /\.(webm|mp4|mov)$/.test(file.name) ? (
            <video key={request.id} src={rawUrl(file)} autoPlay loop muted playsInline />
          ) : (
            <img
              key={request.id}
              src={rawUrl(file)}
              alt=""
              data-reference={request.id === 'shelter-reference' ? 'yes' : undefined}
            />
          ),
        )}
      </div>
      <ul className={styles.layerList}>
        {layers.map(({ request }) => (
          <li key={request.id}>
            <label>
              <input
                type="checkbox"
                checked={!hidden.has(request.id)}
                onChange={() => toggle(request.id)}
              />{' '}
              {request.title}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
