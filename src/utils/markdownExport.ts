import { Entity, Relation } from '../types/codex';

/**
 * Generates an Obsidian-compatible Markdown (.md) document with YAML frontmatter,
 * callout-based infobox, wikilinks, and full section content.
 */
export function generateObsidianMarkdown(entity: Entity, relations: Relation[] = []): string {
  const lines: string[] = [];

  // 1. YAML Frontmatter
  lines.push('---');
  lines.push(`title: "${(entity.name || 'Sem Título').replace(/"/g, '\\"')}"`);
  if (entity.subtitle) {
    lines.push(`subtitle: "${entity.subtitle.replace(/"/g, '\\"')}"`);
    lines.push(`aliases:`);
    lines.push(`  - "${entity.subtitle.replace(/"/g, '\\"')}"`);
  }
  lines.push(`type: "${entity.type || 'geral'}"`);
  lines.push(`status: "${entity.status || 'canonico'}"`);
  if (entity.tags && entity.tags.length > 0) {
    lines.push('tags:');
    entity.tags.forEach((t) => {
      const cleanTag = t.startsWith('#') ? t.slice(1) : t;
      lines.push(`  - "${cleanTag.replace(/"/g, '\\"')}"`);
    });
  }
  lines.push(`created: "${entity.createdAt || new Date().toISOString()}"`);
  lines.push(`updated: "${entity.updatedAt || new Date().toISOString()}"`);
  lines.push('---');
  lines.push('');

  // 2. Main Title
  lines.push(`# ${entity.name || 'Sem Título'}`);
  if (entity.subtitle) {
    lines.push(`> *${entity.subtitle}*`);
    lines.push('');
  }

  // 3. Obsidian Infobox Callout
  lines.push('> [!infobox]');
  lines.push(`> # ${entity.name || 'Entidade'}`);
  if (entity.image) {
    lines.push(`> ![|280](${entity.image})`);
  }
  lines.push('> | Atributo | Informação |');
  lines.push('> | :--- | :--- |');
  lines.push(`> | **Categoria** | ${entity.type} |`);
  lines.push(`> | **Status** | ${entity.status} |`);
  if (entity.tags && entity.tags.length > 0) {
    lines.push(`> | **Tags** | ${entity.tags.map((t) => `\`${t}\``).join(', ')} |`);
  }

  // Add fields from sections that are visible
  if (entity.sections) {
    entity.sections.forEach((sec) => {
      sec.fields.forEach((field) => {
        if (field.value !== undefined && field.value !== null && String(field.value).trim() !== '') {
          if (['text', 'select', 'number', 'date', 'reference'].includes(field.type)) {
            lines.push(`> | **${field.label || 'Campo'}** | ${String(field.value).replace(/\n/g, ' ')} |`);
          }
        }
      });
    });
  }
  lines.push('');

  // 4. Lead intro
  lines.push(
    `**${entity.name || 'Esta entidade'}**${
      entity.subtitle ? ` (*${entity.subtitle}*)` : ''
    } é um(a) **${entity.type}** registrado(a) no códex narrativo.`
  );
  lines.push('');

  // 5. Sections
  if (entity.sections && entity.sections.length > 0) {
    entity.sections.forEach((sec) => {
      lines.push(`## ${sec.title || 'Seção'}`);
      lines.push('');

      if (!sec.fields || sec.fields.length === 0) {
        lines.push('*Nenhum conteúdo registrado nesta seção.*');
        lines.push('');
        return;
      }

      sec.fields.forEach((f) => {
        const hasLabel = f.label && f.label.trim().length > 0;
        const val = f.value;

        if (hasLabel) {
          lines.push(`### ${f.label}`);
        }

        if (val === undefined || val === null || String(val).trim() === '') {
          lines.push('*Não informado.*');
          lines.push('');
          return;
        }

        switch (f.type) {
          case 'textarea':
          case 'text':
            lines.push(String(val));
            break;
          case 'list':
            if (Array.isArray(val)) {
              val.forEach((item) => lines.push(`- ${item}`));
            } else {
              lines.push(String(val));
            }
            break;
          case 'tags':
            if (Array.isArray(val)) {
              lines.push(val.map((t) => (t.startsWith('#') ? t : `#${t}`)).join(' '));
            } else {
              lines.push(String(val));
            }
            break;
          case 'reference':
          case 'multi-reference':
            if (Array.isArray(val)) {
              lines.push(val.map((ref) => `[[${ref}]]`).join(', '));
            } else {
              lines.push(`[[${val}]]`);
            }
            break;
          case 'checkbox':
            lines.push(val ? '- [x] Sim' : '- [ ] Não');
            break;
          default:
            lines.push(String(val));
            break;
        }
        lines.push('');
      });
    });
  }

  // 6. Connected Relations
  const entityRelations = relations.filter(
    (r) => r.sourceEntityId === entity.id || r.targetEntityId === entity.id
  );
  if (entityRelations.length > 0) {
    lines.push('## Relações & Conexões');
    lines.push('');
    entityRelations.forEach((rel) => {
      const isSource = rel.sourceEntityId === entity.id;
      const otherId = isSource ? rel.targetEntityId : rel.sourceEntityId;
      lines.push(
        `- **${rel.type.toUpperCase()}** com [[${otherId}]]${
          rel.description ? `: ${rel.description}` : ''
        }`
      );
    });
    lines.push('');
  }

  // 7. Author Notes (if any)
  if (entity.authorNotes && entity.authorNotes.trim()) {
    lines.push('## Notas do Autor');
    lines.push('> [!note]');
    lines.push(`> ${entity.authorNotes.replace(/\n/g, '\n> ')}`);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Triggers a browser download of the Markdown file.
 */
export function downloadMarkdownFile(filename: string, content: string): void {
  const cleanFilename = filename.endsWith('.md') ? filename : `${filename}.md`;
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cleanFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
