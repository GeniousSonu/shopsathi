# Barcode Scanner Benchmark (`pnpm bench:scan`)

- **Engine:** Self-hosted `barcode-detector` (`zxing-wasm/reader` WASM, MIT/Apache-2.0, 925 KB)
- **Overall accuracy:** 100% (8 symbologies × 5 runs)
- **Decode latency:** p50 = 6.11 ms, p95 = 13.33 ms

| Symbology | Sample Value           | Label                | Accuracy | p50 (ms) | p95 (ms) |
| --------- | ---------------------- | -------------------- | -------- | -------: | -------: |
| EAN-13    | `8901234567890`        | Indian retail EAN-13 | 100%     |     8.38 |    26.27 |
| EAN-13    | `8901058851236`        | FMCG EAN-13          | 100%     |     6.36 |     7.88 |
| EAN-8     | `96385074`             | Compact EAN-8        | 100%     |     4.26 |     4.29 |
| UPC-A     | `012345678905`         | UPC-A 12-digit       | 100%     |     4.15 |      5.8 |
| Code128   | `SHOE-NK-42-BLK`       | Shoe box Code 128    | 100%     |     7.34 |    13.33 |
| Code39    | `SKU-4012`             | Warehouse Code 39    | 100%     |     6.14 |     6.29 |
| ITF       | `18901234567897`       | Carton ITF-14        | 100%     |     6.62 |     7.45 |
| QRCode    | `ITEM-NURSERY-ROSE-01` | Nursery tag QR       | 100%     |     1.06 |     4.87 |
