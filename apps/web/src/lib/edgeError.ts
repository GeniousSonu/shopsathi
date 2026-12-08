export interface ExtractedEdgeError {
  message?: string;
  code?: string;
  retryAfterSeconds?: number;
}

export async function extractEdgeError(error: unknown): Promise<ExtractedEdgeError> {
  if (!error || typeof error !== 'object') {
    return {};
  }

  const errObj = error as { message?: string; context?: unknown };
  const ctx = errObj.context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try {
      const payload = (await (ctx as Response).clone().json()) as {
        error?: string;
        code?: string;
        retryAfterSeconds?: number;
      };
      return {
        message: payload?.error ?? errObj.message,
        code: payload?.code,
        retryAfterSeconds: payload?.retryAfterSeconds,
      };
    } catch {
      // ignore non-JSON body
    }
  }

  return { message: errObj.message };
}

