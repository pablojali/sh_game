import { describe, expect, it } from 'vitest';
import { contentByScenario, scenarioList } from './content.ts';

describe('Disaster list', () => {
  it('gets longer, and comes with a bigger budget, as it gets harder', () => {
    const sorted = [...scenarioList].sort((a, b) => a.difficulty - b.difficulty);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.durationDays).toBeGreaterThan(sorted[i - 1]!.durationDays);
      expect(sorted[i]!.budget).toBeGreaterThan(sorted[i - 1]!.budget);
    }
  });

  it('matches the playable content', () => {
    for (const s of scenarioList.filter((x) => x.available)) {
      expect(contentByScenario[s.id]?.scenario.durationDays).toBe(s.durationDays);
      expect(contentByScenario[s.id]?.scenario.defaultBudget).toBe(s.budget);
    }
    expect(contentByScenario.earthquake?.scenario.durationDays).toBe(60);
  });
});
