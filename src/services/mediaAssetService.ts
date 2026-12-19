import { AtlasAssetRecord } from '../types/atlas';
import { atlasBlobToDataUrl, atlasDataUrlToBlob } from '../db/indexedDB';
import { stableRecordHash } from './syncMergeUtils';

export const CODEX_ASSET_URI_PREFIX = 'codex-asset://';
export const MAX_RTDB_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB limit per RTDB asset node for Spark safety
export const COMPRESS_TARGET_BYTES = 350 * 1024; // Compress images larger than 350 KB when canvas is available
export const MAX_IMAGE_DIMENSION = 1600;

export interface RemoteAssetPayload {
  id: string;
  projectId: string;
  kind: 'atlas' | 'media';
  mapId?: string;
  fileName?: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  dataUrl: string;
  hash: string;
  updatedAt: string;
}

export interface SkippedAssetWarning {
  assetId: string;
  fileName?: string;
  sizeBytes: number;
  reason: string;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  try {
    return decodeURIComponent(body).length;
  } catch {
    return body.length;
  }
}

export function extractMimeTypeFromDataUrl(dataUrl: string, fallback = 'image/png'): string {
  const match = /^data:([^;,]+)/i.exec(dataUrl);
  return match?.[1] || fallback;
}

export async function compressImageDataUrlIfNeeded(
  dataUrl: string,
  mimeType = 'image/png',
  maxBytes = COMPRESS_TARGET_BYTES,
  maxDimension = MAX_IMAGE_DIMENSION
): Promise<{ dataUrl: string; mimeType: string; width?: number; height?: number; compressed: boolean }> {
  const estimated = estimateDataUrlBytes(dataUrl);
  if (
    estimated <= maxBytes ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    !dataUrl.startsWith('data:image/') ||
    dataUrl.startsWith('data:image/svg+xml')
  ) {
    return { dataUrl, mimeType, compressed: false };
  }

  try {
    const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Falha ao carregar imagem para compressão.'));
      img.src = dataUrl;
    });

    const origW = loaded.naturalWidth || loaded.width;
    const origH = loaded.naturalHeight || loaded.height;
    if (!origW || !origH) {
      return { dataUrl, mimeType, compressed: false };
    }

    const scale = Math.min(1, maxDimension / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { dataUrl, mimeType, width: origW, height: origH, compressed: false };
    }

    ctx.drawImage(loaded, 0, 0, targetW, targetH);

    const candidateMime =
      mimeType === 'image/png' ? 'image/webp' : mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg';

    let out = canvas.toDataURL(candidateMime, 0.82);
    if (!out.startsWith(`data:${candidateMime}`)) {
      out = canvas.toDataURL('image/jpeg', 0.82);
    }
    if (estimateDataUrlBytes(out) > maxBytes) {
      const q2 = canvas.toDataURL('image/jpeg', 0.68);
      if (estimateDataUrlBytes(q2) < estimateDataUrlBytes(out)) {
        out = q2;
      }
    }

    if (estimateDataUrlBytes(out) > MAX_RTDB_ASSET_BYTES) {
      const fallbackDim = 1280;
      const fallbackScale = Math.min(1, fallbackDim / Math.max(origW, origH));
      const fbW = Math.max(1, Math.round(origW * fallbackScale));
      const fbH = Math.max(1, Math.round(origH * fallbackScale));
      const fbCanvas = document.createElement('canvas');
      fbCanvas.width = fbW;
      fbCanvas.height = fbH;
      const fbCtx = fbCanvas.getContext('2d');
      if (fbCtx) {
        fbCtx.drawImage(loaded, 0, 0, fbW, fbH);
        const q3 = fbCanvas.toDataURL('image/jpeg', 0.65);
        if (estimateDataUrlBytes(q3) < estimateDataUrlBytes(out)) {
          return {
            dataUrl: q3,
            mimeType: 'image/jpeg',
            width: fbW,
            height: fbH,
            compressed: true,
          };
        }
      }
    }

    if (estimateDataUrlBytes(out) < estimated) {
      return {
        dataUrl: out,
        mimeType: extractMimeTypeFromDataUrl(out, candidateMime),
        width: targetW,
        height: targetH,
        compressed: true,
      };
    }

    return { dataUrl, mimeType, width: origW, height: origH, compressed: false };
  } catch {
    return { dataUrl, mimeType, compressed: false };
  }
}

export async function serializeAtlasAssetForRemote(
  asset: AtlasAssetRecord,
  options: { maxBytes?: number } = {}
): Promise<{ payload?: RemoteAssetPayload; skipped?: SkippedAssetWarning }> {
  const maxBytes = options.maxBytes ?? MAX_RTDB_ASSET_BYTES;
  let dataUrl = asset.dataUrl;
  if (!dataUrl && asset.blob) {
    dataUrl = await atlasBlobToDataUrl(asset.blob);
  }
  if (!dataUrl) {
    return {
      skipped: {
        assetId: asset.id,
        fileName: asset.fileName,
        sizeBytes: asset.sizeBytes || 0,
        reason: 'Imagem do Atlas sem conteúdo binário disponível localmente.',
      },
    };
  }

  const compressed = await compressImageDataUrlIfNeeded(
    dataUrl,
    asset.mimeType || extractMimeTypeFromDataUrl(dataUrl)
  );
  const byteSize = estimateDataUrlBytes(compressed.dataUrl);

  if (byteSize > maxBytes) {
    return {
      skipped: {
        assetId: asset.id,
        fileName: asset.fileName,
        sizeBytes: byteSize,
        reason: `A imagem "${asset.fileName || asset.id}" (${(byteSize / (1024 * 1024)).toFixed(
          2
        )} MB) excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(
          1
        )} MB por ativo na sincronização em nuvem. Ela continua salva localmente.`,
      },
    };
  }

  const hash = stableRecordHash(compressed.dataUrl);
  return {
    payload: {
      id: asset.id,
      projectId: asset.projectId,
      kind: 'atlas',
      mapId: asset.mapId,
      fileName: asset.fileName,
      mimeType: compressed.mimeType,
      width: compressed.width ?? asset.width,
      height: compressed.height ?? asset.height,
      sizeBytes: byteSize,
      dataUrl: compressed.dataUrl,
      hash,
      updatedAt: asset.updatedAt || new Date().toISOString(),
    },
  };
}

export function hydrateAtlasAssetFromRemote(remote: RemoteAssetPayload): AtlasAssetRecord {
  let blob: Blob | undefined;
  if (remote.dataUrl && remote.dataUrl.startsWith('data:')) {
    try {
      blob = atlasDataUrlToBlob(remote.dataUrl, remote.mimeType || 'image/png');
    } catch {
      blob = undefined;
    }
  }
  return {
    id: remote.id,
    projectId: remote.projectId,
    mapId: remote.mapId || '',
    fileName: remote.fileName || `${remote.id}.png`,
    mimeType: remote.mimeType || 'image/png',
    width: remote.width || 0,
    height: remote.height || 0,
    sizeBytes: remote.sizeBytes || estimateDataUrlBytes(remote.dataUrl || ''),
    blob,
    dataUrl: remote.dataUrl,
    updatedAt: remote.updatedAt || new Date().toISOString(),
  };
}

function makeMediaAssetId(dataUrl: string): string {
  return `media_${stableRecordHash(dataUrl)}`;
}

/**
 * Recursively replaces inline `data:image/*` strings inside a record with `codex-asset://<assetId>`
 * references and extracts deduplicated asset payloads for separate RTDB storage.
 */
export async function dehydrateRecordMediaForRemote<T>(
  projectId: string,
  record: T,
  options: { maxBytes?: number } = {}
): Promise<{
  sanitizedRecord: T;
  assets: RemoteAssetPayload[];
  skipped: SkippedAssetWarning[];
}> {
  const maxBytes = options.maxBytes ?? MAX_RTDB_ASSET_BYTES;
  const assetMap = new Map<string, RemoteAssetPayload>();
  const skipped: SkippedAssetWarning[] = [];

  async function walk(value: unknown): Promise<unknown> {
    if (typeof value === 'string') {
      if (value.startsWith('data:image/')) {
        const compressed = await compressImageDataUrlIfNeeded(
          value,
          extractMimeTypeFromDataUrl(value)
        );
        const bytes = estimateDataUrlBytes(compressed.dataUrl);
        if (bytes > maxBytes) {
          const oversizedId = makeMediaAssetId(value);
          skipped.push({
            assetId: oversizedId,
            sizeBytes: bytes,
            reason: `Imagem incorporada (${(bytes / (1024 * 1024)).toFixed(
              2
            )} MB) excede o limite de sincronização (${(maxBytes / (1024 * 1024)).toFixed(1)} MB) e foi mantida apenas localmente.`,
          });
          // Omit oversized inline dataUrl from RTDB payload rather than bloating node
          return '';
        }
        const hash = stableRecordHash(compressed.dataUrl);
        const assetId = `media_${hash}`;
        if (!assetMap.has(assetId)) {
          assetMap.set(assetId, {
            id: assetId,
            projectId,
            kind: 'media',
            mimeType: compressed.mimeType,
            width: compressed.width,
            height: compressed.height,
            sizeBytes: bytes,
            dataUrl: compressed.dataUrl,
            hash,
            updatedAt: new Date().toISOString(),
          });
        }
        return `${CODEX_ASSET_URI_PREFIX}${assetId}`;
      }
      return value;
    }

    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) {
        out.push(await walk(item));
      }
      return out;
    }

    if (value && typeof value === 'object') {
      const src = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(src)) {
        if (v === undefined || k === 'blob') continue;
        out[k] = await walk(v);
      }
      return out;
    }

    return value;
  }

  const sanitizedRecord = (await walk(record)) as T;
  return {
    sanitizedRecord,
    assets: Array.from(assetMap.values()),
    skipped,
  };
}

/**
 * Recursively resolves `codex-asset://<assetId>` references inside a downloaded remote record
 * back into usable `data:image/...` URLs for local IndexedDB & UI rendering.
 */
export async function hydrateRecordMediaFromRemote<T>(
  record: T,
  fetchAssetDataUrl: (assetId: string) => Promise<string | null>
): Promise<T> {
  const localCache = new Map<string, string | null>();

  async function resolveUri(uri: string): Promise<string> {
    if (!uri.startsWith(CODEX_ASSET_URI_PREFIX)) return uri;
    const assetId = uri.slice(CODEX_ASSET_URI_PREFIX.length);
    if (!assetId) return uri;
    if (!localCache.has(assetId)) {
      const dataUrl = await fetchAssetDataUrl(assetId);
      localCache.set(assetId, dataUrl);
    }
    return localCache.get(assetId) || '';
  }

  async function walk(value: unknown): Promise<unknown> {
    if (typeof value === 'string') {
      if (value.startsWith(CODEX_ASSET_URI_PREFIX)) {
        return resolveUri(value);
      }
      return value;
    }
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) {
        out.push(await walk(item));
      }
      return out;
    }
    if (value && typeof value === 'object') {
      const src = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(src)) {
        out[k] = await walk(v);
      }
      return out;
    }
    return value;
  }

  return (await walk(record)) as T;
}
