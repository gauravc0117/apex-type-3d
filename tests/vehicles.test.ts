import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLES } from '../src/data/vehicles.ts';
import { ENGINE_SOUND_PROFILES } from '../src/utils/audioProfiles.ts';

describe('11-car fleet roster', () => {
  it('defines 11 distinct vehicles with unique body styles and categories including the custom Blender SUV', () => {
    assert.equal(VEHICLES.length, 11);

    const ids = new Set(VEHICLES.map((v) => v.id));
    const styles = new Set(VEHICLES.map((v) => v.bodyStyle));
    const categories = new Set(VEHICLES.map((v) => v.category));

    assert.equal(ids.size, 11);
    assert.equal(styles.size, 11);
    assert.equal(categories.size, 11);
    assert.ok(styles.has('sedan'));
    assert.ok(styles.has('supercar'));
    assert.ok(styles.has('formula'));
    assert.ok(styles.has('suv'));
    const gls = VEHICLES.find((v) => v.id === 'mercedes_gls_580');
    assert.ok(gls?.modelUrl?.endsWith('.glb'));
    assert.ok(VEHICLES.every((v) => v.unlockCondition.type === 'default'));
  });

  it('provides a distinct engine sound profile for each of the 11 car body styles', () => {
    const labels = new Set<string>();
    const signatures = new Set<string>();

    VEHICLES.forEach((v) => {
      const profile = ENGINE_SOUND_PROFILES[v.bodyStyle];
      assert.ok(profile, `Missing engine sound profile for ${v.bodyStyle}`);
      assert.ok(profile.baseHz < profile.maxHz);
      labels.add(profile.label);
      signatures.add(`${profile.primaryWave}:${profile.baseHz}:${profile.maxHz}:${profile.whineStartHz}`);
    });

    assert.equal(labels.size, 11);
    assert.equal(signatures.size, 11);
  });
});
