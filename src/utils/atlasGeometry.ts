import { AtlasPoint } from '../types/atlas';

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function clampPoint01(p: AtlasPoint): AtlasPoint {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}

export function polygonSignedArea(points: AtlasPoint[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function polygonArea(points: AtlasPoint[]): number {
  return Math.abs(polygonSignedArea(points));
}

export function polygonCentroid(points: AtlasPoint[]): AtlasPoint {
  if (points.length === 0) return { x: 0.5, y: 0.5 };
  if (points.length < 3) {
    const sx = points.reduce((acc, p) => acc + p.x, 0) / points.length;
    const sy = points.reduce((acc, p) => acc + p.y, 0) / points.length;
    return { x: sx, y: sy };
  }

  let cx = 0;
  let cy = 0;
  let signedArea6 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    signedArea6 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }

  if (Math.abs(signedArea6) < 1e-9) {
    const sx = points.reduce((acc, p) => acc + p.x, 0) / points.length;
    const sy = points.reduce((acc, p) => acc + p.y, 0) / points.length;
    return { x: sx, y: sy };
  }

  const candidate = { x: cx / (3 * signedArea6), y: cy / (3 * signedArea6) };
  if (pointInPolygon(candidate, points)) {
    return candidate;
  }

  // Fallback for strongly concave crescent polygons: sample bbox grid for deepest interior point
  let minX = 1,
    minY = 1,
    maxX = 0,
    maxY = 0;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  let best = candidate;
  let bestDist = -1;
  const steps = 9;
  for (let iy = 1; iy < steps; iy++) {
    for (let ix = 1; ix < steps; ix++) {
      const test = {
        x: minX + ((maxX - minX) * ix) / steps,
        y: minY + ((maxY - minY) * iy) / steps,
      };
      if (pointInPolygon(test, points)) {
        const d = distanceToPolygonBoundary(test, points);
        if (d > bestDist) {
          bestDist = d;
          best = test;
        }
      }
    }
  }
  return best;
}

export function pointInPolygon(pt: AtlasPoint, polygon: AtlasPoint[], holes?: AtlasPoint[][]): boolean {
  if (polygon.length < 3) return false;
  if (!rayCastContains(pt, polygon)) return false;
  if (holes && holes.length > 0) {
    for (const h of holes) {
      if (h.length >= 3 && rayCastContains(pt, h)) return false;
    }
  }
  return true;
}

function rayCastContains(pt: AtlasPoint, ring: AtlasPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x,
      yi = ring[i].y;
    const xj = ring[j].x,
      yj = ring[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distancePointToSegment(p: AtlasPoint, a: AtlasPoint, b: AtlasPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function distanceToPolygonBoundary(pt: AtlasPoint, ring: AtlasPoint[]): number {
  if (ring.length === 0) return Infinity;
  let minD = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = distancePointToSegment(pt, ring[i], ring[(i + 1) % ring.length]);
    if (d < minD) minD = d;
  }
  return minD;
}

export function findClosestEdgeIndex(
  pt: AtlasPoint,
  points: AtlasPoint[],
  closed: boolean = true
): { index: number; distance: number; projected: AtlasPoint } {
  if (points.length < 2) {
    return { index: points.length, distance: Infinity, projected: pt };
  }
  let bestIdx = 1;
  let bestDist = Infinity;
  let bestProj = pt;
  const count = closed ? points.length : points.length - 1;

  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq <= 1e-12
        ? 0
        : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
    const proj = { x: a.x + t * dx, y: a.y + t * dy };
    const dist = Math.hypot(pt.x - proj.x, pt.y - proj.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i + 1;
      bestProj = proj;
    }
  }
  return { index: bestIdx, distance: bestDist, projected: bestProj };
}

export function simplifyDouglasPeucker(
  points: AtlasPoint[],
  tolerance: number,
  closed: boolean = false
): AtlasPoint[] {
  if (points.length <= 3 || tolerance <= 0) return points.slice();

  if (closed) {
    // Split ring at two farthest points so closure seam doesn't distort
    let splitA = 0;
    let splitB = Math.floor(points.length / 2);
    let maxD = -1;
    const step = Math.max(1, Math.floor(points.length / 24));
    for (let i = 0; i < points.length; i += step) {
      for (let j = i + 1; j < points.length; j += step) {
        const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
        if (d > maxD) {
          maxD = d;
          splitA = i;
          splitB = j;
        }
      }
    }
    if (splitA > splitB) {
      const tmp = splitA;
      splitA = splitB;
      splitB = tmp;
    }
    const arc1 = points.slice(splitA, splitB + 1);
    const arc2 = [...points.slice(splitB), ...points.slice(0, splitA + 1)];
    const s1 = simplifyOpenDP(arc1, tolerance);
    const s2 = simplifyOpenDP(arc2, tolerance);
    const merged = [...s1.slice(0, -1), ...s2.slice(0, -1)];
    return merged.length >= 3 ? merged : points.slice(0, Math.min(points.length, 4));
  }

  return simplifyOpenDP(points, tolerance);
}

function simplifyOpenDP(points: AtlasPoint[], tolerance: number): AtlasPoint[] {
  if (points.length <= 2) return points.slice();
  let maxDist = -1;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = distancePointToSegment(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > tolerance) {
    const left = simplifyOpenDP(points.slice(0, maxIdx + 1), tolerance);
    const right = simplifyOpenDP(points.slice(maxIdx), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function polygonToSvgPoints(points: AtlasPoint[], width: number, height: number): string {
  return points.map((p) => `${(p.x * width).toFixed(2)},${(p.y * height).toFixed(2)}`).join(' ');
}

export function pointsToSvgPath(
  points: AtlasPoint[],
  width: number,
  height: number,
  closed: boolean = true,
  holes?: AtlasPoint[][]
): string {
  if (points.length === 0) return '';
  const ringToPath = (ring: AtlasPoint[], closeRing: boolean) => {
    const cmds = ring.map(
      (p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * width).toFixed(2)} ${(p.y * height).toFixed(2)}`
    );
    if (closeRing && ring.length >= 3) cmds.push('Z');
    return cmds.join(' ');
  };

  const parts = [ringToPath(points, closed)];
  if (closed && holes && holes.length > 0) {
    for (const h of holes) {
      if (h.length >= 3) {
        parts.push(ringToPath(h, true));
      }
    }
  }
  return parts.join(' ');
}

function segmentIntersection(
  p1: AtlasPoint,
  p2: AtlasPoint,
  p3: AtlasPoint,
  p4: AtlasPoint
): { point: AtlasPoint; tA: number; tB: number } | null {
  const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
  if (Math.abs(denom) < 1e-10) return null;
  const tA = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
  const tB = -((p1.x - p2.x) * (p1.y - p3.y) - (p1.y - p2.y) * (p1.x - p3.x)) / denom;
  if (tA >= -1e-5 && tA <= 1 + 1e-5 && tB >= -1e-5 && tB <= 1 + 1e-5) {
    const clampedTA = Math.max(0, Math.min(1, tA));
    return {
      point: {
        x: p1.x + clampedTA * (p2.x - p1.x),
        y: p1.y + clampedTA * (p2.y - p1.y),
      },
      tA: clampedTA,
      tB: Math.max(0, Math.min(1, tB)),
    };
  }
  return null;
}

/**
 * Splits a polygon along a user-drawn polyline that crosses its boundary at least twice.
 * Returns an array of valid closed polygons (2+ polygons on success, or null if cut didn't cross cleanly).
 */
export function splitPolygonByPolyline(
  polygon: AtlasPoint[],
  cutLine: AtlasPoint[]
): AtlasPoint[][] | null {
  if (polygon.length < 3 || cutLine.length < 2) return null;

  interface CutHit {
    point: AtlasPoint;
    edgeIndex: number;
    edgeT: number;
    cutSegmentIndex: number;
    cutT: number;
    cutProgress: number;
  }

  const hits: CutHit[] = [];
  for (let c = 0; c < cutLine.length - 1; c++) {
    const c1 = cutLine[c];
    const c2 = cutLine[c + 1];
    for (let e = 0; e < polygon.length; e++) {
      const e1 = polygon[e];
      const e2 = polygon[(e + 1) % polygon.length];
      const inter = segmentIntersection(e1, e2, c1, c2);
      if (inter) {
        const duplicate = hits.some(
          (h) => Math.hypot(h.point.x - inter.point.x, h.point.y - inter.point.y) < 1e-4
        );
        if (!duplicate) {
          hits.push({
            point: inter.point,
            edgeIndex: e,
            edgeT: inter.tA,
            cutSegmentIndex: c,
            cutT: inter.tB,
            cutProgress: c + inter.tB,
          });
        }
      }
    }
  }

  if (hits.length < 2) return null;

  hits.sort((a, b) => a.cutProgress - b.cutProgress);

  // Pair intersections where cut enters and exits the polygon
  // Check midpoint between hit[0] and hit[1]; if multiple chords exist, split iteratively!
  let currentPolys: AtlasPoint[][] = [polygon];

  // Extract valid interior chords from cutLine
  const chords: AtlasPoint[][] = [];
  for (let i = 0; i < hits.length - 1; i++) {
    const hStart = hits[i];
    const hEnd = hits[i + 1];
    const chordPts: AtlasPoint[] = [hStart.point];
    for (let c = hStart.cutSegmentIndex + 1; c <= hEnd.cutSegmentIndex; c++) {
      chordPts.push(cutLine[c]);
    }
    chordPts.push(hEnd.point);

    // Midpoint test: is the chord inside the original polygon?
    const mid =
      chordPts.length === 2
        ? {
            x: (chordPts[0].x + chordPts[1].x) * 0.5,
            y: (chordPts[0].y + chordPts[1].y) * 0.5,
          }
        : chordPts[Math.floor(chordPts.length / 2)];
    if (pointInPolygon(mid, polygon)) {
      chords.push(chordPts);
    }
  }

  if (chords.length === 0) return null;

  for (const chord of chords) {
    const nextPolys: AtlasPoint[][] = [];
    for (const target of currentPolys) {
      const splitRes = splitSinglePolygonByChord(target, chord);
      if (splitRes) {
        nextPolys.push(...splitRes);
      } else {
        nextPolys.push(target);
      }
    }
    currentPolys = nextPolys;
  }

  const valid = currentPolys.filter((p) => p.length >= 3 && polygonArea(p) > 1e-6);
  return valid.length >= 2 ? valid : null;
}

function splitSinglePolygonByChord(
  polygon: AtlasPoint[],
  chord: AtlasPoint[]
): [AtlasPoint[], AtlasPoint[]] | null {
  if (polygon.length < 3 || chord.length < 2) return null;

  // Locate exact boundary attachments for chord[0] and chord[last]
  const startPt = chord[0];
  const endPt = chord[chord.length - 1];

  const findEdgeAttachment = (pt: AtlasPoint) => {
    let bestEdge = 0;
    let bestT = 0;
    let bestD = Infinity;
    for (let e = 0; e < polygon.length; e++) {
      const a = polygon[e];
      const b = polygon[(e + 1) % polygon.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq <= 1e-12 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
      const d = Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
      if (d < bestD) {
        bestD = d;
        bestEdge = e;
        bestT = t;
      }
    }
    return { edgeIndex: bestEdge, t: bestT, dist: bestD };
  };

  const att1 = findEdgeAttachment(startPt);
  const att2 = findEdgeAttachment(endPt);

  if (att1.dist > 0.025 || att2.dist > 0.025) return null;
  if (att1.edgeIndex === att2.edgeIndex && Math.abs(att1.t - att2.t) < 1e-4) return null;

  // Build ring with inserted attachment vertices
  interface RingNode {
    pt: AtlasPoint;
    tag?: 'start' | 'end';
  }

  const ring: RingNode[] = [];
  for (let e = 0; e < polygon.length; e++) {
    ring.push({ pt: polygon[e] });
    const inserts: Array<{ t: number; node: RingNode }> = [];
    if (att1.edgeIndex === e && att1.t > 1e-5 && att1.t < 1 - 1e-5) {
      inserts.push({ t: att1.t, node: { pt: startPt, tag: 'start' } });
    } else if (att1.edgeIndex === e && att1.t <= 1e-5) {
      ring[ring.length - 1].tag = 'start';
    }
    if (att2.edgeIndex === e && att2.t > 1e-5 && att2.t < 1 - 1e-5) {
      inserts.push({ t: att2.t, node: { pt: endPt, tag: 'end' } });
    } else if (att2.edgeIndex === e && att2.t <= 1e-5) {
      ring[ring.length - 1].tag = 'end';
    }
    if (att1.edgeIndex === e && att1.t >= 1 - 1e-5) {
      inserts.push({ t: 1, node: { pt: polygon[(e + 1) % polygon.length], tag: 'start' } });
    }
    if (att2.edgeIndex === e && att2.t >= 1 - 1e-5) {
      inserts.push({ t: 1, node: { pt: polygon[(e + 1) % polygon.length], tag: 'end' } });
    }
    inserts.sort((a, b) => a.t - b.t);
    for (const ins of inserts) {
      ring.push(ins.node);
    }
  }

  const idxStart = ring.findIndex((n) => n.tag === 'start');
  const idxEnd = ring.findIndex((n) => n.tag === 'end');
  if (idxStart < 0 || idxEnd < 0 || idxStart === idxEnd) return null;

  const interiorChord = chord.slice(1, -1);

  // Poly 1: walk from idxStart forward around ring to idxEnd, then return along reversed chord
  const poly1: AtlasPoint[] = [];
  let cursor = idxStart;
  let guard = 0;
  while (guard++ <= ring.length + 2) {
    poly1.push(ring[cursor].pt);
    if (cursor === idxEnd) break;
    cursor = (cursor + 1) % ring.length;
  }
  for (let i = interiorChord.length - 1; i >= 0; i--) {
    poly1.push(interiorChord[i]);
  }

  // Poly 2: walk from idxEnd forward around ring to idxStart, then follow chord forward
  const poly2: AtlasPoint[] = [];
  cursor = idxEnd;
  guard = 0;
  while (guard++ <= ring.length + 2) {
    poly2.push(ring[cursor].pt);
    if (cursor === idxStart) break;
    cursor = (cursor + 1) % ring.length;
  }
  for (let i = 0; i < interiorChord.length; i++) {
    poly2.push(interiorChord[i]);
  }

  const clean1 = dedupeConsecutivePoints(poly1);
  const clean2 = dedupeConsecutivePoints(poly2);
  if (clean1.length < 3 || clean2.length < 3) return null;
  if (polygonArea(clean1) < 1e-6 || polygonArea(clean2) < 1e-6) return null;

  return [clean1, clean2];
}

export function dedupeConsecutivePoints(points: AtlasPoint[], eps = 1e-5): AtlasPoint[] {
  const out: AtlasPoint[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push({ x: clamp01(p.x), y: clamp01(p.y) });
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) <= eps) {
      out.pop();
    }
  }
  return out;
}

/**
 * Merges 2+ polygons cleanly using a local high-resolution boolean rasterization + boundary trace
 * followed by Douglas-Peucker simplification. This handles shared edges, minor gaps from manual
 * vertex editing, overlapping shapes, and arbitrary concavities reliably without self-intersections.
 */
export function mergePolygons(polygons: AtlasPoint[][]): AtlasPoint[] | null {
  const valid = polygons.filter((p) => p.length >= 3);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0].slice();

  let minX = 1,
    minY = 1,
    maxX = 0,
    maxY = 0;
  for (const poly of valid) {
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const GRID = 260;
  const pad = 4;
  const W = GRID + pad * 2;
  const H = GRID + pad * 2;
  const mask = new Uint8Array(W * H);

  for (let py = pad; py < H - pad; py++) {
    const ny = minY + ((py - pad + 0.5) / GRID) * spanY;
    for (let px = pad; px < W - pad; px++) {
      const nx = minX + ((px - pad + 0.5) / GRID) * spanX;
      const test = { x: nx, y: ny };
      for (let k = 0; k < valid.length; k++) {
        if (rayCastContains(test, valid[k])) {
          mask[py * W + px] = 1;
          break;
        }
      }
    }
  }

  // Light 1px morphological closing so micro-seams between adjacent territories fuse cleanly
  const dilated = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      if (
        mask[idx] ||
        mask[idx - 1] ||
        mask[idx + 1] ||
        mask[idx - W] ||
        mask[idx + W]
      ) {
        dilated[idx] = 1;
      }
    }
  }
  const closed = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      if (
        dilated[idx] &&
        dilated[idx - 1] &&
        dilated[idx + 1] &&
        dilated[idx - W] &&
        dilated[idx + W]
      ) {
        closed[idx] = 1;
      }
    }
  }

  const contours = traceBinaryMaskContours(closed, W, H, 16);
  if (contours.length === 0) return null;

  // Select largest contour (union boundary)
  let largest = contours[0];
  let largestLen = contours[0].length;
  for (const c of contours) {
    if (c.length > largestLen) {
      largest = c;
      largestLen = c.length;
    }
  }

  const normalized: AtlasPoint[] = largest.map((pt) => ({
    x: clamp01(minX + ((pt.x - pad + 0.5) / GRID) * spanX),
    y: clamp01(minY + ((pt.y - pad + 0.5) / GRID) * spanY),
  }));

  const tol = Math.max(spanX, spanY) * 0.0055;
  const simplified = simplifyDouglasPeucker(normalized, tol, true);
  return dedupeConsecutivePoints(simplified);
}

/**
 * Moore-Neighbor contour tracer for binary foreground (mask[y*width+x] === 1).
 * Shared by both mergePolygons and the CV vectorization engine.
 */
export function traceBinaryMaskContours(
  mask: Uint8Array,
  width: number,
  height: number,
  minPoints: number = 8
): Array<Array<{ x: number; y: number }>> {
  const visited = new Uint8Array(width * height);
  const contours: Array<Array<{ x: number; y: number }>> = [];

  // 8-neighborhood clockwise starting East: E, SE, S, SW, W, NW, N, NE
  const dx = [1, 1, 0, -1, -1, -1, 0, 1];
  const dy = [0, 1, 1, 1, 0, -1, -1, -1];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (mask[idx] !== 1) continue;
      const leftEmpty = x === 0 || mask[idx - 1] === 0;
      if (!leftEmpty || visited[idx]) continue;

      const boundary: Array<{ x: number; y: number }> = [];
      let cx = x;
      let cy = y;
      // Backtrack starts from West (index 4), which is empty (0)
      let enterDir = 4;
      const startX = x;
      const startY = y;
      let firstStepDir = -1;
      let steps = 0;
      const maxSteps = width * height * 2 + 16;

      while (steps++ < maxSteps) {
        let foundNext = false;
        let chosenDir = -1;
        let nextX = cx;
        let nextY = cy;
        const startSearch = (enterDir + 1) % 8;

        for (let k = 0; k < 8; k++) {
          const dir = (startSearch + k) % 8;
          const nx = cx + dx[dir];
          const ny = cy + dy[dir];
          if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny * width + nx] === 1) {
            chosenDir = dir;
            nextX = nx;
            nextY = ny;
            foundNext = true;
            break;
          }
        }

        // Jacob's stopping criterion: back at start pixel stepping in exact initial direction
        if (foundNext && cx === startX && cy === startY && firstStepDir !== -1 && chosenDir === firstStepDir) {
          break;
        }

        boundary.push({ x: cx, y: cy });
        visited[cy * width + cx] = 1;

        if (!foundNext) break;
        if (firstStepDir === -1) {
          firstStepDir = chosenDir;
        }

        // Exact Moore-Neighbor backtrack pixel relative to (nextX, nextY):
        // The last empty neighbor checked before chosenDir lies at (chosenDir+6)%8 (cardinal) or (chosenDir+5)%8 (diagonal)
        enterDir = chosenDir % 2 === 0 ? (chosenDir + 6) % 8 : (chosenDir + 5) % 8;
        cx = nextX;
        cy = nextY;
      }

      if (boundary.length >= minPoints) {
        contours.push(boundary);
      }
    }
  }

  return contours;
}
