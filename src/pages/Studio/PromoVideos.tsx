import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/common/Button';
import { listInbox, saveToInbox, sizeLabel, rawUrl, type InboxFile } from './inbox';
import { LANGS, listPromo, promoName, promoUrl, uploadsOf } from './promo';
import styles from './StudioPage.module.css';
import promo from './PromoVideos.module.css';

const VIDEO = 'video/mp4,video/webm,video/quicktime';
const AUDIO =
  'audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/ogg,.mp3,.wav,.m4a,.ogg';

/**
 * Studio → Marketing → Promo videos: the footage and a voice-over per language go to the inbox;
 * Claude mixes them into the finished videos, listed here to watch and download.
 */
export function PromoVideos() {
  const [inbox, setInbox] = useState<InboxFile[] | null>(null);
  const [done, setDone] = useState<InboxFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [lang, setLang] = useState<string>('es');
  const [video, setVideo] = useState<File | null>(null);
  const [voice, setVoice] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const refresh = useCallback(() => {
    Promise.all([listInbox(), listPromo()])
      .then(([i, p]) => {
        setInbox(i);
        setDone(p);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => refresh(), [refresh]);

  const slug = promoName(name);
  const save = () => {
    if (!slug || (!video && !voice)) return;
    const files = [
      ...(video ? [{ name: `promo-${slug}-video`, file: video }] : []),
      ...(voice ? [{ name: `promo-${slug}-voice-${lang}`, file: voice }] : []),
    ];
    setSaving(true);
    setSaved(null);
    saveToInbox(files)
      .then((text) => {
        setSaved({ kind: 'ok', text: `${text} Tell Claude in the chat to make the video.` });
        setVideo(null);
        setVoice(null);
        refresh();
      })
      .catch((e: unknown) =>
        setSaved({ kind: 'error', text: e instanceof Error ? e.message : String(e) }),
      )
      .finally(() => setSaving(false));
  };

  const waiting = inbox ? uploadsOf(inbox) : [];
  const videos = (done ?? []).filter((f) => !f.name.endsWith('.srt'));
  const subtitles = (done ?? []).filter((f) => f.name.endsWith('.srt'));

  return (
    <>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>Marketing · promo videos</p>
          <h1>Promo videos</h1>
          <p className={styles.help}>
            Upload the footage (without words on it) and the voice-over of each language. Claude
            mixes them into the finished video, with subtitles if you ask for them in the chat, and
            puts it below to download.
          </p>
        </div>
        <div className={styles.actions}>
          <Button variant="ghost" onClick={refresh}>
            Refresh
          </Button>
        </div>
      </header>
      {error && <p className={styles.error}>{error}</p>}

      <section className={promo.panel} aria-label="Upload">
        <h2>Upload</h2>
        <label className={promo.row}>
          <span>Video name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="exploration"
            maxLength={20}
          />
          {name && !slug && <em className={styles.error}>Letters, digits and dashes</em>}
        </label>
        <div className={promo.row}>
          <span>Footage</span>
          <label className={styles.inboxPick}>
            {video ? `${video.name} · ${sizeLabel(video.size)}` : 'Choose a video…'}
            <input
              type="file"
              accept={VIDEO}
              onChange={(e) => setVideo(e.target.files?.[0] ?? null)}
            />
          </label>
          <small className={styles.muted}>Optional when it is already uploaded.</small>
        </div>
        <div className={promo.row}>
          <span>Voice-over</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
            {LANGS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <label className={styles.inboxPick}>
            {voice ? `${voice.name} · ${sizeLabel(voice.size)}` : 'Choose the audio…'}
            <input
              type="file"
              accept={AUDIO}
              onChange={(e) => setVoice(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <div className={promo.row}>
          <span />
          <Button onClick={save} disabled={saving || !slug || (!video && !voice)}>
            {saving ? 'Uploading…' : 'Upload'}
          </Button>
        </div>
        {saved && (
          <p className={styles.status} data-kind={saved.kind}>
            {saved.text}
          </p>
        )}
      </section>

      <section className={promo.panel} aria-label="Waiting for Claude">
        <h2>Waiting for Claude</h2>
        {inbox === null ? (
          <p className={styles.muted}>Loading…</p>
        ) : waiting.length === 0 ? (
          <p className={styles.muted}>Nothing uploaded.</p>
        ) : (
          <ul className={promo.files}>
            {waiting.map((f) => (
              <li key={f.name}>
                <strong>{f.name}</strong>
                <span className={styles.muted}>{sizeLabel(f.size)}</span>
                {/\.(mp4|webm|mov)$/.test(f.name) ? (
                  <video src={rawUrl(f)} controls preload="metadata" className={promo.preview} />
                ) : (
                  <audio src={rawUrl(f)} controls preload="none" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={promo.panel} aria-label="Ready to download">
        <h2>Ready to download</h2>
        {done === null ? (
          <p className={styles.muted}>Loading…</p>
        ) : videos.length === 0 ? (
          <p className={styles.muted}>No finished video yet.</p>
        ) : (
          <ul className={promo.grid}>
            {videos.map((f) => (
              <li key={f.name}>
                <video src={promoUrl(f)} controls preload="metadata" className={promo.preview} />
                <strong>{f.name}</strong>
                <span className={styles.muted}>{sizeLabel(f.size)}</span>
                <a className={styles.inboxPick} href={promoUrl(f, true)} download={f.name}>
                  Download
                </a>
                {subtitles
                  .filter((s) => s.name.startsWith(f.name.slice(0, f.name.lastIndexOf('.'))))
                  .map((s) => (
                    <a key={s.name} href={promoUrl(s, true)} download={s.name}>
                      {s.name}
                    </a>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
