import { AtlasVectorizeParams, AtlasVectorizeResult } from '../types/atlas';
import type { VectorizeWorkerRequest, VectorizeWorkerResponse } from '../workers/atlasVectorize.worker';

export class AtlasVectorizeSession {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<
    number,
    { resolve: (res: AtlasVectorizeResult) => void; reject: (err: Error) => void }
  >();

  private async ensureWorker(): Promise<Worker | null> {
    if (this.worker) return this.worker;
    try {
      // Dynamic on-demand worker import (inlined by Vite for 100% offline/singlefile support)
      const WorkerMod = await import('../workers/atlasVectorize.worker?worker&inline');
      const WorkerCtor = WorkerMod.default;
      const w = new WorkerCtor();
      w.onmessage = (event: MessageEvent<VectorizeWorkerResponse>) => {
        const { requestId, result, error } = event.data;
        const entry = this.pending.get(requestId);
        if (!entry) return;
        this.pending.delete(requestId);
        if (error || !result) {
          entry.reject(new Error(error || 'Falha desconhecida na vetorização.'));
        } else {
          entry.resolve(result);
        }
      };
      w.onerror = (err) => {
        const message = err?.message || 'Erro no worker de vetorização.';
        for (const entry of this.pending.values()) {
          entry.reject(new Error(message));
        }
        this.pending.clear();
      };
      this.worker = w;
      return w;
    } catch {
      return null;
    }
  }

  async processImageData(
    imageData: ImageData,
    params: AtlasVectorizeParams,
    includePreviewMask: boolean = true
  ): Promise<AtlasVectorizeResult> {
    const worker = await this.ensureWorker();
    if (!worker) {
      // Graceful fallback if Worker blocked in restricted environment
      const { runVectorizationPipeline } = await import('../utils/atlasVisionCore');
      return runVectorizationPipeline(
        imageData.data,
        imageData.width,
        imageData.height,
        params,
        includePreviewMask
      );
    }

    const requestId = this.nextRequestId++;
    // Clone buffer so caller's ImageData stays reusable
    const copy = new Uint8ClampedArray(imageData.data);
    const payload: VectorizeWorkerRequest = {
      requestId,
      rgbaBuffer: copy.buffer,
      width: imageData.width,
      height: imageData.height,
      params,
      includePreviewMask,
    };

    return new Promise<AtlasVectorizeResult>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      worker.postMessage(payload, [copy.buffer]);
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const entry of this.pending.values()) {
      entry.reject(new Error('Processamento cancelado pelo usuário.'));
    }
    this.pending.clear();
  }
}

export async function extractImageDataScaled(
  sourceUrl: string,
  maxDimension: number = 1100
): Promise<{ imageData: ImageData; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        if (!naturalW || !naturalH) {
          reject(new Error('Dimensões inválidas na imagem de referência.'));
          return;
        }
        const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
        const targetW = Math.max(16, Math.round(naturalW * scale));
        const targetH = Math.max(16, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          reject(new Error('Contexto 2D indisponível neste navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const imageData = ctx.getImageData(0, 0, targetW, targetH);
        resolve({ imageData, width: targetW, height: targetH });
      } catch (err: any) {
        reject(new Error(err?.message || 'Não foi possível ler os pixels da imagem.'));
      }
    };
    img.onerror = () => {
      reject(new Error('Falha ao carregar imagem para vetorização.'));
    };
    img.src = sourceUrl;
  });
}

export function previewMaskToDataUrl(
  maskRgba: Uint8ClampedArray,
  width: number,
  height: number
): string | null {
  if (typeof document === 'undefined' || !maskRgba || maskRgba.length === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = new ImageData(new Uint8ClampedArray(maskRgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}
