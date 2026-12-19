export interface ApiClientError extends Error {
  isStructured: true;
  code: string;
  title: string;
  detail: string;
  httpStatus?: number;
  contentType?: string;
  isHtmlFallback?: boolean;
}

export function createStructuredApiError(
  code: string,
  title: string,
  detail: string,
  httpStatus?: number,
  extra?: { contentType?: string; isHtmlFallback?: boolean }
): ApiClientError {
  const err = new Error(detail) as ApiClientError;
  err.name = 'ApiClientError';
  err.isStructured = true;
  err.code = code;
  err.title = title;
  err.detail = detail;
  err.httpStatus = httpStatus;
  if (extra?.contentType !== undefined) err.contentType = extra.contentType;
  if (extra?.isHtmlFallback !== undefined) err.isHtmlFallback = extra.isHtmlFallback;
  return err;
}

/**
 * Safely reads and validates a backend /api/* JSON response.
 * Explicitly detects HTML SPA fallback (even under HTTP 200) and non-JSON Content-Type BEFORE JSON.parse.
 */
export async function parseApiJsonResponse<T = any>(
  res: Response,
  endpointLabel = '/api'
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawResponseText = await res.text();
  const trimmed = rawResponseText.trim();
  const lowerTrimmed = trimmed.toLowerCase();

  const looksLikeHtml =
    lowerTrimmed.startsWith('<!doctype') ||
    lowerTrimmed.startsWith('<html') ||
    (contentType.includes('text/html') && trimmed.startsWith('<'));

  if (looksLikeHtml) {
    throw createStructuredApiError(
      'INVALID_SERVER_JSON',
      'Resposta HTML inesperada da rota de API',
      `A rota ${endpointLabel} respondeu com HTML (HTTP ${res.status}, Content-Type: ${
        contentType || 'desconhecido'
      }) em vez de JSON. Isso indica que um servidor estático ou fallback SPA interceptou /api/* sem o backend Node/Express ativo.`,
      res.status,
      { contentType, isHtmlFallback: true }
    );
  }

  if (contentType && !contentType.includes('json') && !contentType.includes('+json')) {
    // Ainda tenta interpretar caso um ambiente intermediário remova +json, mas rejeita texto comum com contexto claro
    try {
      return trimmed ? (JSON.parse(trimmed) as T) : ({} as T);
    } catch {
      throw createStructuredApiError(
        !res.ok ? 'HTTP_ERROR' : 'INVALID_SERVER_JSON',
        !res.ok
          ? `Erro HTTP ${res.status} do servidor`
          : 'Tipo de conteúdo inválido do servidor',
        `A rota ${endpointLabel} retornou HTTP ${res.status} com Content-Type "${contentType}" em vez de application/json.`,
        res.status,
        { contentType, isHtmlFallback: false }
      );
    }
  }

  if (!trimmed) {
    throw createStructuredApiError(
      !res.ok ? 'HTTP_ERROR' : 'INVALID_SERVER_JSON',
      !res.ok ? `Erro HTTP ${res.status} do servidor` : 'Resposta vazia do servidor',
      `A rota ${endpointLabel} retornou HTTP ${res.status} com corpo vazio.`,
      res.status
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw createStructuredApiError(
      !res.ok ? 'HTTP_ERROR' : 'INVALID_SERVER_JSON',
      !res.ok ? `Erro HTTP ${res.status} do servidor` : 'Resposta inválida do servidor',
      `O servidor respondeu na rota ${endpointLabel} com status HTTP ${res.status}, mas o conteúdo não pôde ser interpretado como JSON válido.`,
      res.status
    );
  }
}
