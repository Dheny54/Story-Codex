import React from 'react';
import { Entity } from '../types/codex';
import { ExternalLink } from 'lucide-react';

interface RenderWikiTextOptions {
  allEntities: Entity[];
  onNavigateToEntity?: (entityId: string) => void;
  className?: string;
  autoDetectNames?: boolean;
}

/**
 * Renders text with support for:
 * 1. [[Entity Name]] or [[entity_id|Custom Display Text]]
 * 2. Automatic detection of other entities mentioned by name (if autoDetectNames is true)
 */
export function renderWikiText(
  text: string | null | undefined,
  {
    allEntities = [],
    onNavigateToEntity,
    className = '',
    autoDetectNames = true
  }: RenderWikiTextOptions
): React.ReactNode {
  if (!text || typeof text !== 'string') return null;

  try {
    // Check if text has center blocks: <center>...</center> or [center]...[/center]
    const centerRegex = /(?:<center>|\[center\])([\s\S]*?)(?:<\/center>|\[\/center\])/gi;
    if (centerRegex.test(text)) {
      const segments: React.ReactNode[] = [];
      let curIdx = 0;
      let cMatch: RegExpExecArray | null;
      centerRegex.lastIndex = 0;

      while ((cMatch = centerRegex.exec(text)) !== null) {
        const matchStart = cMatch.index;
        const matchEnd = centerRegex.lastIndex;

        if (matchStart > curIdx) {
          const plainBefore = text.substring(curIdx, matchStart);
          segments.push(
            renderWikiTextCore(plainBefore, {
              allEntities,
              onNavigateToEntity,
              autoDetectNames,
              keyPrefix: `seg-${curIdx}`
            })
          );
        }

        const centeredContent = cMatch[1];
        segments.push(
          <span
            key={`center-${matchStart}`}
            className="block text-center w-full my-1 font-inherit"
          >
            {renderWikiTextCore(centeredContent, {
              allEntities,
              onNavigateToEntity,
              autoDetectNames,
              keyPrefix: `center-inner-${matchStart}`
            })}
          </span>
        );

        curIdx = matchEnd;
      }

      if (curIdx < text.length) {
        segments.push(
          renderWikiTextCore(text.substring(curIdx), {
            allEntities,
            onNavigateToEntity,
            autoDetectNames,
            keyPrefix: `seg-${curIdx}`
          })
        );
      }

      return <span className={className}>{segments}</span>;
    }

    return (
      <span className={className}>
        {renderWikiTextCore(text, {
          allEntities,
          onNavigateToEntity,
          autoDetectNames,
          keyPrefix: 'root'
        })}
      </span>
    );
  } catch (err) {
    console.error('Error rendering wiki text:', err);
    return <span className={className}>{text}</span>;
  }
}

interface RenderWikiCoreOptions {
  allEntities: Entity[];
  onNavigateToEntity?: (entityId: string) => void;
  autoDetectNames?: boolean;
  keyPrefix?: string;
}

function renderWikiTextCore(
  text: string,
  {
    allEntities = [],
    onNavigateToEntity,
    autoDetectNames = true,
    keyPrefix = ''
  }: RenderWikiCoreOptions
): React.ReactNode[] {
  if (!text) return [];

  // Build lookup maps
  const nameToEntity = new Map<string, Entity>();
  const idToEntity = new Map<string, Entity>();

  allEntities.forEach((e) => {
    if (e?.name) {
      nameToEntity.set(e.name.toLowerCase().trim(), e);
    }
    if (e?.id) {
      idToEntity.set(e.id, e);
    }
  });

  // Regex to match [[Target]] or [[Target|Label]]
  const wikiRegex = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = wikiRegex.exec(text)) !== null) {
    const matchStart = match.index;
    const matchEnd = wikiRegex.lastIndex;

    // Prevent potential zero-width infinite loop
    if (wikiRegex.lastIndex === matchStart) {
      wikiRegex.lastIndex++;
    }

    // Text before the wiki link
    if (matchStart > lastIndex) {
      const plainText = text.substring(lastIndex, matchStart);
      if (autoDetectNames && plainText.length > 2) {
        parts.push(
          ...autoLinkEntityNames(plainText, allEntities, nameToEntity, onNavigateToEntity, `${keyPrefix}-${lastIndex}`)
        );
      } else {
        parts.push(plainText);
      }
    }

    const rawTarget = (match[1] || '').trim();
    const rawLabel = (match[2] || '').trim() || rawTarget;

    // Find entity by name or id
    const matchedEntity =
      nameToEntity.get(rawTarget.toLowerCase()) || idToEntity.get(rawTarget);

    if (matchedEntity) {
      parts.push(
        <button
          key={`wiki-${keyPrefix}-${matchStart}-${lastIndex}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNavigateToEntity?.(matchedEntity.id);
          }}
          className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline bg-[var(--accent)]/10 px-1.5 py-0.5 rounded text-[0.95em] transition-all cursor-pointer group"
          title={`${matchedEntity.name} (${matchedEntity.type}) — Clique para abrir ficha`}
        >
          <span>{rawLabel}</span>
          <ExternalLink size={10} className="opacity-60 group-hover:opacity-100 shrink-0" />
        </button>
      );
    } else {
      // Unresolved wiki link (red-link style in Wikipedia)
      parts.push(
        <span
          key={`unresolved-${keyPrefix}-${matchStart}-${lastIndex}`}
          className="inline-block text-rose-500/80 border-b border-rose-500/40 border-dotted"
          title={`Entidade "${rawTarget}" não encontrada no projeto`}
        >
          {rawLabel}
        </span>
      );
    }

    lastIndex = Math.max(matchEnd, lastIndex + 1);
  }

  // Trailing text
  if (lastIndex < text.length) {
    const trailingText = text.substring(lastIndex);
    if (autoDetectNames && trailingText.length > 2) {
      parts.push(
        ...autoLinkEntityNames(trailingText, allEntities, nameToEntity, onNavigateToEntity, `${keyPrefix}-${lastIndex}`)
      );
    } else {
      parts.push(trailingText);
    }
  }

  return parts;
}

/**
 * Auto-links exact occurrences of known entity names in plain text
 */
function autoLinkEntityNames(
  plainText: string,
  allEntities: Entity[],
  nameToEntity: Map<string, Entity>,
  onNavigateToEntity?: (entityId: string) => void,
  prefix = ''
): React.ReactNode[] {
  if (!plainText || plainText.length < 2) return [plainText];

  const trimmed = plainText.trim();
  // If the whole text is an entity ID (e.g. "ent_spectrum")
  const directEntity = allEntities.find((e) => e.id === trimmed);
  if (directEntity) {
    return [
      <button
        key={`autolink-direct-${prefix}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNavigateToEntity?.(directEntity.id);
        }}
        className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline bg-[var(--accent)]/10 px-1.5 py-0.5 rounded text-[0.95em] transition-all cursor-pointer group"
        title={`${directEntity.name} (${directEntity.type}) — Clique para abrir ficha`}
      >
        <span>{directEntity.name}</span>
        <ExternalLink size={10} className="opacity-60 group-hover:opacity-100 shrink-0" />
      </button>
    ];
  }

  try {
    // Collect both entity names and entity IDs (e.g. ent_...)
    const targets: { text: string; entity: Entity }[] = [];
    allEntities.forEach((e) => {
      const n = (e?.name || '').trim();
      if (n.length >= 3) {
        targets.push({ text: n, entity: e });
      }
      if (e?.id && e.id.length >= 3) {
        targets.push({ text: e.id, entity: e });
      }
    });

    // Sort descending by text length so longer tokens match first
    targets.sort((a, b) => b.text.length - a.text.length);

    if (targets.length === 0) return [plainText];

    const targetMap = new Map<string, Entity>();
    targets.forEach((t) => targetMap.set(t.text.toLowerCase(), t.entity));

    const escapedWords = Array.from(targetMap.keys()).map((w) =>
      w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    );
    const entityRegex = new RegExp(`\\b(${escapedWords.join('|')})\\b`, 'gi');

    const nodes: React.ReactNode[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;

    while ((match = entityRegex.exec(plainText)) !== null) {
      const mStart = match.index;
      const mEnd = entityRegex.lastIndex;

      if (entityRegex.lastIndex === match.index) {
        entityRegex.lastIndex++;
      }

      if (mStart > lastIdx) {
        nodes.push(plainText.substring(lastIdx, mStart));
      }

      const matchedWord = match[1];
      const targetEntity = targetMap.get(matchedWord.toLowerCase());

      if (targetEntity) {
        // If matched by ID (e.g. ent_spectrum), display the real name of the entity
        const isIdMatch = targetEntity.id.toLowerCase() === matchedWord.toLowerCase();
        const displayLabel = isIdMatch ? targetEntity.name : matchedWord;

        nodes.push(
          <button
            key={`autolink-${prefix}-${mStart}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNavigateToEntity?.(targetEntity.id);
            }}
            className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline bg-[var(--accent)]/10 px-1 py-0.5 rounded text-[0.95em] transition-all cursor-pointer group"
            title={`${targetEntity.name} (${targetEntity.type}) — Ver Ficha`}
          >
            <span>{displayLabel}</span>
            <ExternalLink size={10} className="opacity-60 group-hover:opacity-100 shrink-0" />
          </button>
        );
      } else {
        nodes.push(matchedWord);
      }

      if (mEnd <= lastIdx) {
        lastIdx++;
        break;
      }
      lastIdx = mEnd;
    }

    if (lastIdx < plainText.length) {
      nodes.push(plainText.substring(lastIdx));
    }

    return nodes;
  } catch (err) {
    return [plainText];
  }
}
