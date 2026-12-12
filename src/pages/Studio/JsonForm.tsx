import { memo } from 'react';
import { blankLike, humanize, itemLabel, type Json, type JsonPath } from './json';
import { ItemThumbs, MediaPicker, SceneField, SpeakerPicker } from './media';
import { choicesFor, isCode } from './sections';
import styles from './StudioPage.module.css';

type OnChange = (path: JsonPath, value: Json) => void;

interface FieldProps {
  value: Json;
  path: JsonPath;
  onChange: OnChange;
  /** Hide array items that don't contain this text. */
  filter: string;
  depth: number;
}

/** A form for any JSON value: text boxes, numbers, switches, lists and groups. */
export const Field = memo(function Field({ value, path, onChange, filter, depth }: FieldProps) {
  const key = path.at(-1) ?? '';
  const label = humanize(key);
  if (Array.isArray(value))
    return (
      <ListField value={value} path={path} onChange={onChange} filter={filter} depth={depth} />
    );
  if (value !== null && typeof value === 'object') {
    const body = (
      <div className={styles.fields}>
        {Object.entries(value).map(([k, v]) => (
          <Field
            key={k}
            value={v}
            path={[...path, k]}
            onChange={onChange}
            filter={filter}
            depth={depth + 1}
          />
        ))}
      </div>
    );
    if (depth === 0) return body;
    return (
      <details className={styles.group} open={depth < 3}>
        <summary>{typeof key === 'number' ? itemLabel(value, key) : label}</summary>
        {body}
      </details>
    );
  }
  // Pickers hold several buttons, so they must not sit inside a <label>.
  const Wrap = isPicker(path) ? 'div' : 'label';
  return (
    <Wrap className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <Leaf value={value} path={path} onChange={onChange} />
    </Wrap>
  );
});

const MEDIA_KEYS = new Set(['image', 'avatar', 'speaker', 'scene', 'photo', 'media']);
/** A field holding a character id: any "speaker", and each entry of the radio "voices". */
const isSpeaker = (path: JsonPath) => path.at(-1) === 'speaker' || path.at(-2) === 'voices';
const isPicker = (path: JsonPath) => {
  const key = path.at(-1);
  return isSpeaker(path) || (typeof key === 'string' && MEDIA_KEYS.has(key));
};

function Leaf({ value, path, onChange }: { value: Json; path: JsonPath; onChange: OnChange }) {
  if (typeof value === 'boolean')
    return (
      <input type="checkbox" checked={value} onChange={(e) => onChange(path, e.target.checked)} />
    );
  if (typeof value === 'number')
    return (
      <input
        type="number"
        step="any"
        className={styles.number}
        value={value}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onChange(path, n);
        }}
      />
    );
  if (typeof value !== 'string') return <span className={styles.muted}>empty</span>;
  const key = path.at(-1);
  const set = (v: string) => onChange(path, v);
  if (key === 'image')
    return <MediaPicker folder="pictures" value={value} onChange={set} optional />;
  if (key === 'photo') return <MediaPicker folder="photos" value={value} onChange={set} optional />;
  // A moment of a scenario's Visuals: a scene photo or a video.
  if (key === 'media')
    return <MediaPicker folder="photos" also={['videos']} value={value} onChange={set} optional />;
  if (key === 'avatar') return <MediaPicker folder="avatars" value={value} onChange={set} />;
  if (isSpeaker(path)) return <SpeakerPicker value={value} onChange={set} />;
  if (key === 'scene') return <SceneField value={value} onChange={set} />;
  const choices = choicesFor(path);
  if (choices)
    return (
      <select value={value} onChange={(e) => onChange(path, e.target.value)}>
        {!choices.includes(value) && <option value={value}>{value}</option>}
        {choices.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    );
  if (isCode(path))
    return (
      <textarea
        className={styles.code}
        rows={8}
        spellCheck={false}
        placeholder="<!-- paste the ad code here -->"
        value={value}
        onChange={(e) => onChange(path, e.target.value)}
      />
    );
  if (value.length > 60 || value.includes('\n'))
    return (
      <textarea
        rows={Math.min(8, Math.ceil(value.length / 90) + 1)}
        value={value}
        onChange={(e) => onChange(path, e.target.value)}
      />
    );
  return <input type="text" value={value} onChange={(e) => onChange(path, e.target.value)} />;
}

function ListField({
  value,
  path,
  onChange,
  filter,
  depth,
}: Omit<FieldProps, 'value'> & { value: Json[] }) {
  const key = path.at(-1) ?? '';
  const q = filter.trim().toLowerCase();
  const shown = value
    .map((item, i) => ({ item, i }))
    .filter(({ item }) => !q || JSON.stringify(item).toLowerCase().includes(q));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length) return;
    const next = value.slice();
    const [it] = next.splice(from, 1);
    if (it !== undefined) next.splice(to, 0, it);
    onChange(path, next);
  };
  const tools = (i: number) => (
    <span className={styles.itemTools}>
      <button type="button" title="Move up" onClick={() => move(i, i - 1)} disabled={i === 0}>
        ↑
      </button>
      <button
        type="button"
        title="Move down"
        onClick={() => move(i, i + 1)}
        disabled={i === value.length - 1}
      >
        ↓
      </button>
      <button
        type="button"
        title="Duplicate"
        onClick={() => {
          const next = value.slice();
          next.splice(i + 1, 0, structuredClone(value[i] ?? null));
          onChange(path, next);
        }}
      >
        ⧉
      </button>
      <button
        type="button"
        title="Delete"
        className={styles.danger}
        onClick={() => {
          if (!window.confirm(`Delete “${itemLabel(value[i] ?? null, i).slice(0, 60)}”?`)) return;
          onChange(
            path,
            value.filter((_, j) => j !== i),
          );
        }}
      >
        ✕
      </button>
    </span>
  );
  const allLeaves = value.every((v) => v === null || typeof v !== 'object');
  const body = (
    <div className={styles.list}>
      {shown.map(({ item, i }) =>
        allLeaves ? (
          <div key={i} className={styles.leafItem}>
            <span className={styles.index}>{i + 1}</span>
            <Leaf value={item} path={[...path, i]} onChange={onChange} />
            {tools(i)}
          </div>
        ) : (
          <details key={i} className={styles.card} open={value.length <= 3 || Boolean(q)}>
            <summary>
              <span className={styles.index}>{i + 1}</span>
              <ItemThumbs item={item} />
              <span className={styles.cardTitle}>{itemLabel(item, i)}</span>
              {tools(i)}
            </summary>
            <Field
              value={item}
              path={[...path, i]}
              onChange={onChange}
              filter=""
              depth={Array.isArray(item) ? depth + 1 : 0}
            />
          </details>
        ),
      )}
      {q && shown.length === 0 && <p className={styles.muted}>No item matches “{filter}”.</p>}
      <button
        type="button"
        className={styles.add}
        onClick={() => onChange(path, [...value, blankLike(value.at(-1))])}
      >
        + Add {allLeaves ? 'line' : 'item'}
      </button>
    </div>
  );
  if (depth === 0) return body;
  return (
    <details className={styles.group} open={depth < 3}>
      <summary>
        {humanize(key)} <span className={styles.count}>{value.length}</span>
      </summary>
      {body}
    </details>
  );
}
