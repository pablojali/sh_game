import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { Flag } from '@/components/common/Flag';
import { writeOverride } from '@/data/overrides';
import { fromCsv, placeholders, toCsv } from '@/i18n/csv';
import { getLocale, loadShipped, overrideId, setLocale } from '@/i18n/i18n';
import { LOCALES, LOCALE_IDS, SOURCE_LOCALE, type Locale, type Messages } from '@/i18n/locales';
import { saveFiles, type SaveTarget } from './save';
import styles from './StudioPage.module.css';

/** Names of the categories (the first part of every key); an unknown one shows its id. */
const CATEGORY_NAMES: Record<string, string> = {
  common: 'Common',
  app: 'Title',
  home: 'Home',
  newGame: 'New game',
  prepare: 'Prepare',
  account: 'Account',
  cloud: 'Cloud backup',
  sync: 'Sync status',
  privacy: 'Privacy',
  achievements: 'Achievements',
  notFound: 'Not found',
  game: 'Game screen',
  clock: 'Clock',
  survivor: 'Survivor',
  shelter: 'Shelter',
  resources: 'Resources',
  orders: 'Orders',
  radio: 'Radio',
  trip: 'Trips',
  story: 'Story',
  journal: 'Journal',
  ads: 'Ads',
  view: 'Shelter view',
};

const DRAFTS_KEY = 'shelter.studio.i18n.drafts.v1';

type Files = Record<Locale, Messages>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function readDrafts(): Partial<Files> {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}') as Partial<Files>;
  } catch {
    return {};
  }
}

function setText(files: Messages, category: string, key: string, text: string): Messages {
  return { ...files, [category]: { ...files[category], [key]: text } };
}

/** Keeps a translation file in the source's order, without keys the source no longer has. */
function ordered(source: Messages, table: Messages): Messages {
  return Object.fromEntries(
    Object.entries(source).map(([category, keys]) => [
      category,
      Object.fromEntries(Object.keys(keys).map((k) => [k, table[category]?.[k] ?? ''])),
    ]),
  );
}

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Studio → Text: every text of the game, one sub-tab per category, the English source beside a
 * language's translation. Edits stay in this browser until applied (shown in the game here) or
 * committed; the whole set goes out to translators as one CSV and comes back the same way.
 */
export function TextStudio({ target }: { target: SaveTarget }) {
  const [shipped, setShipped] = useState<Files | null>(null);
  const [drafts, setDrafts] = useState<Partial<Files>>(readDrafts);
  const [language, setLanguage] = useState<Locale>(() =>
    getLocale() === SOURCE_LOCALE ? 'es' : getLocale(),
  );
  const [category, setCategory] = useState<string>('common');
  const [filter, setFilter] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void Promise.all(LOCALE_IDS.map(async (l) => [l, await loadShipped(l)] as const)).then((list) =>
      setShipped(Object.fromEntries(list) as Files),
    );
  }, []);
  useEffect(() => {
    if (Object.keys(drafts).length === 0) localStorage.removeItem(DRAFTS_KEY);
    else localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  }, [drafts]);

  const files = useMemo(
    () =>
      shipped && (Object.fromEntries(LOCALE_IDS.map((l) => [l, drafts[l] ?? shipped[l]])) as Files),
    [shipped, drafts],
  );
  if (!shipped || !files) return <p className={styles.help}>Loading the texts…</p>;

  const source = files[SOURCE_LOCALE];
  const categories = Object.keys(source);
  const current = categories.includes(category) ? category : (categories[0] ?? '');
  const table = files[language];
  const changed = LOCALE_IDS.filter((l) => drafts[l] && !same(drafts[l], shipped[l]));
  const missing = (cat: string) =>
    language === SOURCE_LOCALE
      ? 0
      : Object.keys(source[cat] ?? {}).filter((k) => !table[cat]?.[k]?.trim()).length;
  const totalMissing = categories.reduce((n, c) => n + missing(c), 0);

  const edit = (l: Locale, key: string, text: string) =>
    setDrafts((d) => ({ ...d, [l]: setText(d[l] ?? shipped[l], current, key, text) }));

  const q = filter.trim().toLowerCase();
  const rows = Object.entries(source[current] ?? {}).filter(([key, en]) => {
    const text = table[current]?.[key] ?? '';
    if (missingOnly && text.trim()) return false;
    return !q || [key, en, text].some((x) => x.toLowerCase().includes(q));
  });

  const apply = async () => {
    for (const l of LOCALE_IDS) writeOverride(overrideId(l), drafts[l]);
    await setLocale(getLocale());
    setStatus({ kind: 'ok', text: 'Applied in this browser: the game shows these texts now.' });
  };

  const commit = async () => {
    setBusy(true);
    try {
      const message = await saveFiles(
        changed.map((l) => ({ path: `i18n/${l}.json`, data: ordered(source, files[l]) })),
      );
      // Shown here until the deploy brings the files (on disk the dev server reloads at once).
      for (const l of changed)
        writeOverride(overrideId(l), target.target === 'disk' ? undefined : files[l]);
      setShipped((s) => s && { ...s, ...Object.fromEntries(changed.map((l) => [l, files[l]])) });
      setDrafts({});
      setStatus({ kind: 'ok', text: message });
    } catch (e) {
      setStatus({
        kind: 'error',
        text: `Could not save (nothing was saved): ${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const importCsv = async (file: File) => {
    try {
      const result = fromCsv(await file.text(), source);
      setDrafts((d) => {
        const next = { ...d };
        for (const [l, imported] of Object.entries(result.messages) as [Locale, Messages][]) {
          let table = next[l] ?? shipped[l];
          for (const [cat, keys] of Object.entries(imported))
            for (const [key, text] of Object.entries(keys)) table = setText(table, cat, key, text);
          next[l] = table;
        }
        return next;
      });
      const counts = Object.entries(result.counts)
        .map(([l, n]) => `${l}: ${String(n)}`)
        .join(', ');
      setStatus({
        kind: 'ok',
        text: `Imported ${counts || 'nothing'}.${result.unknown.length ? ` Skipped ${String(result.unknown.length)} unknown keys (${result.unknown.slice(0, 5).join(', ')}${result.unknown.length > 5 ? '…' : ''}).` : ''} Review, then apply or commit.`,
      });
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>Text · src/data/i18n/&lt;language&gt;.json</p>
          <h1>Texts &amp; translations</h1>
          <p className={styles.help}>
            Every text of the game has a key; English is the source and each language translates it.
            An empty translation shows the English text. Keep the {'{placeholders}'} as they are.
            Export the CSV for translators (one column per language) and import it back.
          </p>
        </div>
        <div className={styles.actions}>
          <Button
            onClick={() => void apply()}
            disabled={changed.length === 0}
            title="Show these texts in the game in this browser"
          >
            Apply to game
          </Button>
          {target.target !== 'none' && (
            <Button
              variant="ghost"
              onClick={() => void commit()}
              disabled={busy || changed.length === 0}
              title={changed.map((l) => `src/data/i18n/${l}.json`).join(', ')}
            >
              {busy
                ? 'Saving…'
                : target.target === 'github'
                  ? `Commit to ${target.branch}${changed.length ? ` (${String(changed.length)})` : ''}`
                  : `Save to project${changed.length ? ` (${String(changed.length)})` : ''}`}
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() =>
              download('shelter-texts.csv', toCsv(source, files), 'text/csv;charset=utf-8')
            }
          >
            Export CSV
          </Button>
          <Button variant="ghost" onClick={() => fileInput.current?.click()}>
            Import CSV
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importCsv(f);
              e.target.value = '';
            }}
          />
          <Button
            variant="ghost"
            disabled={changed.length === 0}
            onClick={() => {
              if (!window.confirm('Drop every text edit not yet committed?')) return;
              for (const l of LOCALE_IDS) writeOverride(overrideId(l), undefined);
              setDrafts({});
              void setLocale(getLocale());
            }}
          >
            Revert
          </Button>
        </div>
      </header>
      {status && (
        <pre className={styles.status} data-kind={status.kind}>
          {status.text}
        </pre>
      )}

      <div className={styles.langBar} role="tablist" aria-label="Language">
        {LOCALES.map((l) => (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={language === l.id}
            onClick={() => setLanguage(l.id)}
          >
            <Flag locale={l.id} size={18} />
            {l.name}
            {changed.includes(l.id) && <span className={styles.dot} data-state="edited" />}
          </button>
        ))}
      </div>

      <div className={styles.subtabs} role="tablist" aria-label="Category">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={current === c}
            onClick={() => setCategory(c)}
          >
            {CATEGORY_NAMES[c] ?? c}
            <span className={styles.subCount}>{Object.keys(source[c] ?? {}).length}</span>
            {missing(c) > 0 && <span className={styles.count}>{missing(c)}</span>}
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        <input
          type="search"
          placeholder="Filter by key or text…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {language !== SOURCE_LOCALE && (
          <label className={styles.inline}>
            <input
              type="checkbox"
              checked={missingOnly}
              onChange={(e) => setMissingOnly(e.target.checked)}
            />
            Missing only ({totalMissing} in all categories)
          </label>
        )}
      </div>

      <table className={styles.textTable}>
        <thead>
          <tr>
            <th>Key</th>
            <th>English</th>
            {language !== SOURCE_LOCALE && <th>{LOCALES.find((l) => l.id === language)?.name}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, en]) => {
            const text = table[current]?.[key] ?? '';
            const bad =
              language !== SOURCE_LOCALE &&
              text.trim() !== '' &&
              !same(placeholders(text), placeholders(en));
            return (
              <tr key={key}>
                <td className={styles.textKey}>{key}</td>
                <td>
                  {language === SOURCE_LOCALE ? (
                    <textarea
                      value={en}
                      rows={Math.max(1, Math.ceil(en.length / 60))}
                      onChange={(e) => edit(SOURCE_LOCALE, key, e.target.value)}
                    />
                  ) : (
                    <span className={styles.textSource}>{en}</span>
                  )}
                </td>
                {language !== SOURCE_LOCALE && (
                  <td>
                    <textarea
                      value={text}
                      lang={language}
                      placeholder="(missing: English is shown)"
                      rows={Math.max(1, Math.ceil(Math.max(en.length, text.length) / 60))}
                      aria-invalid={bad}
                      title={
                        bad ? `Placeholders must be: ${placeholders(en).join(', ') || 'none'}` : ''
                      }
                      onChange={(e) => edit(language, key, e.target.value)}
                    />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className={styles.help}>Nothing matches.</p>}
    </>
  );
}
