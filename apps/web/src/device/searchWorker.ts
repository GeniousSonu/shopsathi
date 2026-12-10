import {
  ProductSearchEngine,
  type SearchFilters,
  type SearchableVariantDoc,
} from '@tillivo/shared';

const engine = new ProductSearchEngine();

export type SearchWorkerRequest =
  | { id: number; type: 'replaceAll'; docs: SearchableVariantDoc[] }
  | { id: number; type: 'upsert'; doc: SearchableVariantDoc }
  | { id: number; type: 'remove'; variantId: string }
  | { id: number; type: 'search'; query: string; filters?: SearchFilters }
  | { id: number; type: 'quickPicks'; filters?: SearchFilters };

export type SearchWorkerResponse =
  | { id: number; ok: true; results?: SearchableVariantDoc[]; count?: number }
  | { id: number; ok: false; error: string };

self.onmessage = (event: MessageEvent<SearchWorkerRequest>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case 'replaceAll':
        engine.replaceAll(msg.docs);
        self.postMessage({
          id: msg.id,
          ok: true,
          count: engine.size(),
        } satisfies SearchWorkerResponse);
        break;
      case 'upsert':
        engine.upsert(msg.doc);
        self.postMessage({
          id: msg.id,
          ok: true,
          count: engine.size(),
        } satisfies SearchWorkerResponse);
        break;
      case 'remove':
        engine.remove(msg.variantId);
        self.postMessage({
          id: msg.id,
          ok: true,
          count: engine.size(),
        } satisfies SearchWorkerResponse);
        break;
      case 'search': {
        const results = engine.search(msg.query, msg.filters);
        self.postMessage({ id: msg.id, ok: true, results } satisfies SearchWorkerResponse);
        break;
      }
      case 'quickPicks': {
        const results = engine.getQuickPicks(msg.filters);
        self.postMessage({ id: msg.id, ok: true, results } satisfies SearchWorkerResponse);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'SEARCH_ERROR',
    } satisfies SearchWorkerResponse);
  }
};
