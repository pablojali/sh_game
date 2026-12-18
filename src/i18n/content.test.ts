import { describe, expect, it } from 'vitest';
import { assembleContent } from '@/data/content';
import { shippedValues, type DataFileId, type DataValues } from '@/data/files';
import es from '@/data/i18n/es.json' with { type: 'json' };
import ja from '@/data/i18n/ja.json' with { type: 'json' };
import { createGame, setEngineText } from '@/engine';
import { journalEntries } from '@/engine/journal';
import { FULL_KIT, run } from '@/engine/tests/helpers';
import {
  bundleSource,
  CONTENT_BUNDLE_IDS,
  CONTENT_BUNDLES,
  loadContentShipped,
  localizeFile,
  textsOf,
} from './content';
import { placeholders } from './csv';
import { LOCALE_IDS, SOURCE_LOCALE, type Locale } from './locales';

const values = shippedValues();
const OTHERS = LOCALE_IDS.filter((l) => l !== SOURCE_LOCALE);

async function localized(l: Locale): Promise<DataValues> {
  const out = { ...values } as Record<DataFileId, unknown>;
  for (const bundle of CONTENT_BUNDLE_IDS) {
    const table = await loadContentShipped(bundle, l);
    for (const file of CONTENT_BUNDLES[bundle])
      out[file] = localizeFile(file, values[file], table[file]);
  }
  return out as DataValues;
}

/** Every string of a value with its path, for comparing structure. */
function leaves(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => leaves(v, `${path}.${String(i)}`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
  return [typeof value === 'string' ? path : `${path}=${JSON.stringify(value)}`];
}

describe('Content translations', () => {
  it('finds the texts of the data files, not their ids or settings', () => {
    const catalog = textsOf('catalog', values.catalog);
    expect(catalog['solarPanels.name']).toBe('Solar panels');
    expect(catalog['radio.limitations.1']).toBeDefined();
    expect(Object.keys(catalog).some((k) => k.endsWith('.id') || k.endsWith('.kind'))).toBe(false);
    const events = textsOf('earthquakeEvents', values.earthquakeEvents);
    expect(Object.keys(events).some((k) => k.endsWith('.category'))).toBe(false);
    const radio = textsOf('earthquakeRadio', values.earthquakeRadio);
    expect(Object.keys(radio).some((k) => k.startsWith('voices') || k.endsWith('speaker'))).toBe(
      false,
    );
  });

  it('every language translates every text, with the same placeholders', async () => {
    const problems: string[] = [];
    for (const bundle of CONTENT_BUNDLE_IDS) {
      const source = bundleSource(bundle, values);
      for (const l of OTHERS) {
        const table = await loadContentShipped(bundle, l);
        for (const [file, keys] of Object.entries(source))
          for (const [key, en] of Object.entries(keys)) {
            const text = table[file]?.[key];
            if (!text?.trim()) problems.push(`${bundle}/${l}: ${file} ${key} missing`);
            else if (JSON.stringify(placeholders(text)) !== JSON.stringify(placeholders(en)))
              problems.push(`${bundle}/${l}: ${file} ${key} placeholders`);
          }
        for (const [file, keys] of Object.entries(table))
          for (const key of Object.keys(keys))
            if (source[file]?.[key] === undefined)
              problems.push(`${bundle}/${l}: ${file} ${key} is not in the data`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('changes only texts: ids, numbers and list lengths stay', async () => {
    const es = await localized('es');
    for (const bundle of CONTENT_BUNDLE_IDS)
      for (const file of CONTENT_BUNDLES[bundle]) {
        expect(leaves(es[file]), file).toEqual(leaves(values[file]));
      }
    expect((es.catalog as { name: string }[])[0]!.name).toBe('Paneles solares');
  });

  it('plays the same game in every language, and writes it in that language', async () => {
    const play = (v: DataValues) => {
      const content = assembleContent(v).byScenario.earthquake!;
      return run(
        createGame({ seed: 42, purchased: FULL_KIT, budget: 1_000_000 }, content),
        24 * 30,
        content,
      );
    };
    const en = play(values);
    const texts = { es, ja };
    for (const l of ['es', 'ja'] as const) {
      setEngineText(texts[l], l);
      let other: ReturnType<typeof play>;
      try {
        other = play(await localized(l));
      } finally {
        setEngineText(null);
      }
      expect(other.resources, l).toEqual(en.resources);
      expect(other.shelter.structural, l).toBe(en.shelter.structural);
      expect(other.human.health, l).toBe(en.human.health);
      expect(
        other.events.map((e) => e.eventId),
        l,
      ).toEqual(en.events.map((e) => e.eventId));
      // The log and the journal: as many pages, in the language, with no key left unwritten.
      const pages = journalEntries(other);
      expect(pages.length, l).toBe(journalEntries(en).length);
      expect(pages.length, l).toBeGreaterThan(0);
      const written = [
        ...other.events.flatMap((e) => [e.title, e.message]),
        ...pages.flatMap((p) => [p.title, ...p.paragraphs]),
      ].join('\n');
      expect(written, l).not.toMatch(/\b(log|narrative)\.[a-zA-Z]/);
      expect(written, l).not.toMatch(/\{\w+\}/);
      expect(pages[0]!.paragraphs.join(' '), l).not.toBe(
        journalEntries(en)[0]!.paragraphs.join(' '),
      );
    }
  });
});
