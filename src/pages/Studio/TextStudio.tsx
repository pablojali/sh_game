import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/common/Button';
import { Flag } from '@/components/common/Flag';
import { writeOverride } from '@/data/overrides';
import { fromCsv, placeholders, toCsv } from '@/i18n/csv';
import { getLocale, setLocale } from '@/i18n/i18n';
import { LOCALES, LOCALE_IDS, SOURCE_LOCALE, type Locale, type Messages } from '@/i18n/locales';
import { saveFiles, type SaveTarget } from './save';
import { loadSetShipped, type TextSet } from './textSets';
import styles from './StudioPage.module.css';

const draftsKey = (set: string) =>
  set === 'ui' ? 'shelter.studio.i18n.drafts.v1' : `shelter.studio.i18n.drafts.v1:${set}`;

type Files = Record<Locale, Messages>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function readDrafts(set: string): Partial<Files> {
  try {
    return JSON.parse(localStorage.getItem(draftsKey(set)) ?? '{}') as Partial<Files>;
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
 * Development → Global → Interface & log (the interface) and Translations (a tab's data): one sub-tab per
 * category, the English source beside a language's translation. Edits stay in this browser until
 * applied (shown in the game here) or committed; the whole set goes out to translators as one CSV
 * and comes back the same way.
 */
export function TextStudio({ target, set }: { target: SaveTarget; set: TextSet }) {
  const [shipped, setShipped] = useState<Files | null>(null);
  const [drafts, setDrafts] = useState<Partial<Files>>(() => readDrafts(set.id));
  const [language, setLanguage] = useState<Locale>(() =>
    getLocale() === SOURCE_LOCALE ? 'es' : getLocale(),
  );
  const [category, setCategory] = useState<string>('');
  const [filter, setFilter] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void Promise.all(
      LOCALE_IDS.map(async (l) => [l, await loadSetShipped(set.id, l)] as const),
    ).then((list) => setShipped(Object.fromEntries(list) as Files));
  }, [set.id]);
  useEffect(() => {
    const key = draftsKey(set.id);
    if (Object.keys(drafts).length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(drafts));
  }, [drafts, set.id]);

  const files = useMemo(() => {
    if (!shipped) return null;
    const all = Object.fromEntries(LOCALE_IDS.map((l) => [l, drafts[l] ?? shipped[l]])) as Files;
    // Content: English is the data itself, edited in its own sections.
    if (!set.sourceEditable) all[SOURCE_LOCALE] = set.source;
    return all;
  }, [shipped, drafts, set]);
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
    for (const l of LOCALE_IDS) writeOverride(set.overrideId(l), drafts[l]);
    await setLocale(getLocale());
    setStatus({ kind: 'ok', text: set.applied });
  };

  const commit = async () => {
    setBusy(true);
    try {
      const message = await saveFiles(
        changed.map((l) => ({ path: set.path(l), data: ordered(source, files[l]) })),
      );
      // Shown here until the deploy brings the files (on disk the dev server reloads at once).
      for (const l of changed)
        writeOverride(set.overrideId(l), target.target === 'disk' ? undefined : files[l]);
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
          <p className={styles.kicker}>{set.kicker}</p>
          <h1>{set.title}</h1>
          <p className={styles.help}>{set.help}</p>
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
              title={changed.map((l) => `src/data/${set.path(l)}`).join(', ')}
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
            onClick={() => download(set.csvName, toCsv(source, files), 'text/csv;charset=utf-8')}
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
              for (const l of LOCALE_IDS) writeOverride(set.overrideId(l), undefined);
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
        {LOCALES.filter((l) => set.sourceEditable || l.id !== SOURCE_LOCALE).map((l) => (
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
            {set.categoryName(c)}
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
                  {language === SOURCE_LOCALE && set.sourceEditable ? (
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
