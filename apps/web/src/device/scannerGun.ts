import { useEffect, useRef } from 'react';
import { isValidBarcodeChecksum, normalizeBarcode } from '@tillivo/shared';

export interface UseScannerGunOptions {
  enabled?: boolean;
  onScan: (barcode: string) => void;
}

/**
 * Listens for Bluetooth/USB keyboard-wedge barcode gun bursts:
 * - Rapid printable characters (< 55ms between keys) terminated by Enter/Tab
 * - Ignores keystrokes when user is typing inside an input/textarea/select/contentEditable
 */
export function useScannerGun({ enabled = true, onScan }: UseScannerGunOptions): void {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let resetTimer = 0;

    const clearBuffer = () => {
      buffer = '';
      lastKeyTime = 0;
      if (resetTimer) {
        window.clearTimeout(resetTimer);
        resetTimer = 0;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      const now = performance.now();
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 4 && now - lastKeyTime <= 120) {
          const norm = normalizeBarcode(buffer);
          clearBuffer();
          if (norm && isValidBarcodeChecksum(norm)) {
            e.preventDefault();
            onScanRef.current(norm);
          }
          return;
        }
        clearBuffer();
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (lastKeyTime > 0 && now - lastKeyTime > 55) {
          buffer = '';
        }
        buffer += e.key;
        lastKeyTime = now;
        if (resetTimer) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(clearBuffer, 180);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      clearBuffer();
    };
  }, [enabled]);
}

