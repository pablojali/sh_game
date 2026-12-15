import { describe, expect, it } from 'vitest';
import { planUpdate, readManifest, type UpdateManifest } from './plan';

const manifest: UpdateManifest = {
  bundle: '42-abc1234',
  bundleUrl: 'https://example.com/bundle.zip',
  nativeHash: 'n1',
  apkUrl: 'https://example.com/app.apk',
};

describe('readManifest', () => {
  it('reads the JSON text or object', () => {
    expect(readManifest(JSON.stringify(manifest))).toEqual(manifest);
    expect(readManifest({ ...manifest, extra: 1 })).toEqual(manifest);
    const sha = 'a'.repeat(64);
    expect(readManifest({ ...manifest, bundleSha256: sha })?.bundleSha256).toBe(sha);
    expect(readManifest({ ...manifest, bundleSha256: 'nope' })?.bundleSha256).toBeUndefined();
  });

  it('refuses anything else', () => {
    expect(readManifest('not json')).toBeNull();
    expect(readManifest(null)).toBeNull();
    expect(readManifest({ ...manifest, bundle: '' })).toBeNull();
    expect(readManifest({ ...manifest, apkUrl: 'http://example.com/app.apk' })).toBeNull();
  });
});

describe('planUpdate', () => {
  const local = { bundle: '41-0000000', nativeHash: 'n1' };

  it('applies a new bundle by itself when the native app is the same', () => {
    expect(planUpdate(manifest, local)).toEqual({
      kind: 'content',
      bundle: '42-abc1234',
      url: 'https://example.com/bundle.zip',
    });
  });

  it('asks for the new APK when the native app changed', () => {
    expect(planUpdate(manifest, { ...local, nativeHash: 'n0' })).toEqual({
      kind: 'app',
      url: 'https://example.com/app.apk',
    });
  });

  it('does nothing when up to date, offline, or on a local build', () => {
    expect(planUpdate(manifest, { ...local, bundle: '42-abc1234' })).toEqual({ kind: 'none' });
    expect(planUpdate(null, local)).toEqual({ kind: 'none' });
    expect(planUpdate(manifest, { ...local, bundle: 'dev' })).toEqual({ kind: 'none' });
    expect(planUpdate(manifest, { ...local, nativeHash: 'dev' })).toEqual({ kind: 'none' });
  });

  it('passes the checksum on', () => {
    const sha = 'b'.repeat(64);
    expect(planUpdate({ ...manifest, bundleSha256: sha }, local)).toMatchObject({ sha256: sha });
  });

  it('does not try the same bundle twice', () => {
    expect(planUpdate(manifest, local, '42-abc1234')).toEqual({ kind: 'none' });
  });
});
