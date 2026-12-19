import { AtlasVectorizeParams, AtlasVectorizeResult } from '../types/atlas';
import { runVectorizationPipeline } from '../utils/atlasVisionCore';

export interface VectorizeWorkerRequest {
  requestId: number;
  rgbaBuffer: ArrayBuffer;
  width: number;
  height: number;
  params: AtlasVectorizeParams;
  includePreviewMask: boolean;
}

export interface VectorizeWorkerResponse {
  requestId: number;
  result?: AtlasVectorizeResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<VectorizeWorkerRequest>) => {
  const { requestId, rgbaBuffer, width, height, params, includePreviewMask } = event.data;
  try {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const result = runVectorizationPipeline(rgba, width, height, params, includePreviewMask);
    const transfer: Transferable[] = [];
    if (result.previewMaskRgba) {
      transfer.push(result.previewMaskRgba.buffer);
    }
    const response: VectorizeWorkerResponse = { requestId, result };
    (self as unknown as Worker).postMessage(response, transfer);
  } catch (err: any) {
    const response: VectorizeWorkerResponse = {
      requestId,
      error: err?.message || 'Erro interno ao processar vetorização da imagem.',
    };
    (self as unknown as Worker).postMessage(response);
  }
};
