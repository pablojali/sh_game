import { useCallback, useEffect, useState } from 'react';
import { INBOX_MAX_BYTES } from '../../../studio-server/inbox';
import {
  ACCEPT,
  fileFor,
  INBOX_REQUESTS,
  listInbox,
  rawUrl,
  SHELTER_CANVAS,
  SHELTER_LAYERS,
  sizeLabel,
  uploadToInbox,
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

/** Uploads for Claude: what was asked for, what has arrived, and an upload per item. */
export function Inbox({ target, onCount }: { target: SaveTarget; onCount: (n: number) => void }) {
  const [files, setFiles] = useState<InboxFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    if (files) onCount(INBOX_REQUESTS.filter((r) => !r.optional && !fileFor(files, r.id)).length);
  }, [files, onCount]);

  if (target.target === 'none')
    return <p className={styles.muted}>Uploading needs the dev server or the studio site.</p>;

  return (
    <div className={styles.form}>
      {error && <p className={styles.error}>{error}</p>}
      {GROUPS.map((group) => (
        <section key={group} className={styles.inboxGroup}>
          <h2>{group}</h2>
          {group === SHELTER_LAYERS[0]?.group && (
            <>
              <p className={styles.muted}>
                Every layer is a PNG of exactly {SHELTER_CANVAS.w}×{SHELTER_CANVAS.h} pixels,
                transparent except for its own part, drawn exactly where it goes in the whole
                picture (export each one from the same canvas). The preview stacks what has arrived,
                in the order of the list.
              </p>
              {files && <LayerStack files={files} />}
            </>
          )}
          <div className={styles.inbox}>
            {INBOX_REQUESTS.filter((r) => r.group === group).map((r) => (
              <InboxItem
                key={r.id}
                request={r}
                received={files ? fileFor(files, r.id) : undefined}
                onDone={refresh}
              />
            ))}
          </div>
        </section>
      ))}
      <section className={styles.inboxGroup}>
        <h2>Other</h2>
        <div className={styles.inbox}>
          <InboxItem request={OTHER} onDone={refresh} />
        </div>
      </section>
      {files && files.some((f) => !INBOX_REQUESTS.some((r) => fileFor([f], r.id))) && (
        <section className={styles.extra}>
          <h2>Also in the inbox</h2>
          <ul className={styles.inboxOthers}>
            {files
              .filter((f) => !INBOX_REQUESTS.some((r) => fileFor([f], r.id)))
              .map((f) => (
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

function InboxItem({
  request,
  received,
  onDone,
}: {
  request: InboxRequest;
  received?: InboxFile | undefined;
  onDone: () => void;
}) {
  const free = request.id === '';
  const [name, setName] = useState('');
  const [preview, setPreview] = useState<{ url: string; video: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const id = free ? name : request.id;

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  const send = async (file: File) => {
    setMessage(null);
    if (file.size > INBOX_MAX_BYTES) {
      setMessage({
        kind: 'error',
        text: `${sizeLabel(file.size)} is over the ${sizeLabel(INBOX_MAX_BYTES)} limit. A shorter clip or a smaller size will do.`,
      });
      return;
    }
    if (request.canvas) {
      const size = await imageSize(file).catch(() => null);
      const { w, h } = request.canvas;
      if (!size || size.w !== w || size.h !== h) {
        setMessage({
          kind: 'error',
          text: size
            ? `This picture is ${String(size.w)}×${String(size.h)}; a layer must be exactly ${String(w)}×${String(h)}, the size of the whole picture. Nothing was uploaded.`
            : 'This file does not open as a picture. Nothing was uploaded.',
        });
        return;
      }
    }
    setPreview({ url: URL.createObjectURL(file), video: file.type.startsWith('video/') });
    setBusy(true);
    uploadToInbox(id, file)
      .then((text) => {
        setMessage({ kind: 'ok', text });
        onDone();
      })
      .catch((e: unknown) =>
        setMessage({ kind: 'error', text: e instanceof Error ? e.message : String(e) }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <section className={styles.inboxItem} data-received={received ? 'yes' : 'no'}>
      <header>
        <h2>{request.title}</h2>
        <span className={styles.inboxKind}>{request.kind}</span>
        {request.inGame ? (
          <span className={styles.inboxKind}>in the game</span>
        ) : (
          request.optional && <span className={styles.inboxKind}>optional</span>
        )}
      </header>
      <p className={styles.muted}>{request.details}</p>
      {(preview ?? received) && (
        <div className={styles.inboxPreview}>
          {(preview ? preview.video : /\.(webm|mp4|mov)$/.test(received?.name ?? '')) ? (
            <video
              src={preview?.url ?? (received ? rawUrl(received) : undefined)}
              autoPlay
              loop
              muted
              playsInline
            />
          ) : (
            <img src={preview?.url ?? (received ? rawUrl(received) : undefined)} alt="" />
          )}
        </div>
      )}
      <p className={styles.inboxState}>
        {busy ? (
          'Uploading…'
        ) : received ? (
          <>
            Received: <code>{received.name}</code> · {sizeLabel(received.size)}
          </>
        ) : free ? (
          ''
        ) : request.inGame ? (
          'In the game · upload a new one to replace it'
        ) : (
          'Waiting for it'
        )}
      </p>
      {free && (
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
      )}
      <label className={styles.inboxPick} data-disabled={busy || !id ? 'yes' : 'no'}>
        {received ? 'Replace…' : 'Choose a file…'}
        <input
          type="file"
          accept={ACCEPT[request.kind]}
          disabled={busy || !id}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void send(file);
          }}
        />
      </label>
      {message && (
        <p className={message.kind === 'error' ? styles.error : styles.muted}>{message.text}</p>
      )}
    </section>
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
          hidden.has(request.id) ? null : (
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
