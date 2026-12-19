import { Entity } from '../types/codex';

export interface DisplayImageItem {
  url: string;
  caption?: string;
  isMain?: boolean;
}

/**
 * Returns an array of all distinct images associated with an entity:
 * - The primary entity.image
 * - Any images in entity.images array
 * - Any gallery items in entity.gallery
 * - entity.secondaryImage
 * - Any image-type fields inside sections
 */
export function getEntityAllImages(entity: Entity): DisplayImageItem[] {
  const result: DisplayImageItem[] = [];
  const seen = new Set<string>();

  // 1. Primary portrait image
  if (entity.image && typeof entity.image === 'string' && entity.image.trim()) {
    const trimmed = entity.image.trim();
    seen.add(trimmed);
    result.push({
      url: trimmed,
      caption: entity.subtitle || entity.name,
      isMain: true
    });
  }

  // 2. Extra images array (entity.images)
  if (Array.isArray(entity.images)) {
    entity.images.forEach((img, idx) => {
      if (typeof img === 'string' && img.trim()) {
        const trimmed = img.trim();
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          result.push({
            url: trimmed,
            caption: `Foto ${result.length + 1}`
          });
        }
      }
    });
  }

  // 3. Gallery items (entity.gallery)
  if (Array.isArray(entity.gallery)) {
    entity.gallery.forEach((g) => {
      if (g && typeof g.url === 'string' && g.url.trim()) {
        const trimmed = g.url.trim();
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          result.push({
            url: trimmed,
            caption: g.caption
          });
        }
      }
    });
  }

  // 4. Secondary image
  if (entity.secondaryImage && typeof entity.secondaryImage === 'string' && entity.secondaryImage.trim()) {
    const trimmed = entity.secondaryImage.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push({
        url: trimmed,
        caption: 'Imagem Secundária'
      });
    }
  }

  // 5. Image fields from sections
  if (Array.isArray(entity.sections)) {
    entity.sections.forEach((sec) => {
      if (Array.isArray(sec.fields)) {
        sec.fields.forEach((f) => {
          if (f.type === 'image' && f.visible !== false) {
            const rawUrl = typeof f.value === 'string' ? f.value : f.value?.url;
            const caption = typeof f.value === 'object' && f.value !== null ? f.value.caption : f.label;
            if (rawUrl && typeof rawUrl === 'string' && rawUrl.trim()) {
              const trimmed = rawUrl.trim();
              if (!seen.has(trimmed)) {
                seen.add(trimmed);
                result.push({
                  url: trimmed,
                  caption: caption || f.label
                });
              }
            }
          }
        });
      }
    });
  }

  return result;
}
