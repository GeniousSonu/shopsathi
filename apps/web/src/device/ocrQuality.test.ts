import { describe, expect, it } from 'vitest';
import { assessImageQuality, invertRgbaPixels, shouldInvertForOcr } from './ocrQuality';

function makeRgba(
  width: number,
  height: number,
  fill: [number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = fill[0];
    buf[i * 4 + 1] = fill[1];
    buf[i * 4 + 2] = fill[2];
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

describe('ocrQuality', () => {
  it('flags uniform dark frames as too_dark and blurry', () => {
    const buf = makeRgba(64, 64, [15, 15, 15]);
    const res = assessImageQuality(buf, 64, 64);
    expect(res.ok).toBe(false);
    expect(res.issues).toContain('too_dark');
    expect(res.issues).toContain('blurry');
  });

  it('flags clipped bright frames as too_bright', () => {
    const buf = makeRgba(64, 64, [252, 252, 252]);
    const res = assessImageQuality(buf, 64, 64);
    expect(res.ok).toBe(false);
    expect(res.issues).toContain('too_bright');
  });

  it('passes sharp high-contrast frames', () => {
    const w = 64;
    const h = 64;
    const buf = makeRgba(w, h, [245, 245, 245]);
    for (let y = 16; y < 48; y += 4) {
      for (let x = 16; x < 48; x++) {
        const off = (y * w + x) * 4;
        buf[off] = 20;
        buf[off + 1] = 20;
        buf[off + 2] = 20;
      }
    }
    const res = assessImageQuality(buf, w, h);
    expect(res.ok).toBe(true);
    expect(res.issues).toEqual([]);
  });

  it('inverts dark background pixels cleanly', () => {
    expect(shouldInvertForOcr(60)).toBe(true);
    expect(shouldInvertForOcr(180)).toBe(false);
    const inv = invertRgbaPixels(new Uint8ClampedArray([10, 20, 30, 255]));
    expect(Array.from(inv)).toEqual([245, 235, 225, 255]);
  });
});
