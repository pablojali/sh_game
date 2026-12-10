import { useCallback, useEffect, useState } from 'react';
import { INBOX_MAX_BYTES } from '../../../studio-server/inbox';
import {
  ACCEPT,
  fileFor,
  INBOX_REQUESTS,
  listInbox,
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
  details: 'Anything not on the list: give it a name Claude will recognise.',
};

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
      <div className={styles.inbox}>
        {INBOX_REQUESTS.map((r) => (
          <InboxItem
            key={r.id}
            request={r}
            received={files ? fileFor(files, r.id) : undefined}
            onDone={refresh}
          />
        ))}
        <InboxItem request={OTHER} onDone={refresh} />
      </div>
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

  const send = (file: File) => {
    setMessage(null);
    if (file.size > INBOX_MAX_BYTES) {
      setMessage({
        kind: 'error',
        text: `${sizeLabel(file.size)} is over the ${sizeLabel(INBOX_MAX_BYTES)} limit. A shorter clip or a smaller size will do.`,
      });
      return;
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
        {request.optional && <span className={styles.inboxKind}>optional</span>}
      </header>
      <p className={styles.muted}>{request.details}</p>
      {preview && (
        <div className={styles.inboxPreview}>
          {preview.video ? (
            <video src={preview.url} autoPlay loop muted playsInline />
          ) : (
            <img src={preview.url} alt="" />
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
            if (file) send(file);
          }}
        />
      </label>
      {message && (
        <p className={message.kind === 'error' ? styles.error : styles.muted}>{message.text}</p>
      )}
    </section>
  );
}
