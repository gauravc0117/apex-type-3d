import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLES } from '../src/data/vehicles.ts';
import { ENGINE_SOUND_PROFILES } from '../src/utils/audioProfiles.ts';

describe('10-car fleet roster', () => {
  it('defines exactly 10 distinct vehicles with 10 unique body styles and categories', () => {
    assert.equal(VEHICLES.length, 10);

    const ids = new Set(VEHICLES.map((v) => v.id));
    const styles = new Set(VEHICLES.map((v) => v.bodyStyle));
    const categories = new Set(VEHICLES.map((v) => v.category));

    assert.equal(ids.size, 10);
    assert.equal(styles.size, 10);
    assert.equal(categories.size, 10);
    assert.ok(styles.has('sedan'));
    assert.ok(styles.has('supercar'));
    assert.ok(styles.has('formula'));
    assert.ok(VEHICLES.every((v) => v.unlockCondition.type === 'default'));
  });

  it('provides a distinct engine sound profile for each of the 10 car body styles', () => {
    const labels = new Set<string>();
    const signatures = new Set<string>();

    VEHICLES.forEach((v) => {
      const profile = ENGINE_SOUND_PROFILES[v.bodyStyle];
      assert.ok(profile, `Missing engine sound profile for ${v.bodyStyle}`);
      assert.ok(profile.baseHz < profile.maxHz);
      labels.add(profile.label);
      signatures.add(`${profile.primaryWave}:${profile.baseHz}:${profile.maxHz}:${profile.whineStartHz}`);
    });

    assert.equal(labels.size, 10);
    assert.equal(signatures.size, 10);
  });
});
