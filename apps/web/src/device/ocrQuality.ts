export type OcrQualityIssue = 'blurry' | 'too_dark' | 'too_bright' | 'glare';

export interface OcrQualityAssessment {
  ok: boolean;
  issues: OcrQualityIssue[];
  metrics: {
    meanLuma: number;
    glareRatio: number;
    sharpness: number;
  };
}

/**
 * Evaluates a captured label frame for blur, extreme darkness, overexposure, and glare.
 * Pure pixel-math helper safe to unit-test in Node/Vitest without DOM canvas.
 */
export function assessImageQuality(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): OcrQualityAssessment {
  if (width < 16 || height < 16 || data.length < width * height * 4) {
    return {
      ok: false,
      issues: ['blurry'],
      metrics: { meanLuma: 0, glareRatio: 0, sharpness: 0 },
    };
  }

  let sumLuma = 0;
  let glareCount = 0;
  const totalPixels = width * height;
  const luma = new Float32Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    const y = 0.299 * data[off]! + 0.587 * data[off + 1]! + 0.114 * data[off + 2]!;
    luma[i] = y;
    sumLuma += y;
    if (y >= 250) glareCount++;
  }

  const meanLuma = sumLuma / totalPixels;
  const glareRatio = glareCount / totalPixels;

  // Laplacian variance on 2px-strided interior grid
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y += 2) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 2) {
      const idx = row + x;
      const lap =
        4 * luma[idx]! -
        luma[idx - 1]! -
        luma[idx + 1]! -
        luma[idx - width]! -
        luma[idx + width]!;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const sharpness = lapCount > 0 ? lapSqSum / lapCount - lapMean * lapMean : 0;

  const issues: OcrQualityIssue[] = [];
  if (meanLuma < 45) issues.push('too_dark');
  if (meanLuma > 250 && sharpness < 35) issues.push('too_bright');
  if (glareRatio > 0.55 && meanLuma <= 248 && sharpness < 60) issues.push('glare');
  if (sharpness < 35) issues.push('blurry');

  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      meanLuma: Math.round(meanLuma),
      glareRatio: Number(glareRatio.toFixed(3)),
      sharpness: Math.round(sharpness),
    },
  };
}

export function shouldInvertForOcr(meanLuma: number): boolean {
  return meanLuma < 105;
}

export function invertRgbaPixels(data: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = 255 - data[i]!;
    out[i + 1] = 255 - data[i + 1]!;
    out[i + 2] = 255 - data[i + 2]!;
    out[i + 3] = data[i + 3]!;
  }
  return out;
}

