import { Entity, EntityInfoboxConfig, InfoboxItemConfig, TextAlignment, FieldVisibility } from '../types/codex';

const DEFAULT_CANDIDATE_KEYS = [
  'espécie',
  'idade',
  'origem',
  'afiliação',
  'ocupação',
  'ofício',
  'facção',
  'título',
  'status',
  'alcunha',
  'vida',
  'papel',
  'governo',
  'capital',
  'líder',
  'população'
];

/**
 * Generates the clean default Wikipedia Infobox preset for an entity.
 */
export function getDefaultInfoboxConfig(entity: Entity): EntityInfoboxConfig {
  const items: InfoboxItemConfig[] = [
    {
      id: 'image',
      type: 'image',
      label: 'Imagem Principal',
      visible: !!entity.image,
      order: 0
    },
    {
      id: 'subtitle',
      type: 'subtitle',
      label: 'Subtítulo / Legenda',
      visible: !!entity.subtitle,
      order: 1
    },
    {
      id: 'category',
      type: 'category',
      label: 'Categoria',
      visible: true,
      order: 2
    },
    {
      id: 'status',
      type: 'status',
      label: 'Status Canônico',
      visible: true,
      order: 3
    }
  ];

  let orderCounter = 4;

  // Add fields from sections that have values or match candidate keys
  if (entity.sections && entity.sections.length > 0) {
    entity.sections.forEach((sec, secIdx) => {
      sec.fields.forEach((field) => {
        const isCandidate =
          DEFAULT_CANDIDATE_KEYS.some((k) => field.label.toLowerCase().includes(k)) ||
          secIdx === 0; // fields in first basic section

        const hasValue =
          field.value !== '' &&
          field.value !== null &&
          field.value !== undefined;

        if (isCandidate && hasValue && field.visible) {
          items.push({
            id: `field_${sec.id}_${field.id}`,
            type: 'field',
            label: field.label,
            sectionId: sec.id,
            fieldId: field.id,
            visible: true,
            order: orderCounter++
          });
        }
      });
    });
  }

  // Relations & Tags at the end of default preset
  items.push({
    id: 'relations',
    type: 'relations',
    label: 'Vínculos Diretos',
    visible: true,
    order: orderCounter++
  });

  items.push({
    id: 'tags',
    type: 'tags',
    label: 'Etiquetas / Tags',
    visible: true,
    order: orderCounter++
  });

  return {
    enabled: true,
    title: entity.name,
    items
  };
}

/**
 * Resolves the active infobox configuration for an entity,
 * falling back to the default preset if not yet configured.
 */
export function resolveInfoboxConfig(entity: Entity): EntityInfoboxConfig {
  if (
    entity.infoboxConfig &&
    Array.isArray(entity.infoboxConfig.items) &&
    entity.infoboxConfig.items.length > 0
  ) {
    const sorted = [...entity.infoboxConfig.items].sort((a, b) => a.order - b.order);
    return {
      enabled: entity.infoboxConfig.enabled !== false,
      title: entity.infoboxConfig.title || entity.name,
      items: sorted
    };
  }

  return getDefaultInfoboxConfig(entity);
}

/**
 * Lists all fields in an entity's sections for selection in the infobox manager.
 */
export function getAllSectionFields(entity: Entity) {
  const result: {
    sectionId: string;
    sectionTitle: string;
    fieldId: string;
    label: string;
    type: string;
    value: any;
    align?: TextAlignment;
    secrecy?: FieldVisibility;
  }[] = [];

  (entity.sections || []).forEach((sec) => {
    (sec.fields || []).forEach((field) => {
      result.push({
        sectionId: sec.id,
        sectionTitle: sec.title,
        fieldId: field.id,
        label: field.label,
        type: field.type,
        value: field.value,
        align: field.align,
        secrecy: field.secrecy
      });
    });
  });

  return result;
}
