import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ROUTES } from '@/app/routes/paths';
import { WEB_GAME_URL } from '@/app/player/services';
import { AdBanner } from '@/components/ads/AdBanner';
import type { AdsConfig } from '@/components/ads/ads';
import { RewardedVideo } from '@/components/ads/RewardedVideo';
import { Button } from '@/components/common/Button';
import { mediaIn, type MediaFolder } from '@/components/illustrations/media';
import { charactersById, type CharacterData } from '@/components/story/characters';
import type { RadioScript } from '@/types/simulation.types';
import { assembleContent } from '@/data/content';
import {
  DATA_FILE_IDS,
  DATA_FILES,
  dataValues,
  shippedValues,
  type DataFileId,
  type DataValues,
} from '@/data/files';
import { writeOverride } from '@/data/overrides';
import { advance, createGame } from '@/engine';
import { Inbox } from './Inbox';
import { fileFor, INBOX_REQUESTS, listInbox } from './inbox';
import { Field } from './JsonForm';
import { getIn, humanize, same, setIn, stringLeaves, type Json, type JsonPath } from './json';
import { MediaLibrary } from './media';
import { MediaContext } from './mediaContext';
import { saveFiles, saveTarget, type SaveTarget } from './save';
import { firstSection, SECTIONS, type Scope, type Section } from './sections';
import { Analysis } from './Analysis';
import { underBase } from './api';
import { Marketing } from './Marketing';
import { TextStudio } from './TextStudio';
import { contentTexts, UI_TEXTS } from './textSets';
import styles from './StudioPage.module.css';

type Values = Record<DataFileId, Json>;

const DRAFTS_KEY = 'shelter.studio.drafts.v1';

// A committed edit stays applied here until a deploy ships it; once it has, drop the override.
const shippedNow = shippedValues() as unknown as Values;
const current = toValuesRaw(dataValues());
for (const id of DATA_FILE_IDS) {
  if (same(current[id], shippedNow[id])) writeOverride(id, undefined);
}

function toValuesRaw(v: DataValues): Values {
  return v as unknown as Values;
}
const toValues = (v: DataValues) => v as unknown as Values;

function loadDrafts(applied: Values): Values {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}') as Partial<Values>;
    return Object.fromEntries(
      DATA_FILE_IDS.map((id) => [id, saved[id] !== undefined ? saved[id] : applied[id]]),
    ) as Values;
  } catch {
    return applied;
  }
}

/**
 * Checks a set of files the way the game would use them: the engine's content checks, then a
 * two-week run with a fully equipped shelter, so a broken edit shows up here and not mid-game.
 */
function check(values: Values): string[] {
  const errors: string[] = [];
  try {
    const { byScenario } = assembleContent(values as unknown as DataValues);
    for (const content of Object.values(byScenario)) {
      // Everything on sale, with the biggest of each exclusive supply tier.
      const purchased = content.catalog
        .map((d) => d.id)
        .filter((id) => !/^(food|water)(Little|Medium)$/.test(id));
      const game = createGame({ seed: 7, purchased, budget: 1e9 }, content);
      advance(game, 14 * 24, content);
    }
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  const ads = values.ads as unknown as AdsConfig;
  if (!(ads.waitMs >= 0)) errors.push('ads: wait ms must be 0 or more');
  if (ads.tripScreen.lines.length === 0) errors.push('trip screen: needs at least one line');
  const list = values.characters as unknown as CharacterData[];
  const characters = charactersById(list);
  const avatars = mediaIn('avatars');
  const seen = new Set<string>();
  list.forEach((c, i) => {
    const who = `characters: ${c.name || `#${String(i + 1)}`}`;
    if (!/^[a-z0-9-]+$/.test(c.id))
      errors.push(`${who} needs an id of lowercase letters, digits and dashes`);
    else if (seen.has(c.id)) errors.push(`${who}: id "${c.id}" is used twice`);
    seen.add(c.id);
    if (!c.name.trim()) errors.push(`${who} needs a name`);
    if (!avatars[c.avatar]) errors.push(`${who} has no avatar called "${c.avatar}"`);
  });
  const speaks = (where: string, id: string | undefined) => {
    if (id && !characters[id]) errors.push(`${where}: unknown speaker "${id}"`);
  };
  const pictures = mediaIn('pictures');
  for (const [i, slide] of (
    values.earthquakeIntro as { image?: string; speaker?: string }[]
  ).entries()) {
    if (slide.image && !pictures[slide.image])
      errors.push(`intro slide ${String(i + 1)}: no picture called "${slide.image}"`);
    speaks(`intro slide ${String(i + 1)}`, slide.speaker);
  }
  const visuals = { ...mediaIn('photos'), ...mediaIn('videos') };
  const videos = mediaIn('videos');
  for (const row of values.earthquakeScenery as { scene: string; media?: string }[]) {
    if (row.media && !visuals[row.media])
      errors.push(`visuals ${row.scene}: no photo or video called "${row.media}"`);
    else if (row.scene === 'opening' && row.media && !videos[row.media])
      errors.push('visuals opening: pick a video (a photo cannot play before the intro)');
  }
  const radio = values.earthquakeRadio as unknown as RadioScript;
  for (const [phase, reports] of Object.entries(radio.situation))
    reports.forEach((r, i) => speaks(`radio ${phase} ${String(i + 1)}`, r.speaker));
  for (const [kind, id] of Object.entries(radio.voices)) speaks(`radio voices ${kind}`, id);
  return errors;
}

type Status = { kind: 'ok' | 'error'; text: string } | null;

export function StudioPage() {
  const shipped = useMemo(
    () =>
      Object.fromEntries(
        DATA_FILE_IDS.map((id) => [id, DATA_FILES[id].value]),
      ) as unknown as Values,
    [],
  );
  const [applied, setApplied] = useState<Values>(() => toValues(dataValues()));
  const [drafts, setDrafts] = useState<Values>(() => loadDrafts(toValues(dataValues())));
  const [sectionId, setSectionId] = useState(() => location.hash.slice(1) || 'analysis');
  /** Development's tab: global, or a scenario (follows the section shown). */
  const [pickedScope, setScope] = useState<Scope>('global');
  // A section belongs to one tab; the tools (search, changes…) stay on the tab picked last.
  // (The interface texts and the media library are shared by every scenario: Global.)
  const shared = (id: string) => id === 'text' || id === 'pictures';
  const scope = shared(sectionId)
    ? 'global'
    : (SECTIONS.find((s) => s.id === sectionId)?.scope ?? pickedScope);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'form' | 'json'>('form');
  const [status, setStatus] = useState<Status>(null);
  const [preview, setPreview] = useState(false);
  /** Bumped when a file is reset, so the JSON view reloads its text. */
  const [rev, setRev] = useState(0);
  const [target, setTarget] = useState<SaveTarget>({ target: 'none' });
  const [mediaVersion, setMediaVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  /** Uploads asked for that have not arrived (null until known). */
  const [inboxMissing, setInboxMissing] = useState<number | null>(null);
  /** Files committed this session (still waiting for the deploy that ships them). */
  const [saved, setSaved] = useState<Partial<Values>>({});
  useEffect(() => {
    if (target.target === 'none') return;
    listInbox()
      .then((files) =>
        setInboxMissing(INBOX_REQUESTS.filter((r) => !r.optional && !fileFor(files, r.id)).length),
      )
      .catch(() => setInboxMissing(null));
  }, [target.target]);
  useEffect(() => {
    void saveTarget().then((t) => {
      setTarget(t);
      if (t.target === 'github' && t.problem)
        setStatus({ kind: 'error', text: `Saving to GitHub will fail: ${t.problem}` });
    });
  }, []);

  // Follow the address bar (back/forward, pasted links to a section).
  useEffect(() => {
    const onHash = () => {
      setSectionId(location.hash.slice(1) || 'analysis');
      setFilter('');
      setStatus(null);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const section = SECTIONS.find((s) => s.id === sectionId);
  const file = section?.file;

  // Keep unapplied edits across reloads (the dev server reloads the page when a file is saved).
  useEffect(() => {
    const pending = Object.fromEntries(
      DATA_FILE_IDS.filter((id) => !same(drafts[id], applied[id])).map((id) => [id, drafts[id]]),
    );
    if (Object.keys(pending).length === 0) localStorage.removeItem(DRAFTS_KEY);
    else localStorage.setItem(DRAFTS_KEY, JSON.stringify(pending));
  }, [drafts, applied]);

  const edit = useCallback(
    (id: DataFileId, path: JsonPath, value: Json) =>
      setDrafts((d) => ({ ...d, [id]: setIn(d[id], path, value) })),
    [],
  );
  const go = (id: string) => {
    setScope(shared(id) ? 'global' : (SECTIONS.find((s) => s.id === id)?.scope ?? scope));
    setSectionId(id);
    setFilter('');
    setStatus(null);
    history.pushState(null, '', `#${id}`);
  };

  const fileState = (id: DataFileId) =>
    !same(drafts[id], applied[id])
      ? 'edited'
      : saved[id] !== undefined && same(applied[id], saved[id])
        ? 'saved'
        : !same(applied[id], shipped[id])
          ? 'applied'
          : 'clean';

  const apply = (id: DataFileId) => {
    const errors = check(drafts);
    if (errors.length > 0) {
      setStatus({ kind: 'error', text: errors.join('\n') });
      return;
    }
    writeOverride(id, same(drafts[id], shipped[id]) ? undefined : drafts[id]);
    setApplied((a) => ({ ...a, [id]: drafts[id] }));
    setStatus({
      kind: 'ok',
      text: 'Applied in this browser. Start a new game (or reload) to play with it.',
    });
  };

  /** Files whose edits the project does not have yet (in this browser, applied or not). */
  const unsaved = DATA_FILE_IDS.filter((id) => !same(drafts[id], saved[id] ?? shipped[id]));

  /** Saves every edited file together (one commit on GitHub), so nothing is left behind. */
  const saveAll = async () => {
    const errors = check(drafts);
    if (errors.length > 0) {
      setStatus({ kind: 'error', text: errors.join('\n') });
      return;
    }
    const ids = unsaved;
    if (ids.length === 0) return;
    setSaving(true);
    try {
      const message = await saveFiles(
        ids.map((id) => ({ path: DATA_FILES[id].path, data: drafts[id] })),
      );
      // On disk the dev server reloads with the new files. A commit takes a deploy to come
      // back, so keep the edits applied here meanwhile (dropped on load once the deploy has them).
      for (const id of ids) writeOverride(id, target.target === 'disk' ? undefined : drafts[id]);
      setApplied((a) => ({ ...a, ...Object.fromEntries(ids.map((id) => [id, drafts[id]])) }));
      setSaved((s) => ({ ...s, ...Object.fromEntries(ids.map((id) => [id, drafts[id]])) }));
      setStatus({ kind: 'ok', text: message });
    } catch (e) {
      setStatus({
        kind: 'error',
        text: `Could not save (nothing was saved): ${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const download = (id: DataFileId) => {
    const blob = new Blob([`${JSON.stringify(drafts[id], null, 2)}\n`], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = DATA_FILES[id].path.split('/').at(-1) ?? 'data.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const revert = (id: DataFileId) => {
    if (!window.confirm('Drop every change to this file and go back to the project version?'))
      return;
    writeOverride(id, undefined);
    setDrafts((d) => ({ ...d, [id]: shipped[id] }));
    setApplied((a) => ({ ...a, [id]: shipped[id] }));
    setRev((r) => r + 1);
    setStatus({ kind: 'ok', text: 'Back to the project version.' });
  };

  const inScope = SECTIONS.filter((s) => s.scope === scope);
  const groups = [...new Set(inScope.map((s) => s.group))];
  const scenarioList = drafts.scenarioIndex as unknown as { id: string; name: string }[];
  const scenarioName = (id: string) => scenarioList.find((x) => x.id === id)?.name ?? id;
  const itemList = drafts.catalog as unknown as { id: string; name: string }[];
  const itemName = (id: string) => itemList.find((x) => x.id === id)?.name ?? id;
  const analysis = sectionId === 'analysis';
  const marketing = sectionId === 'marketing';
  /** Analysis and Marketing: read-only reports, no Development tools. */
  const report = analysis || marketing;
  const text = sectionId === 'text';
  const media = useMemo(
    () => ({
      characters: charactersById(drafts.characters as unknown as CharacterData[]),
      version: mediaVersion,
    }),
    [drafts.characters, mediaVersion],
  );
  /** Where a picture is used, for the library. */
  const usage = (folder: MediaFolder, name: string): string[] => {
    if (folder === 'avatars')
      return Object.values(media.characters)
        .filter((c) => c.avatar === name)
        .map((c) => c.name);
    if (folder === 'photos' || folder === 'videos')
      return (drafts.earthquakeScenery as { scene: string; media?: string }[])
        .filter((row) => row.media === name)
        .map((row) => `visuals ${row.scene}`);
    return (drafts.earthquakeIntro as { image?: string }[])
      .map((slide, i) => (slide.image === name ? `intro slide ${String(i + 1)}` : null))
      .filter((x): x is string => x !== null);
  };
  const changed = DATA_FILE_IDS.filter((id) => fileState(id) !== 'clean');
  const bundle = section?.translations;
  const tabName = section?.scope === 'global' ? 'Global' : scenarioName(section?.scope ?? '');
  const translationSet = bundle
    ? contentTexts(bundle, drafts as unknown as DataValues, tabName)
    : null;

  return (
    <MediaContext.Provider value={media}>
      <div className={styles.page}>
        <aside className={styles.side}>
          <div className={styles.brand}>
            <strong>Studio</strong>
            <span>
              {analysis
                ? 'How the game is played'
                : marketing
                  ? 'Website & wishlist'
                  : 'Content & ads'}
            </span>
          </div>
          <div className={styles.modes} role="group" aria-label="Studio">
            <button
              type="button"
              aria-pressed={report}
              onClick={() => {
                if (!report) go('analysis');
              }}
            >
              Analysis
            </button>
            <button
              type="button"
              aria-pressed={!report}
              onClick={() => {
                if (report) go(firstSection(scope));
              }}
            >
              Development
            </button>
          </div>
          {report && (
            <div className={styles.scopes} role="tablist" aria-label="Analysis">
              {(
                [
                  ['analysis', 'Game'],
                  ['marketing', 'Marketing'],
                ] as const
              ).map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sectionId === id}
                  onClick={() => {
                    if (sectionId !== id) go(id);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {!report && (
            <>
              <div className={styles.scopes} role="tablist" aria-label="Development">
                {[{ id: 'global', name: 'Global' }, ...scenarioList].map((x) => {
                  const has = SECTIONS.some((s) => s.scope === x.id);
                  return (
                    <button
                      key={x.id}
                      type="button"
                      role="tab"
                      aria-selected={scope === x.id}
                      disabled={!has}
                      title={has ? undefined : 'Nothing to edit for this scenario yet'}
                      onClick={() => {
                        setScope(x.id);
                        if (SECTIONS.find((s) => s.id === sectionId)?.scope !== x.id)
                          go(firstSection(x.id));
                      }}
                    >
                      {x.name}
                    </button>
                  );
                })}
              </div>
              <nav>
                {groups.map((g) => (
                  <div key={g} className={styles.navGroup}>
                    <span className={styles.navTitle}>{g}</span>
                    {g === 'Media' && scope === 'global' && (
                      <button
                        type="button"
                        className={sectionId === 'pictures' ? styles.navActive : undefined}
                        onClick={() => go('pictures')}
                      >
                        Library
                      </button>
                    )}
                    {inScope
                      .filter((s) => s.group === g)
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={s.id === sectionId ? styles.navActive : undefined}
                          onClick={() => go(s.id)}
                        >
                          {s.label}
                          {!s.translations && fileState(s.file) !== 'clean' && (
                            <span className={styles.dot} data-state={fileState(s.file)} />
                          )}
                        </button>
                      ))}
                    {g === 'Texts' && scope === 'global' && (
                      <button
                        type="button"
                        className={text ? styles.navActive : undefined}
                        onClick={() => go('text')}
                      >
                        Interface & log
                      </button>
                    )}
                  </div>
                ))}
                <div className={styles.navGroup}>
                  <span className={styles.navTitle}>Tools</span>
                  <button
                    type="button"
                    className={sectionId === 'inbox' ? styles.navActive : undefined}
                    onClick={() => go('inbox')}
                  >
                    Uploads for Claude
                    {inboxMissing !== null && inboxMissing > 0 && (
                      <span className={styles.count}>{inboxMissing}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    className={sectionId === 'search' ? styles.navActive : undefined}
                    onClick={() => go('search')}
                  >
                    Search all texts
                  </button>
                  <button
                    type="button"
                    className={sectionId === 'changes' ? styles.navActive : undefined}
                    onClick={() => go('changes')}
                  >
                    Changes
                    {changed.length > 0 && <span className={styles.count}>{changed.length}</span>}
                  </button>
                </div>
              </nav>
            </>
          )}
          <div className={styles.sideFoot}>
            <a href={underBase(ROUTES.newGame.slice(1))} target="_blank" rel="noreferrer">
              Play-test ↗
            </a>
            {import.meta.env.MODE === 'studio' ? (
              <a href={WEB_GAME_URL} target="_blank" rel="noreferrer">
                Public game ↗
              </a>
            ) : (
              <Link to={ROUTES.home}>← Back to the game</Link>
            )}
            {target.target === 'github' && <a href={underBase('studio-logout')}>Sign out</a>}
          </div>
        </aside>

        <main className={styles.main}>
          {analysis ? (
            <Analysis scenarioName={scenarioName} itemName={itemName} />
          ) : marketing ? (
            <Marketing />
          ) : text ? (
            <TextStudio key="ui" target={target} set={UI_TEXTS} />
          ) : translationSet ? (
            <TextStudio key={translationSet.id} target={target} set={translationSet} />
          ) : section && file ? (
            <>
              <header className={styles.head}>
                <div>
                  <p className={styles.kicker}>
                    {section.scope === 'global' ? 'Global' : scenarioName(section.scope)} ·{' '}
                    {section.group} · src/data/{DATA_FILES[file].path}
                  </p>
                  <h1>{section.label}</h1>
                  <p className={styles.help}>{section.help}</p>
                </div>
                <div className={styles.actions}>
                  <span className={styles.badge} data-state={fileState(file)}>
                    {
                      {
                        edited: 'Unapplied edits',
                        applied: 'Applied in this browser',
                        saved: target.target === 'github' ? 'Committed · deploying' : 'Saved',
                        clean: 'Same as project',
                      }[fileState(file)]
                    }
                  </span>
                  <Button onClick={() => apply(file)} disabled={fileState(file) !== 'edited'}>
                    Apply to game
                  </Button>
                  {target.target !== 'none' && (
                    <SaveAllButton
                      target={target}
                      files={unsaved}
                      saving={saving}
                      onSave={() => void saveAll()}
                    />
                  )}
                  <Button variant="ghost" onClick={() => download(file)}>
                    Download JSON
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => revert(file)}
                    disabled={fileState(file) === 'clean'}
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
              <div className={styles.toolbar}>
                <input
                  type="search"
                  placeholder="Filter items…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <div className={styles.tabs}>
                  <button
                    type="button"
                    aria-pressed={view === 'form'}
                    onClick={() => setView('form')}
                  >
                    Form
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === 'json'}
                    onClick={() => setView('json')}
                  >
                    JSON
                  </button>
                </div>
              </div>

              {section.extra === 'crateOdds' && <CrateOdds config={drafts.simulationConfig} />}
              {section.extra === 'adsPreview' && (
                <AdsPreview
                  ads={drafts.ads as unknown as AdsConfig}
                  onVideo={() => setPreview(true)}
                />
              )}

              {view === 'form' ? (
                <SectionForm
                  section={section}
                  value={drafts[file]}
                  filter={filter}
                  onChange={(path, v) => edit(file, path, v)}
                />
              ) : (
                <JsonEditor
                  key={`${section.id}-${String(rev)}`}
                  section={section}
                  value={drafts[file]}
                  onChange={(path, v) => edit(file, path, v)}
                />
              )}
            </>
          ) : sectionId === 'pictures' ? (
            <>
              <header className={styles.head}>
                <div>
                  <p className={styles.kicker}>Global · Media · src/assets</p>
                  <h1>Library</h1>
                  <p className={styles.help}>
                    Every picture and video of the game. Story pictures go beside a text in popups
                    (pick them in Intro); scene photos and videos are what shows at each moment
                    (pick them in the scenario&apos;s Visuals: a video as its opening plays before
                    the intro); avatars are the faces of the characters (pick them in Characters).
                  </p>
                </div>
              </header>
              {status && (
                <pre className={styles.status} data-kind={status.kind}>
                  {status.text}
                </pre>
              )}
              <MediaLibrary
                target={target}
                usage={usage}
                onUploaded={(text) => {
                  setMediaVersion((v) => v + 1);
                  setStatus({ kind: 'ok', text });
                }}
              />
            </>
          ) : sectionId === 'inbox' ? (
            <>
              <header className={styles.head}>
                <div>
                  <p className={styles.kicker}>Tools · inbox/</p>
                  <h1>Uploads for Claude</h1>
                  <p className={styles.help}>
                    Pictures and videos for the game. Each card shows what the game uses now, an
                    upload waiting for Claude, or that it is missing. Pick files, then Save: they go
                    together to the inbox folder of the repository
                    {target.target === 'github' ? ` (one commit on ${target.branch})` : ''}, which
                    never ships with the game. Tell Claude when they are in.
                  </p>
                </div>
              </header>
              <Inbox target={target} onCount={setInboxMissing} />
            </>
          ) : sectionId === 'search' ? (
            <SearchAll drafts={drafts} onChange={edit} onOpen={go} />
          ) : (
            <Changes
              changed={changed}
              state={fileState}
              onApplyAll={() => changed.forEach((id) => fileState(id) === 'edited' && apply(id))}
              save={
                target.target !== 'none' && (
                  <SaveAllButton
                    target={target}
                    files={unsaved}
                    saving={saving}
                    onSave={() => void saveAll()}
                  />
                )
              }
            />
          )}
        </main>

        {preview && (
          <RewardedVideo
            config={drafts.ads as unknown as AdsConfig}
            onReward={() => {
              setPreview(false);
              setStatus({ kind: 'ok', text: 'Video test: the reward was granted.' });
            }}
            onClose={() => {
              setPreview(false);
              setStatus({ kind: 'ok', text: 'Video test: closed early, no reward.' });
            }}
          />
        )}
      </div>
    </MediaContext.Provider>
  );
}

function SectionForm({
  section,
  value,
  filter,
  onChange,
}: {
  section: Section;
  value: Json;
  filter: string;
  onChange: (path: JsonPath, value: Json) => void;
}) {
  const parts = section.focus ?? [[]];
  return (
    <div className={styles.form}>
      {parts.map((path) => {
        const v = getIn(value, path);
        if (v === undefined) return null;
        const leaf = v === null || typeof v !== 'object';
        return (
          <section key={path.join('.')} className={styles.part}>
            {path.length > 0 && !leaf && <h2>{humanize(path.at(-1) ?? '')}</h2>}
            <Field value={v} path={path} onChange={onChange} filter={filter} depth={leaf ? 1 : 0} />
          </section>
        );
      })}
    </div>
  );
}

/** Raw JSON of the section, for pasting or bulk edits. Applied to the draft when it parses. */
function JsonEditor({
  section,
  value,
  onChange,
}: {
  section: Section;
  value: Json;
  onChange: (path: JsonPath, value: Json) => void;
}) {
  const path = section.focus?.length === 1 ? (section.focus[0] ?? []) : [];
  const [text, setText] = useState(() => JSON.stringify(getIn(value, path), null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={styles.jsonView}>
      {section.focus && section.focus.length > 1 && (
        <p className={styles.muted}>Showing the whole file.</p>
      )}
      <textarea
        className={styles.code}
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(path, JSON.parse(e.target.value) as Json);
            setError(null);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
      />
      {error && <p className={styles.error}>Not valid JSON yet: {error}</p>}
    </div>
  );
}

function CrateOdds({ config }: { config: Json }) {
  const exp = getIn(config, ['expedition']) as unknown as {
    salvage: {
      chance: Record<string, number>;
      items: { name: string; weight: number; kg: number }[];
    };
    reliefCrate: { rations: { name: string; weight: number } };
  };
  const pool = [
    ...exp.salvage.items.map((i) => ({ name: i.name, weight: i.weight, kg: i.kg })),
    { name: exp.reliefCrate.rations.name, weight: exp.reliefCrate.rations.weight, kg: null },
  ];
  const total = pool.reduce((s, p) => s + p.weight, 0) || 1;
  return (
    <div className={styles.extra}>
      <h2>Relief crate odds</h2>
      <p className={styles.muted}>
        When every find would help. Finds that would not help right now (a second lantern, a full
        medkit) drop out and the rest share their chance.
      </p>
      <table className={styles.table}>
        <tbody>
          {pool.map((p) => (
            <tr key={p.name}>
              <td>{p.name}</td>
              <td>{p.kg === null ? 'crate' : `${String(p.kg)} kg`}</td>
              <td>
                <span
                  className={styles.bar}
                  style={{ width: `${String((p.weight / total) * 100)}%` }}
                />
              </td>
              <td>{((p.weight / total) * 100).toFixed(0)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.muted}>
        Chance of an extra find in the pack:{' '}
        {Object.entries(exp.salvage.chance)
          .map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`)
          .join(' · ')}
      </p>
    </div>
  );
}

function AdsPreview({ ads, onVideo }: { ads: AdsConfig; onVideo: () => void }) {
  return (
    <div className={styles.extra}>
      <h2>Preview</h2>
      <div className={styles.preview}>
        <AdBanner seed={0} config={ads} />
      </div>
      <Button variant="ghost" onClick={onVideo}>
        ▶ Test the rewarded video
      </Button>
      <p className={styles.muted}>
        HTML code runs in a sandboxed frame (scripts and pop-ups allowed, no access to the game). A
        video snippet grants the reward with{' '}
        <code>parent.postMessage({`{ type: 'shelter:reward' }`}, '*')</code>. Ad networks that need
        their own SDK (AdMob, Google H5 games ads) are wired in code; their ids live here.
      </p>
    </div>
  );
}

function SearchAll({
  drafts,
  onChange,
  onOpen,
}: {
  drafts: Values;
  onChange: (id: DataFileId, path: JsonPath, value: Json) => void;
  onOpen: (section: string) => void;
}) {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (query.length < 2) return [];
    return DATA_FILE_IDS.flatMap((id) =>
      stringLeaves(drafts[id])
        .filter((l) => l.text.toLowerCase().includes(query))
        .map((l) => ({ id, ...l })),
    ).slice(0, 200);
  }, [drafts, query]);
  const sectionOf = (id: DataFileId, path: JsonPath) =>
    SECTIONS.find(
      (s) => s.file === id && (!s.focus || s.focus.some((f) => f.every((k, i) => path[i] === k))),
    );
  return (
    <>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>Tools</p>
          <h1>Search all texts</h1>
          <p className={styles.help}>
            Every text in every file. Edit in place; then apply or save from the file&apos;s section
            (or Changes).
          </p>
        </div>
      </header>
      <div className={styles.toolbar}>
        <input
          type="search"
          autoFocus
          placeholder="Search texts (2+ letters)…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className={styles.muted}>
          {query.length >= 2 ? `${String(hits.length)}${hits.length === 200 ? '+' : ''} found` : ''}
        </span>
      </div>
      <div className={styles.list}>
        {hits.map((h) => {
          const s = sectionOf(h.id, h.path);
          return (
            <div key={`${h.id}:${h.path.join('.')}`} className={styles.hit}>
              <div className={styles.hitHead}>
                <button type="button" onClick={() => s && onOpen(s.id)} disabled={!s}>
                  {s?.label ?? h.id}
                </button>
                <span className={styles.muted}>{h.path.map(humanize).join(' › ')}</span>
              </div>
              <textarea
                rows={Math.min(6, Math.ceil(h.text.length / 100) + 1)}
                value={h.text}
                onChange={(e) => onChange(h.id, h.path, e.target.value)}
              />
            </div>
          );
        })}
      </div>
    </>
  );
}

/**
 * Saves every edited file at once (one commit on GitHub), whichever file is open, so an edit
 * in another file is never left behind.
 */
function SaveAllButton({
  target,
  files,
  saving,
  onSave,
}: {
  target: SaveTarget;
  files: DataFileId[];
  saving: boolean;
  onSave: () => void;
}) {
  const paths = files.map((id) => `src/data/${DATA_FILES[id].path}`);
  const count = files.length === 1 ? '1 file' : `${String(files.length)} files`;
  return (
    <Button
      variant="ghost"
      onClick={onSave}
      disabled={saving || files.length === 0}
      title={
        files.length === 0
          ? 'Nothing to save: the project has every edit.'
          : target.target === 'github'
            ? `Commits ${paths.join(', ')} to ${target.repo} (${target.branch}) in one commit; the sites redeploy from there.`
            : `Writes ${paths.join(', ')}.`
      }
    >
      {saving
        ? 'Saving…'
        : target.target === 'github'
          ? `Commit all to ${target.branch}${files.length ? ` (${count})` : ''}`
          : `Save all to project${files.length ? ` (${count})` : ''}`}
    </Button>
  );
}

function Changes({
  changed,
  state,
  onApplyAll,
  save,
}: {
  changed: DataFileId[];
  state: (id: DataFileId) => string;
  onApplyAll: () => void;
  save: ReactNode;
}) {
  return (
    <>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>Tools</p>
          <h1>Changes</h1>
          <p className={styles.help}>
            Edits live in this browser until saved: to the project files on the dev server, or as
            one commit on GitHub from the private studio site (both sites then redeploy). Saving
            always takes every edited file together. A game in progress keeps the content it loaded
            with, so start a new game to test changes.
          </p>
        </div>
        <div className={styles.actions}>
          <Button onClick={onApplyAll} disabled={!changed.some((id) => state(id) === 'edited')}>
            Apply all edits
          </Button>
          {save}
        </div>
      </header>
      {changed.length === 0 ? (
        <p className={styles.muted}>Everything matches the project files.</p>
      ) : (
        <table className={styles.table}>
          <tbody>
            {changed.map((id) => (
              <tr key={id}>
                <td>src/data/{DATA_FILES[id].path}</td>
                <td>
                  <span className={styles.badge} data-state={state(id)}>
                    {state(id) === 'edited'
                      ? 'Unapplied edits'
                      : state(id) === 'saved'
                        ? 'Saved'
                        : 'Applied in this browser'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
