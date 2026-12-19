import React from 'react';
import {
  Building2,
  Castle,
  Compass,
  Crown,
  Flame,
  Flag,
  Globe,
  Home,
  Landmark,
  MapPin,
  Mountain,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Star,
  Sword,
  Trees,
  Waves,
  Anchor,
  Tent,
  Calendar,
} from 'lucide-react';
import {
  AtlasLayer,
  AtlasLayerKind,
  AtlasMapRelationType,
  AtlasMapType,
  AtlasViewSettings,
} from '../../types/atlas';

export const MAP_TYPE_OPTIONS: Array<{ value: AtlasMapType; label: string }> = [
  { value: 'sistema', label: 'Sistema Planetário / Cosmos' },
  { value: 'planeta', label: 'Planeta / Mundo' },
  { value: 'continente', label: 'Continente' },
  { value: 'pais', label: 'País / Reino' },
  { value: 'regiao', label: 'Região / Província' },
  { value: 'cidade', label: 'Cidade / Assentamento' },
  { value: 'local', label: 'Local / Masmorra / Edifício' },
  { value: 'historico', label: 'Mapa Histórico' },
  { value: 'tematico', label: 'Mapa Temático' },
  { value: 'outro', label: 'Outro' },
];

export const LAYER_KIND_OPTIONS: Array<{ value: AtlasLayerKind; label: string }> = [
  { value: 'regioes', label: 'Regiões' },
  { value: 'fronteiras', label: 'Fronteiras' },
  { value: 'rotas', label: 'Rotas & Caminhos' },
  { value: 'marcadores', label: 'Marcadores' },
  { value: 'naturais', label: 'Elementos Naturais' },
  { value: 'personalizado', label: 'Personalizada' },
];

export const MAP_RELATION_TYPE_OPTIONS: Array<{ value: AtlasMapRelationType; label: string }> = [
  { value: 'geografico', label: 'Conexão Geográfica' },
  { value: 'historico', label: 'Evolução Histórica' },
  { value: 'tematico', label: 'Relação Temática' },
  { value: 'submapa', label: 'Detalhamento / Submapa' },
  { value: 'outro', label: 'Outra Relação' },
];

export const DEFAULT_VIEW_SETTINGS: AtlasViewSettings = {
  showImage: true,
  imageOpacity: 1,
  showGrid: false,
  showLabels: true,
  backgroundStyle: 'theme',
};

export function createDefaultAtlasLayers(projectId: string, mapId: string): AtlasLayer[] {
  const base = `${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  return [
    {
      id: `alay_nat_${base}`,
      projectId,
      mapId,
      name: 'Elementos Naturais',
      kind: 'naturais',
      visible: true,
      opacity: 1,
      order: 1,
      color: '#10b981',
    },
    {
      id: `alay_reg_${base}`,
      projectId,
      mapId,
      name: 'Regiões & Territórios',
      kind: 'regioes',
      visible: true,
      opacity: 1,
      order: 2,
      color: '#3b82f6',
    },
    {
      id: `alay_rot_${base}`,
      projectId,
      mapId,
      name: 'Fronteiras & Rotas',
      kind: 'rotas',
      visible: true,
      opacity: 1,
      order: 3,
      color: '#f59e0b',
    },
    {
      id: `alay_mrk_${base}`,
      projectId,
      mapId,
      name: 'Marcadores',
      kind: 'marcadores',
      visible: true,
      opacity: 1,
      order: 4,
      color: '#ef4444',
    },
  ];
}

export interface MarkerCategoryOption {
  id: string;
  label: string;
  defaultIcon: string;
  defaultColor: string;
}

export const BUILTIN_MARKER_CATEGORIES: MarkerCategoryOption[] = [
  { id: 'cidade', label: 'Cidades', defaultIcon: 'Castle', defaultColor: '#3b82f6' },
  { id: 'vilarejo', label: 'Vilarejos', defaultIcon: 'Home', defaultColor: '#10b981' },
  { id: 'construcao', label: 'Construções', defaultIcon: 'Building2', defaultColor: '#f59e0b' },
  { id: 'monumento', label: 'Monumentos', defaultIcon: 'Landmark', defaultColor: '#8b5cf6' },
  { id: 'historico', label: 'Locais Históricos', defaultIcon: 'ScrollText', defaultColor: '#d97706' },
  { id: 'interesse', label: 'Pontos de Interesse', defaultIcon: 'Compass', defaultColor: '#06b6d4' },
  { id: 'evento', label: 'Eventos', defaultIcon: 'Flame', defaultColor: '#ef4444' },
  { id: 'outro', label: 'Outros', defaultIcon: 'MapPin', defaultColor: '#64748b' },
];

export const ATLAS_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'MapPin', label: 'Pino' },
  { id: 'Castle', label: 'Fortaleza / Cidade' },
  { id: 'Home', label: 'Vilarejo / Lar' },
  { id: 'Building2', label: 'Construção' },
  { id: 'Landmark', label: 'Monumento' },
  { id: 'Crown', label: 'Capital / Trono' },
  { id: 'Anchor', label: 'Porto' },
  { id: 'Mountain', label: 'Montanha' },
  { id: 'Trees', label: 'Floresta' },
  { id: 'Waves', label: 'Costa / Mar' },
  { id: 'Tent', label: 'Acampamento' },
  { id: 'Sword', label: 'Batalha' },
  { id: 'Shield', label: 'Guarnição' },
  { id: 'Skull', label: 'Ruína / Perigo' },
  { id: 'ScrollText', label: 'Local Histórico' },
  { id: 'Flame', label: 'Evento / Crise' },
  { id: 'Sparkles', label: 'Ponto Arcano' },
  { id: 'Star', label: 'Marco Estelar' },
  { id: 'Flag', label: 'Posto / Bandeira' },
  { id: 'Compass', label: 'Exploração' },
  { id: 'Globe', label: 'Mundo' },
  { id: 'Calendar', label: 'Marco Temporal' },
];

export const ATLAS_COLOR_SWATCHES = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
  '#d97706',
  '#14b8a6',
  '#64748b',
  '#e11d48',
];

const ATLAS_ICON_MAP: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  Castle,
  Home,
  Building2,
  Landmark,
  Crown,
  Anchor,
  Mountain,
  Trees,
  Waves,
  Tent,
  Sword,
  Shield,
  Skull,
  ScrollText,
  Flame,
  Sparkles,
  Star,
  Flag,
  Compass,
  Globe,
  Calendar,
  MapPin,
};

export function renderAtlasMarkerIcon(iconName: string, size: number = 14, className?: string): React.ReactNode {
  const IconComp = ATLAS_ICON_MAP[iconName] || MapPin;
  return React.createElement(IconComp, { size, className });
}

export function getMapTypeLabel(type: string): string {
  return MAP_TYPE_OPTIONS.find((opt) => opt.value === type)?.label || type || 'Mapa';
}
