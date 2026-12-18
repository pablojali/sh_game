import { describe, expect, it } from 'vitest';
import { assembleContent } from '@/data/content';
import { dataValues, shippedValues } from '@/data/files';
import { validateContent } from '@/engine/validateContent';
import { blankLike, getIn, humanize, itemLabel, setIn, stringLeaves, type Json } from './json';

describe('studio json helpers', () => {
  const doc: Json = { a: { list: ['x', 'y'], n: 1 }, items: [{ id: 'k', name: 'Kit' }] };

  it('reads and writes by path without touching the original', () => {
    const next = setIn(doc, ['a', 'list', 1], 'z');
    expect(getIn(next, ['a', 'list', 1])).toBe('z');
    expect(getIn(doc, ['a', 'list', 1])).toBe('y');
    expect(getIn(next, ['items'])).toBe(getIn(doc, ['items']));
  });

  it('finds every text with its path', () => {
    expect(stringLeaves(doc).map((l) => l.path.join('.'))).toEqual([
      'a.list.0',
      'a.list.1',
      'items.0.id',
      'items.0.name',
    ]);
  });

  it('labels fields and items', () => {
    expect(humanize('rewardedUnitId')).toBe('Rewarded unit id');
    expect(itemLabel({ id: 'k', name: 'Kit' }, 0)).toBe('Kit');
    expect(blankLike({ id: 'k', name: 'Kit' })).toEqual({ id: 'k-new', name: 'Kit' });
  });
});

describe('editable data files', () => {
  it('without overrides, the game runs on the shipped files', () => {
    expect(dataValues()).toEqual(shippedValues());
  });

  it('assemble into valid content', () => {
    expect(() =>
      validateContent(assembleContent(shippedValues()).byScenario.earthquake!),
    ).not.toThrow();
  });
});
