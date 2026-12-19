export interface AtlasPoint {
  x: number; // Normalized [0..1] relative to reference image width
  y: number; // Normalized [0..1] relative to reference image height
}

export type AtlasMapType =
  | 'sistema'
  | 'planeta'
  | 'continente'
  | 'pais'
  | 'regiao'
  | 'cidade'
  | 'local'
  | 'historico'
  | 'tematico'
  | 'outro';

export interface AtlasViewSettings {
  showImage: boolean;
  imageOpacity: number; // 0..1
  showGrid: boolean;
  showLabels: boolean;
  backgroundStyle: 'theme' | 'parchment' | 'dark' | 'blueprint';
}

export interface AtlasCustomMarkerCategory {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export interface AtlasMap {
  id: string;
  projectId: string;
  name: string;
  description: string;
  type: AtlasMapType | string;
  parentMapId?: string;
  assetId?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageMimeType?: string;
  imageFileName?: string;
  viewSettings: AtlasViewSettings;
  customMarkerCategories?: AtlasCustomMarkerCategory[];
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export type AtlasLayerKind =
  | 'regioes'
  | 'fronteiras'
  | 'rotas'
  | 'marcadores'
  | 'naturais'
  | 'personalizado';

export interface AtlasLayer {
  id: string;
  projectId: string;
  mapId: string;
  name: string;
  kind: AtlasLayerKind;
  visible: boolean;
  locked?: boolean;
  opacity: number; // 0..1
  order: number;
  color?: string;
}

export type AtlasStrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface AtlasRegion {
  id: string;
  projectId: string;
  mapId: string;
  layerId: string;
  name: string;
  description: string;
  points: AtlasPoint[];
  holes?: AtlasPoint[][];
  fillColor: string;
  fillOpacity: number; // 0..1
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: AtlasStrokeStyle;
  visible: boolean;
  entityId?: string;
  parentRegionId?: string;
  linkedMapId?: string;
  labelOffset?: AtlasPoint;
  source?: 'manual' | 'vectorized';
  confidence?: number; // 0..1 heuristic for auto-vectorized regions
  createdAt: string;
  updatedAt: string;
}

export interface AtlasVectorPath {
  id: string;
  projectId: string;
  mapId: string;
  layerId: string;
  name: string;
  description: string;
  points: AtlasPoint[];
  closed?: boolean;
  strokeColor: string;
  strokeWidth: number;
  strokeOpacity: number;
  strokeStyle: AtlasStrokeStyle;
  visible: boolean;
  entityId?: string;
  source?: 'manual' | 'vectorized';
  confidence?: number;
  createdAt: string;
  updatedAt: string;
}

export type BuiltinMarkerCategory =
  | 'cidade'
  | 'vilarejo'
  | 'construcao'
  | 'monumento'
  | 'historico'
  | 'interesse'
  | 'evento'
  | 'outro';

export interface AtlasMarker {
  id: string;
  projectId: string;
  mapId: string;
  layerId: string;
  name: string;
  description: string;
  x: number; // Normalized [0..1]
  y: number; // Normalized [0..1]
  category: BuiltinMarkerCategory | string;
  icon: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  entityId?: string;
  linkedMapId?: string;
  visible: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AtlasMapRelationType =
  | 'geografico'
  | 'historico'
  | 'tematico'
  | 'submapa'
  | 'outro';

export interface AtlasMapRelation {
  id: string;
  projectId: string;
  sourceMapId: string;
  targetMapId: string;
  relationType: AtlasMapRelationType;
  description?: string;
  createdAt: string;
}

export interface AtlasAssetRecord {
  id: string;
  projectId: string;
  mapId: string;
  blob?: Blob;
  dataUrl?: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  fileName?: string;
  updatedAt: string;
}

export interface AtlasProjectBundleData {
  maps: AtlasMap[];
  layers: AtlasLayer[];
  regions: AtlasRegion[];
  markers: AtlasMarker[];
  paths: AtlasVectorPath[];
  mapRelations: AtlasMapRelation[];
  assets: Array<Omit<AtlasAssetRecord, 'blob'> & { dataUrl?: string }>;
}

export type AtlasVectorizeMode = 'geografico' | 'territorial' | 'personalizado';

export interface AtlasVectorizeParams {
  mode: AtlasVectorizeMode;
  contrast: number; // -100..100
  brightness: number; // -100..100
  grayscale: boolean;
  invert: boolean;
  threshold: number; // 0..255 (used when adaptive === false or blends)
  adaptiveThreshold: boolean;
  adaptiveBias: number; // 2..30
  sensitivity: number; // 0..100
  noiseRemoval: number; // 0..4
  closeGaps: number; // 0..5
  minAreaPct: number; // 0.02..5
  maxRegions: number; // e.g. 60
  simplifyTolerance: number; // normalized e.g. 0.001..0.02
  detectRegions: boolean;
  detectPaths: boolean;
  closeFrameBorders: boolean;
}

export interface AtlasVectorizeCandidateRegion {
  tempId: string;
  suggestedName: string;
  points: AtlasPoint[];
  areaPct: number;
  confidence: number;
  accepted: boolean;
  suggestedColor: string;
}

export interface AtlasVectorizeCandidatePath {
  tempId: string;
  suggestedName: string;
  points: AtlasPoint[];
  closed: boolean;
  confidence: number;
  accepted: boolean;
}

export interface AtlasVectorizeResult {
  width: number;
  height: number;
  regions: AtlasVectorizeCandidateRegion[];
  paths: AtlasVectorizeCandidatePath[];
  warnings: string[];
  previewMaskRgba?: Uint8ClampedArray;
  processingMs: number;
}

export type AtlasToolMode =
  | 'navigate'
  | 'select'
  | 'edit-vertices'
  | 'draw-region'
  | 'draw-path'
  | 'place-marker'
  | 'split-region';

export type AtlasSelection =
  | { kind: 'region'; id: string }
  | { kind: 'multi-region'; ids: string[] }
  | { kind: 'path'; id: string }
  | { kind: 'marker'; id: string }
  | null;

export interface AtlasNavigationTarget {
  mapId: string;
  selection?: AtlasSelection;
}
