import {
  AtlasPoint,
  AtlasVectorizeCandidatePath,
  AtlasVectorizeCandidateRegion,
  AtlasVectorizeMode,
  AtlasVectorizeParams,
  AtlasVectorizeResult,
} from '../types/atlas';
import {
  clamp01,
  dedupeConsecutivePoints,
  polygonArea,
  simplifyDouglasPeucker,
  traceBinaryMaskContours,
} from './atlasGeometry';

export const REGION_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
  '#f97316',
  '#14b8a6',
];

export function getDefaultVectorizeParams(mode: AtlasVectorizeMode): AtlasVectorizeParams {
  switch (mode) {
    case 'geografico':
      return {
        mode: 'geografico',
        contrast: 22,
        brightness: 0,
        grayscale: true,
        invert: false,
        threshold: 145,
        adaptiveThreshold: true,
        adaptiveBias: 11,
        sensitivity: 55,
        noiseRemoval: 2,
        closeGaps: 2,
        minAreaPct: 0.12,
        maxRegions: 60,
        simplifyTolerance: 0.0032,
        detectRegions: true,
        detectPaths: true,
        closeFrameBorders: false,
      };
    case 'territorial':
      return {
        mode: 'territorial',
        contrast: 30,
        brightness: 0,
        grayscale: true,
        invert: false,
        threshold: 135,
        adaptiveThreshold: true,
        adaptiveBias: 9,
        sensitivity: 68,
        noiseRemoval: 1,
        closeGaps: 3,
        minAreaPct: 0.15,
        maxRegions: 80,
        simplifyTolerance: 0.0026,
        detectRegions: true,
        detectPaths: false,
        closeFrameBorders: true,
      };
    case 'personalizado':
    default:
      return {
        mode: 'personalizado',
        contrast: 20,
        brightness: 0,
        grayscale: true,
        invert: false,
        threshold: 140,
        adaptiveThreshold: true,
        adaptiveBias: 10,
        sensitivity: 60,
        noiseRemoval: 1,
        closeGaps: 2,
        minAreaPct: 0.12,
        maxRegions: 70,
        simplifyTolerance: 0.003,
        detectRegions: true,
        detectPaths: true,
        closeFrameBorders: false,
      };
  }
}

function buildGrayscaleBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  params: AtlasVectorizeParams
): Float32Array {
  const len = width * height;
  const gray = new Float32Array(len);
  const contrastFactor =
    (259 * (params.contrast + 255)) / (255 * (259 - Math.min(250, Math.max(-250, params.contrast))));
  const brightOffset = params.brightness * 1.25;

  for (let i = 0; i < len; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const a = rgba[p + 3];

    // Treat transparent background pixels as clean bright canvas
    let lum =
      a < 20
        ? 255
        : params.grayscale
        ? 0.299 * r + 0.587 * g + 0.114 * b
        : Math.max(r, g, b) * 0.5 + (0.299 * r + 0.587 * g + 0.114 * b) * 0.5;

    lum = contrastFactor * (lum - 128) + 128 + brightOffset;
    if (lum < 0) lum = 0;
    if (lum > 255) lum = 255;
    if (params.invert) lum = 255 - lum;
    gray[i] = lum;
  }
  return gray;
}

function boxBlur(src: Float32Array, width: number, height: number, passes: number): Float32Array {
  if (passes <= 0) return src;
  let curr: Float32Array = new Float32Array(src);
  let next: Float32Array = new Float32Array(src.length);

  for (let p = 0; p < passes; p++) {
    // Horizontal pass
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const xm1 = x > 0 ? x - 1 : x;
        const xp1 = x < width - 1 ? x + 1 : x;
        next[row + x] = (curr[row + xm1] + curr[row + x] + curr[row + xp1]) / 3;
      }
    }
    // Vertical pass
    for (let y = 0; y < height; y++) {
      const ym1 = (y > 0 ? y - 1 : y) * width;
      const y0 = y * width;
      const yp1 = (y < height - 1 ? y + 1 : y) * width;
      for (let x = 0; x < width; x++) {
        curr[y0 + x] = (next[ym1 + x] + next[y0 + x] + next[yp1 + x]) / 3;
      }
    }
  }
  return curr;
}

function computeOtsuThreshold(gray: Float32Array): number {
  const hist = new Int32Array(256);
  for (let i = 0; i < gray.length; i++) {
    const bin = Math.max(0, Math.min(255, Math.round(gray[i])));
    hist[bin]++;
  }

  let total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let bestT = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      bestT = t;
    }
  }
  return bestT;
}

function dilateMask(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return src;
  let curr = src;
  for (let r = 0; r < radius; r++) {
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      const up = (y > 0 ? y - 1 : y) * width;
      const down = (y < height - 1 ? y + 1 : y) * width;
      for (let x = 0; x < width; x++) {
        const xm1 = x > 0 ? x - 1 : x;
        const xp1 = x < width - 1 ? x + 1 : x;
        if (
          curr[row + x] ||
          curr[row + xm1] ||
          curr[row + xp1] ||
          curr[up + x] ||
          curr[down + x] ||
          curr[up + xm1] ||
          curr[up + xp1] ||
          curr[down + xm1] ||
          curr[down + xp1]
        ) {
          out[row + x] = 1;
        }
      }
    }
    curr = out;
  }
  return curr;
}

function erodeMask(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return src;
  let curr = src;
  for (let r = 0; r < radius; r++) {
    const out = new Uint8Array(width * height);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      const up = (y - 1) * width;
      const down = (y + 1) * width;
      for (let x = 1; x < width - 1; x++) {
        if (
          curr[row + x] &&
          curr[row + x - 1] &&
          curr[row + x + 1] &&
          curr[up + x] &&
          curr[down + x]
        ) {
          out[row + x] = 1;
        }
      }
    }
    curr = out;
  }
  return curr;
}

function computeSobelAndThresholdWalls(
  gray: Float32Array,
  width: number,
  height: number,
  params: AtlasVectorizeParams
): { wallMask: Uint8Array; sobelMag: Float32Array; darkMask: Uint8Array } {
  const len = width * height;
  const sobelMag = new Float32Array(len);

  // Integral image for fast O(1) local window adaptive mean
  const win = Math.max(7, Math.round(Math.min(width, height) * 0.035) | 1);
  const halfWin = Math.floor(win / 2);
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * width;
    const intRow = y * (width + 1);
    const prevIntRow = (y - 1) * (width + 1);
    for (let x = 1; x <= width; x++) {
      rowSum += gray[srcRow + x - 1];
      integral[intRow + x] = integral[prevIntRow + x] + rowSum;
    }
  }

  // Edge sensitivity mapping: high sensitivity => lower gradient threshold
  const gradCutoff = Math.max(18, 175 - params.sensitivity * 1.45);
  const otsu = computeOtsuThreshold(gray);
  const effectiveThreshold =
    params.threshold > 0 ? params.threshold * 0.7 + otsu * 0.3 : otsu;

  const wallMask = new Uint8Array(len);
  const darkMask = new Uint8Array(len);

  for (let y = 1; y < height - 1; y++) {
    const y0 = Math.max(0, y - halfWin);
    const y1 = Math.min(height - 1, y + halfWin);
    const row = y * width;
    const up = (y - 1) * width;
    const down = (y + 1) * width;

    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;

      // Sobel gradient
      const gx =
        -gray[up + x - 1] +
        gray[up + x + 1] -
        2 * gray[row + x - 1] +
        2 * gray[row + x + 1] -
        gray[down + x - 1] +
        gray[down + x + 1];

      const gy =
        -gray[up + x - 1] -
        2 * gray[up + x] -
        gray[up + x + 1] +
        gray[down + x - 1] +
        2 * gray[down + x] +
        gray[down + x + 1];

      const mag = Math.sqrt(gx * gx + gy * gy) * 0.35;
      sobelMag[idx] = mag;

      // Local mean
      const x0 = Math.max(0, x - halfWin);
      const x1 = Math.min(width - 1, x + halfWin);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
        integral[y0 * (width + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0];
      const localMean = sum / area;

      const isLocallyDarkLine = gray[idx] < localMean - params.adaptiveBias;
      const isGloballyDark = gray[idx] < effectiveThreshold;

      if (isGloballyDark) {
        darkMask[idx] = 1;
      }

      if (params.adaptiveThreshold) {
        if (isLocallyDarkLine || mag > gradCutoff) {
          wallMask[idx] = 1;
        }
      } else {
        if (isGloballyDark || mag > gradCutoff) {
          wallMask[idx] = 1;
        }
      }
    }
  }

  return { wallMask, sobelMag, darkMask };
}

function removeTinySpeckles(mask: Uint8Array, width: number, height: number, minPixels: number): Uint8Array {
  if (minPixels <= 1) return mask;
  const out = new Uint8Array(mask);
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);

  for (let i = 0; i < width * height; i++) {
    if (out[i] !== 1 || visited[i]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0 && out[idx - 1] === 1 && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (x < width - 1 && out[idx + 1] === 1 && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && out[idx - width] === 1 && !visited[idx - width]) {
        visited[idx - width] = 1;
        queue[tail++] = idx - width;
      }
      if (y < height - 1 && out[idx + width] === 1 && !visited[idx + width]) {
        visited[idx + width] = 1;
        queue[tail++] = idx + width;
      }
    }

    if (tail < minPixels) {
      for (let k = 0; k < tail; k++) {
        out[queue[k]] = 0;
      }
    }
  }
  return out;
}

function extractFloodFillRegions(
  wallMask: Uint8Array,
  sobelMag: Float32Array,
  width: number,
  height: number,
  params: AtlasVectorizeParams
): {
  candidates: AtlasVectorizeCandidateRegion[];
  labelMap: Int32Array;
} {
  const len = width * height;
  const labelMap = new Int32Array(len); // 0 = wall/unvisited, >0 = component id
  const queue = new Int32Array(len);

  interface CompInfo {
    id: number;
    pixelCount: number;
    touchesBorder: boolean;
    borderPerimeterHits: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    edgeStrengthSum: number;
    edgeCount: number;
  }

  const comps: CompInfo[] = [];
  let nextId = 1;

  for (let i = 0; i < len; i++) {
    if (wallMask[i] !== 0 || labelMap[i] !== 0) continue;

    const compId = nextId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labelMap[i] = compId;

    let touchesBorder = false;
    let borderPerimeterHits = 0;
    let minX = width,
      minY = height,
      maxX = 0,
      maxY = 0;
    let edgeStrengthSum = 0;
    let edgeCount = 0;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        touchesBorder = true;
        borderPerimeterHits++;
      }

      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x < width - 1 ? idx + 1 : -1,
        y > 0 ? idx - width : -1,
        y < height - 1 ? idx + width : -1,
      ];

      for (let n = 0; n < 4; n++) {
        const nIdx = neighbors[n];
        if (nIdx < 0) continue;
        if (wallMask[nIdx] === 1) {
          edgeStrengthSum += sobelMag[nIdx];
          edgeCount++;
        } else if (labelMap[nIdx] === 0) {
          labelMap[nIdx] = compId;
          queue[tail++] = nIdx;
        }
      }
    }

    comps.push({
      id: compId,
      pixelCount: tail,
      touchesBorder,
      borderPerimeterHits,
      minX,
      minY,
      maxX,
      maxY,
      edgeStrengthSum,
      edgeCount,
    });
  }

  const totalPixels = width * height;
  const minAreaPixels = Math.max(24, Math.floor((params.minAreaPct / 100) * totalPixels));
  const perimeterTotal = (width + height) * 2;

  const validComps = comps.filter((c) => {
    if (c.pixelCount < minAreaPixels) return false;
    const areaRatio = c.pixelCount / totalPixels;
    // Exclude global blank canvas background (>78% area or touching >45% of outer frame unless small sector)
    if (areaRatio > 0.78) return false;
    if (!params.closeFrameBorders && c.touchesBorder) {
      return false;
    }
    if (params.closeFrameBorders && c.touchesBorder) {
      if (c.borderPerimeterHits / perimeterTotal > 0.42 && areaRatio > 0.35) {
        return false;
      }
    }
    return true;
  });

  // Sort largest first, cap at maxRegions
  validComps.sort((a, b) => b.pixelCount - a.pixelCount);
  const selectedComps = validComps.slice(0, params.maxRegions);

  const candidates: AtlasVectorizeCandidateRegion[] = [];
  const compMask = new Uint8Array(len);

  for (let cIdx = 0; cIdx < selectedComps.length; cIdx++) {
    const comp = selectedComps[cIdx];
    // Build isolated mask for comp (padded inside bbox + 2px margin for speed!)
    const bx0 = Math.max(0, comp.minX - 2);
    const by0 = Math.max(0, comp.minY - 2);
    const bx1 = Math.min(width - 1, comp.maxX + 2);
    const by1 = Math.min(height - 1, comp.maxY + 2);
    const bw = bx1 - bx0 + 1;
    const bh = by1 - by0 + 1;

    const subMask = new Uint8Array(bw * bh);
    for (let y = comp.minY; y <= comp.maxY; y++) {
      const sy = (y - by0) * bw;
      const gy = y * width;
      for (let x = comp.minX; x <= comp.maxX; x++) {
        if (labelMap[gy + x] === comp.id) {
          subMask[sy + (x - bx0)] = 1;
        }
      }
    }

    // Dilate 1px so adjacent territories share border centerline cleanly
    const expanded = dilateMask(subMask, bw, bh, 1);
    const contours = traceBinaryMaskContours(expanded, bw, bh, 10);
    if (contours.length === 0) continue;

    // Pick outer contour (longest)
    let outer = contours[0];
    for (const c of contours) {
      if (c.length > outer.length) outer = c;
    }

    const normRaw: AtlasPoint[] = outer.map((pt) => ({
      x: clamp01((bx0 + pt.x + 0.5) / width),
      y: clamp01((by0 + pt.y + 0.5) / height),
    }));

    const simplified = dedupeConsecutivePoints(
      simplifyDouglasPeucker(normRaw, params.simplifyTolerance, true)
    );
    if (simplified.length < 3) continue;

    const areaPct = (polygonArea(simplified) * 100);
    if (areaPct < params.minAreaPct * 0.5) continue;

    const avgEdge = comp.edgeCount > 0 ? comp.edgeStrengthSum / comp.edgeCount : 0;
    const edgeScore = Math.min(1, avgEdge / 65);
    const borderPenalty = comp.touchesBorder ? 0.14 : 0;
    const confidence = Math.max(
      0.28,
      Math.min(0.98, Number((0.45 + edgeScore * 0.48 - borderPenalty).toFixed(2)))
    );

    const color = REGION_PALETTE[candidates.length % REGION_PALETTE.length];
    candidates.push({
      tempId: `vec_reg_${cIdx + 1}`,
      suggestedName:
        params.mode === 'geografico'
          ? `Formação ${candidates.length + 1}`
          : `Território ${candidates.length + 1}`,
      points: simplified,
      areaPct: Number(areaPct.toFixed(2)),
      confidence,
      accepted: confidence >= 0.42,
      suggestedColor: color,
    });
  }

  void compMask;
  return { candidates, labelMap };
}

function extractBoundaryPaths(
  wallMask: Uint8Array,
  width: number,
  height: number,
  params: AtlasVectorizeParams
): AtlasVectorizeCandidatePath[] {
  // Trace contours directly on wallMask to capture open/closed coastlines or borders
  const contours = traceBinaryMaskContours(wallMask, width, height, 18);
  const paths: AtlasVectorizeCandidatePath[] = [];

  contours.sort((a, b) => b.length - a.length);
  const maxPaths = Math.min(35, params.maxRegions);

  for (let i = 0; i < contours.length && paths.length < maxPaths; i++) {
    const raw = contours[i];
    const norm = raw.map((pt) => ({
      x: clamp01((pt.x + 0.5) / width),
      y: clamp01((pt.y + 0.5) / height),
    }));

    // Check if loop spans meaningful bounding extent
    let minX = 1,
      maxX = 0,
      minY = 1,
      maxY = 0;
    for (const p of norm) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (Math.hypot(maxX - minX, maxY - minY) < 0.04) continue;

    const simplified = dedupeConsecutivePoints(
      simplifyDouglasPeucker(norm, params.simplifyTolerance * 1.15, true)
    );
    if (simplified.length < 3) continue;

    paths.push({
      tempId: `vec_path_${paths.length + 1}`,
      suggestedName: `Contorno ${paths.length + 1}`,
      points: simplified,
      closed: true,
      confidence: 0.72,
      accepted: true,
    });
  }

  return paths;
}

export function runVectorizationPipeline(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  params: AtlasVectorizeParams,
  includePreviewMask: boolean = true
): AtlasVectorizeResult {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const warnings: string[] = [];

  if (width < 8 || height < 8 || rgba.length < width * height * 4) {
    return {
      width,
      height,
      regions: [],
      paths: [],
      warnings: ['Imagem inválida ou com dimensões insuficientes para processamento vetorial.'],
      processingMs: 0,
    };
  }

  // 1. Grayscale + contrast/brightness
  const gray = buildGrayscaleBuffer(rgba, width, height, params);

  // 2. Noise smoothing
  const smoothed = boxBlur(gray, width, height, params.noiseRemoval);

  // 3. Adaptive + Sobel boundary wall mask
  const { wallMask: rawWall, sobelMag, darkMask } = computeSobelAndThresholdWalls(
    smoothed,
    width,
    height,
    params
  );

  // Clean tiny noise dots before morphological closing
  const cleanedWall = removeTinySpeckles(
    rawWall,
    width,
    height,
    Math.max(4, params.noiseRemoval * 8)
  );

  // 4. Close gaps / broken lines via morphological closing
  let closedWall = cleanedWall;
  if (params.closeGaps > 0) {
    const dilated = dilateMask(cleanedWall, width, height, params.closeGaps);
    const erodePasses = Math.max(0, params.closeGaps - 1);
    closedWall = erodePasses > 0 ? erodeMask(dilated, width, height, erodePasses) : dilated;
  }

  // Optional virtual frame closure for border-reaching territories
  if (params.closeFrameBorders) {
    for (let x = 0; x < width; x++) {
      closedWall[x] = 1;
      closedWall[(height - 1) * width + x] = 1;
    }
    for (let y = 0; y < height; y++) {
      closedWall[y * width] = 1;
      closedWall[y * width + width - 1] = 1;
    }
  }

  // 5. Segmentation into candidate closed regions
  let regions: AtlasVectorizeCandidateRegion[] = [];
  let labelMap = new Int32Array(width * height);

  if (params.detectRegions) {
    const floodRes = extractFloodFillRegions(closedWall, sobelMag, width, height, params);
    regions = floodRes.candidates;
    labelMap = floodRes.labelMap;

    // Fallback for geographic solid-filled silhouettes (when user imports filled continents on flat sea with no interior enclosure)
    if (regions.length === 0 && params.mode === 'geografico') {
      const solidCleaned = removeTinySpeckles(darkMask, width, height, 40);
      const contours = traceBinaryMaskContours(solidCleaned, width, height, 12);
      for (let i = 0; i < contours.length && regions.length < params.maxRegions; i++) {
        const norm = contours[i].map((pt) => ({
          x: clamp01((pt.x + 0.5) / width),
          y: clamp01((pt.y + 0.5) / height),
        }));
        const simplified = dedupeConsecutivePoints(
          simplifyDouglasPeucker(norm, params.simplifyTolerance, true)
        );
        if (simplified.length < 3) continue;
        const areaPct = polygonArea(simplified) * 100;
        if (areaPct < params.minAreaPct || areaPct > 78) continue;
        regions.push({
          tempId: `vec_geo_${regions.length + 1}`,
          suggestedName: `Massa Territorial ${regions.length + 1}`,
          points: simplified,
          areaPct: Number(areaPct.toFixed(2)),
          confidence: 0.62,
          accepted: true,
          suggestedColor: REGION_PALETTE[regions.length % REGION_PALETTE.length],
        });
      }
      if (regions.length > 0) {
        warnings.push(
          'Contornos fechados por contraste de silhueta. Revise os polígonos e ajuste a tolerância se necessário.'
        );
      }
    }
  }

  // 6. Optional independent boundary paths
  let paths: AtlasVectorizeCandidatePath[] = [];
  if (params.detectPaths) {
    paths = extractBoundaryPaths(closedWall, width, height, params);
  }

  if (regions.length === 0 && paths.length === 0) {
    warnings.push(
      'Nenhuma região fechada ou contorno nítido foi detectado com os ajustes atuais. Experimente aumentar "Fechar lacunas", reduzir "Área mínima" ou ajustar o Limiar.'
    );
  } else if (regions.some((r) => r.confidence < 0.55)) {
    warnings.push(
      'Algumas áreas possuem baixa confiança devido a linhas abertas, sombras ou textura de fundo. Revise na lista antes de aplicar.'
    );
  }

  let previewMaskRgba: Uint8ClampedArray | undefined;
  if (includePreviewMask) {
    previewMaskRgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      if (closedWall[i] === 1) {
        previewMaskRgba[o] = 56;
        previewMaskRgba[o + 1] = 189;
        previewMaskRgba[o + 2] = 248;
        previewMaskRgba[o + 3] = 210;
      } else if (labelMap[i] > 0) {
        const hueIdx = labelMap[i] % 6;
        const colors = [
          [59, 130, 246],
          [16, 185, 129],
          [245, 158, 11],
          [168, 85, 247],
          [236, 72, 153],
          [20, 184, 166],
        ];
        const rgb = colors[hueIdx];
        previewMaskRgba[o] = rgb[0];
        previewMaskRgba[o + 1] = rgb[1];
        previewMaskRgba[o + 2] = rgb[2];
        previewMaskRgba[o + 3] = 75;
      } else {
        previewMaskRgba[o + 3] = 0;
      }
    }
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    width,
    height,
    regions,
    paths,
    warnings,
    previewMaskRgba,
    processingMs: Math.max(1, Math.round(endedAt - startedAt)),
  };
}
