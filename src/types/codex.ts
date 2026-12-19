export type EntityCategory =
  | 'personagem'
  | 'lugar'
  | 'pais'
  | 'regiao'
  | 'especie'
  | 'religiao'
  | 'organizacao'
  | 'objeto'
  | 'evento'
  | 'conceito'
  | 'tecnologia'
  | 'magia'
  | 'idioma'
  | 'cultura'
  | 'criatura'
  | 'personalizado'
  | (string & {});

export type EntityType = EntityCategory;

export interface CategoryDefinition {
  id: string; // unique slug e.g. 'personagem', 'lugar', 'cat_dragao'
  name: string; // e.g. 'Personagens', 'Locais Históricos'
  singularName?: string; // e.g. 'Personagem', 'Local Histórico'
  description?: string;
  iconName?: string; // Lucide icon name, e.g. 'Users', 'MapPin', 'Sword', 'Crown'
  customIconUrl?: string; // External imported icon (SVG/PNG dataURL or image link)
  color?: string; // Hex color code for badges/accents, e.g. '#3b82f6'
  isDefault?: boolean;
  order?: number;
  projectId?: string; // Scoped to project for full data isolation
}

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'select'
  | 'multiselect'
  | 'checkbox'
  | 'reference'
  | 'multi-reference'
  | 'tags'
  | 'image'
  | 'list';

export type FieldVisibility = 'publico' | 'autor' | 'revelacao';

export type EntityStatus = 'canonico' | 'provisorio' | 'alternativo' | 'descartado';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

export interface EntityField {
  id: string;
  label: string;
  type: FieldType;
  value: any;
  icon?: string;
  order: number;
  visible: boolean;
  placeholder?: string;
  options?: string[]; // for select / multiselect
  referenceTargetType?: EntityCategory | 'qualquer';
  secrecy?: FieldVisibility;
  align?: TextAlignment;
}

export interface EntitySection {
  id: string;
  title: string;
  order: number;
  collapsed?: boolean;
  secrecy?: FieldVisibility;
  layout?: 'side' | 'below' | 'auto';
  fields: EntityField[];
}

export interface EntityLayoutSettings {
  imagePosition: 'top' | 'left' | 'right' | 'center';
  imageShape: 'square' | 'portrait' | 'circle' | 'minimal';
  hideEmptyFields?: boolean;
}

export type InfoboxItemType =
  | 'image'
  | 'subtitle'
  | 'category'
  | 'status'
  | 'field'
  | 'relations'
  | 'tags'
  | 'custom';

export interface InfoboxItemConfig {
  id: string;
  type: InfoboxItemType;
  label: string;
  visible: boolean;
  order: number;
  fieldId?: string;
  sectionId?: string;
  customValue?: string;
}

export interface EntityInfoboxConfig {
  enabled?: boolean;
  title?: string;
  items: InfoboxItemConfig[];
}

export interface EntityFolder {
  id: string;
  projectId: string;
  categoryId: string; // e.g. 'personagem', 'lugar', or slug
  name: string; // e.g. 'Divindades', 'Vilões', 'Cidades Principais'
  description?: string;
  color?: string; // Hex color code for badges/accents, e.g. '#eab308'
  icon?: string;
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Entity {
  id: string;
  projectId: string;
  type: EntityCategory | string;
  name: string;
  subtitle?: string;
  folderId?: string; // ID of the folder within the category
  image?: string; // local base64 or blob URL stored in IndexedDB
  secondaryImage?: string;
  images?: string[]; // Multiple images for wiki gallery
  gallery?: { id: string; url: string; caption?: string }[];
  tags: string[];
  status: EntityStatus;
  isFavorite: boolean;
  authorNotes?: string;
  sections: EntitySection[];
  customLayout?: EntityLayoutSettings;
  infoboxConfig?: EntityInfoboxConfig;
  createdAt: string;
  updatedAt: string;
}

export interface Relation {
  id: string;
  projectId: string;
  sourceEntityId: string;
  targetEntityId: string;
  type: string; // 'família' | 'amizade' | 'romance' | 'rivalidade' | 'inimizade' | 'aliança' | 'mestre' | 'discípulo' | 'membro' | 'outro'
  description: string;
  startDate?: string;
  endDate?: string;
  status?: 'ativo' | 'passado' | 'oculto' | 'rompido' | 'historico' | 'secreto';
  intensity?: number;
  isSecret?: boolean;
  notes?: string;
}

export interface TimelineEvent {
  id: string;
  projectId: string;
  title: string;
  dateDisplay: string;
  year?: number;
  era?: string;
  category?: string;
  locationEntityId?: string;
  entityIds: string[];
  description: string;
  consequences?: string;
  importance?: 'baixo' | 'medio' | 'alto' | 'climatico';
  order?: number;
}

export interface CharacterArc {
  id: string;
  projectId: string;
  characterEntityId: string;
  initialStatus: string;
  initialBelief: string;
  catalyst: string;
  initialChanges: string;
  escalation: string;
  crisis: string;
  choice: string;
  finalStatus: string;
  newBelief: string;
  relatedEventIds: string[];
}

export interface CharacterMotivation {
  id: string;
  projectId: string;
  characterEntityId: string;
  want: string; // O que quer
  whyWant: string; // Por que quer
  believedNeed: string; // O que acredita que precisa
  realNeed: string; // O que realmente precisa
  obstacle: string; // O que impede
  fearOfLoss: string; // O que teme perder
  failureStakes: string; // O que acontece se fracassar
  successStakes: string; // O que acontece se conseguir
}

export interface StoryConflict {
  id: string;
  projectId: string;
  name: string;
  sideA?: string;
  sideB?: string;
  sideAIds: string[];
  sideBIds: string[];
  origin: string;
  goalA: string;
  goalB: string;
  obstacles: string;
  consequences: string;
  stakes?: string;
  resolution?: string;
  status: 'planejado' | 'iniciado' | 'escalando' | 'climax' | 'resolvido' | 'abandonado';
}

export interface StoryScene {
  id: string;
  projectId: string;
  title: string;
  sceneNumber: number;
  dateDisplay?: string;
  act?: string | number;
  povCharacterId?: string;
  locationEntityId?: string;
  povEntityId?: string;
  characterIds: string[];
  objective?: string;
  conflict?: string;
  infoRevealed?: string;
  change?: string;
  consequence?: string;
  summary?: string;
  outcome?: string;
  notes?: string;
  status: 'ideia' | 'planejada' | 'escrita' | 'revisada' | 'finalizada';
}

export interface StoryBeat {
  id: string;
  projectId: string;
  order: number;
  title: string;
  act?: string | number;
  beatType?: string;
  eventDescription: string;
  characterIds: string[];
  locationEntityId?: string;
  objective: string;
  conflict: string;
  infoRevealed: string;
  consequence: string;
}

export interface StorySpine {
  id: string;
  projectId: string;
  onceUponATime: string;
  everyDay: string;
  untilOneDay: string;
  becauseOfThat1: string;
  becauseOfThat2: string;
  becauseOfThat3: string;
  untilFinally: string;
  andEverSince: string;
}

export interface ForeshadowingClue {
  id: string;
  projectId: string;
  name: string;
  firstAppearance: string;
  readerPerception: string;
  trueMeaning: string;
  whoKnowsIds: string[];
  revealTiming: string;
  relatedEntityIds: string[];
  status: 'pendente' | 'em_andamento' | 'revelado';
}

export interface QuickNote {
  id: string;
  projectId: string;
  title: string;
  content: string;
  tags: string[];
  createdAt: string;
  convertedToEntityId?: string;
}

export interface EntityTemplate {
  id: string;
  name: string;
  category: EntityCategory | string;
  icon: string;
  description: string;
  defaultSections: EntitySection[];
}

export type VisualTheme =
  | 'preto'
  | 'branco'
  | 'steampunk'
  | 'neon'
  | 'vintage'
  | 'vitoriano'
  | 'cosmico'
  | 'encyclopedia'
  | 'archive'
  | 'minimal'
  | 'dossier'
  | 'fantasy'
  | 'gothic'
  | 'dark'
  | 'light';

export type FontSetting =
  | 'serif'
  | 'sans'
  | 'mono'
  | 'cormorant'
  | 'cinzel'
  | (string & {});

export interface Project {
  id: string;
  name: string;
  description: string;
  coverImage?: string;
  theme: VisualTheme;
  fontSetting: FontSetting;
  createdAt: string;
  updatedAt: string;
}

export interface TagDef {
  id: string;
  projectId: string;
  name: string;
  color: string;
  description?: string;
}

export interface ContinuityIssue {
  id: string;
  type: 'broken_reference' | 'date_conflict' | 'empty_fields' | 'provisional_canon' | 'no_relations' | 'undated_event';
  severity: 'alerta' | 'aviso' | 'informativo';
  title: string;
  description: string;
  entityId?: string;
  entityName?: string;
  targetId?: string;
}

// ============================================================================
// BIBLIOTECA NARRATIVA & EDITOR LITERÁRIO
// ============================================================================

export type WorkType =
  | 'romance'
  | 'novela'
  | 'conto'
  | 'coletanea'
  | 'roteiro'
  | 'cronica'
  | 'outro';

export type WorkStatus =
  | 'planejamento'
  | 'em_andamento'
  | 'em_revisao'
  | 'concluida'
  | 'arquivada';

export type ChapterStatus =
  | 'nao_iniciado'
  | 'em_escrita'
  | 'em_revisao'
  | 'concluido';

export interface WorkWritingStatEntry {
  date: string; // YYYY-MM-DD
  words: number;
}

export interface WorkNarrativePlanning {
  premise?: string;
  theme?: string;
  tone?: string;
  targetAudience?: string;
  linkedArcIds?: string[];
  linkedConflictIds?: string[];
  notes?: string;
}

export interface LiteraryWork {
  id: string;
  projectId: string;
  title: string;
  subtitle?: string;
  type: WorkType;
  status: WorkStatus;
  synopsis?: string;
  coverImage?: string;
  isPrimary?: boolean;
  workNotes?: string;
  narrativePlanning?: WorkNarrativePlanning;
  linkedCharacterIds?: string[];
  wordTarget?: number;
  writingHistory?: WorkWritingStatEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkPart {
  id: string;
  projectId: string;
  workId: string;
  title: string;
  description?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChapterNarrativeReferences {
  sceneIds: string[];
  timelineEventIds: string[];
  entityIds: string[];
}

export interface Chapter {
  id: string;
  projectId: string;
  workId: string;
  partId?: string;
  order: number;
  title?: string;
  summary?: string;
  content: string; // Sanitized rich HTML
  wordCount: number;
  charCount: number;
  status: ChapterStatus;
  characterIds: string[];
  references: ChapterNarrativeReferences;
  authorNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ChapterSummary = Omit<Chapter, 'content'>;

