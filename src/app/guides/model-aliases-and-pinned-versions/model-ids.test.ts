import { describe, expect, it } from 'vitest';
import { baseName, pinnedClause, sameModelGroups, trackedIds } from './model-ids';

const model = (name: string, extra: { active?: boolean; simulated?: boolean } = {}) => ({ name, active: true, simulated: false, ...extra });

describe('trackedIds', () => {
  it('keeps active real models in order and drops retired and simulated ones', () => {
    const models = [model('A'), model('Retired', { active: false }), model('Demo', { simulated: true }), model('B')];
    expect(trackedIds(models).map((m) => m.name)).toEqual(['A', 'B']);
  });
});

describe('sameModelGroups', () => {
  it('pairs a model with the same model on another host', () => {
    expect(baseName('Gemma 4 26B on Cloudflare')).toBe('Gemma 4 26B');
    expect(baseName('Nemotron 3.5 Super VL via Kilo')).toBe('Nemotron 3.5 Super VL');
    expect(baseName('GLM-4.7-Flash')).toBe('GLM-4.7-Flash');
    const models = [
      model('Gemini 3.5 Flash-Lite'),
      model('Gemma 4 26B'),
      model('Gemma 4 26B on Cloudflare'),
      model('Gemma 4 31B'),
      model('GLM-4.7-Flash'),
      model('GLM-4.7-Flash on Cloudflare'),
      model('Qwen3.8 27B on OVHcloud'),
    ];
    expect(sameModelGroups(models).map((g) => g.map((m) => m.name))).toEqual([
      ['Gemma 4 26B', 'Gemma 4 26B on Cloudflare'],
      ['GLM-4.7-Flash', 'GLM-4.7-Flash on Cloudflare'],
    ]);
  });

  it('finds nothing when every model has its own weights', () => {
    expect(sameModelGroups([model('A'), model('B on X')])).toEqual([]);
  });
});

describe('pinnedClause', () => {
  it('says none when no id is pinned', () => {
    expect(pinnedClause(13, 0)).toBe('none of them is a pinned snapshot according to whoever serves it, so each can be pointed at a newer model');
  });

  it('counts pinned ids otherwise', () => {
    expect(pinnedClause(13, 1)).toBe('1 of them is a pinned snapshot according to whoever serves it, so the rest can be pointed at a newer model');
    expect(pinnedClause(13, 2)).toBe('2 of them are pinned snapshots according to whoever serves them, so the rest can be pointed at a newer model');
    expect(pinnedClause(3, 3)).toBe('all of them are pinned snapshots according to whoever serves them');
  });
});
