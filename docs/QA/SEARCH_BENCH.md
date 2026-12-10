# Product Search Benchmark (`pnpm bench:search`)

- **Library:** `minisearch` (MIT) + `Intl.Segmenter` Unicode tokenization + 4-lang colour aliases

| Variants | Index Build (ms) | Query p50 (ms) | Query p95 (ms) | Est. Heap Delta (MB) |
| -------: | ---------------: | -------------: | -------------: | -------------------: |
|    5,000 |            385.6 |           2.68 |          12.53 |                 19.6 |
|   50,000 |           3528.8 |          40.13 |          72.04 |                  138 |
