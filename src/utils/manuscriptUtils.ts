import {
  Chapter,
  ChapterStatus,
  ChapterSummary,
  TextAlignment,
  WorkPart,
  WorkStatus,
  WorkType,
  WorkWritingStatEntry,
} from '../types/codex';

export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  romance: 'Romance',
  novela: 'Novela',
  conto: 'Conto',
  coletanea: 'Coletânea',
  roteiro: 'Roteiro',
  cronica: 'Crônica',
  outro: 'Outro',
};

export const WORK_STATUS_LABELS: Record<WorkStatus, string> = {
  planejamento: 'Planejamento',
  em_andamento: 'Em andamento',
  em_revisao: 'Em revisão',
  concluida: 'Concluída',
  arquivada: 'Arquivada',
};

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  nao_iniciado: 'Não iniciado',
  em_escrita: 'Em escrita',
  em_revisao: 'Em revisão',
  concluido: 'Concluído',
};

const VALID_ALIGNMENTS = new Set<TextAlignment>(['left', 'center', 'right', 'justify']);

const ALLOWED_TAGS = new Set([
  'p',
  'div',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'h1',
  'h2',
  'h3',
  'hr',
  'ul',
  'ol',
  'li',
  'blockquote',
]);

const STRIP_WITH_CONTENT_RE = /<(script|style|iframe|object|embed|svg|math|noscript|template|textarea|title)\b[^>]*>[\s\S]*?<\/\1>/gi;
const SELF_CLOSING_DANGEROUS_RE = /<(script|style|iframe|object|embed|svg|link|meta|base|input|form)\b[^>]*\/?>/gi;
const COMMENT_RE = /<!--[\s\S]*?-->/g;

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rsquo;/gi, '’');
}

function escapeHtmlAttrAndText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function extractSafeAlign(attrString: string): TextAlignment | undefined {
  if (!attrString) return undefined;
  const styleMatch = attrString.match(/text-align\s*:\s*(left|center|right|justify)/i);
  if (styleMatch) {
    const val = styleMatch[1].toLowerCase() as TextAlignment;
    if (VALID_ALIGNMENTS.has(val)) return val;
  }
  const alignMatch = attrString.match(/\balign\s*=\s*["']?(left|center|right|justify)["']?/i);
  if (alignMatch) {
    const val = alignMatch[1].toLowerCase() as TextAlignment;
    if (VALID_ALIGNMENTS.has(val)) return val;
  }
  return undefined;
}

/**
 * Sanitiza HTML literário mantendo apenas marcação semântica segura de prosa e formatação editorial.
 * Remove scripts, manipuladores de evento (on*), estilos perigosos, iframes e atributos arbitrários.
 * Funciona tanto no navegador quanto em Node.js.
 */
export function sanitizeManuscriptHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let cleaned = rawHtml
    .replace(COMMENT_RE, '')
    .replace(STRIP_WITH_CONTENT_RE, '')
    .replace(SELF_CLOSING_DANGEROUS_RE, '');

  // Tokenize HTML tags vs text
  const tokens = cleaned.split(/(<[^>]+>)/g);
  const out: string[] = [];
  const openStack: string[] = [];

  const normalizeTag = (rawTagName: string): string => {
    const lower = rawTagName.toLowerCase();
    if (lower === 'div') return 'p';
    if (lower === 'h1') return 'h2';
    if (lower === 'b') return 'strong';
    if (lower === 'i') return 'em';
    return lower;
  };

  for (const token of tokens) {
    if (!token) continue;
    if (!token.startsWith('<') || !token.endsWith('>')) {
      // Plain text segment: neutralize any stray angle brackets and preserve entities
      const safeText = token
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      out.push(safeText);
      continue;
    }

    const tagMatch = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)([\s\S]*?)(\/?)\s*>$/);
    if (!tagMatch) continue;

    const isClosing = tagMatch[1] === '/';
    const rawName = tagMatch[2].toLowerCase();
    const attrString = tagMatch[3] || '';
    const isSelfClosing = tagMatch[4] === '/';

    if (!ALLOWED_TAGS.has(rawName)) {
      continue;
    }

    const tag = normalizeTag(rawName);

    if (tag === 'br' || tag === 'hr') {
      if (!isClosing) {
        out.push(tag === 'hr' ? '<hr />' : '<br />');
      }
      continue;
    }

    if (isClosing) {
      const idx = openStack.lastIndexOf(tag);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop()!;
          out.push(`</${popped}>`);
        }
      }
      continue;
    }

    const isBlockAlignable = tag === 'p' || tag === 'h2' || tag === 'h3' || tag === 'blockquote';
    const align = isBlockAlignable ? extractSafeAlign(attrString) : undefined;
    const styleAttr = align && align !== 'left' ? ` style="text-align: ${align}"` : '';

    if (isSelfClosing) {
      out.push(`<${tag}${styleAttr}></${tag}>`);
    } else {
      openStack.push(tag);
      out.push(`<${tag}${styleAttr}>`);
    }
  }

  while (openStack.length > 0) {
    const popped = openStack.pop()!;
    out.push(`</${popped}>`);
  }

  const joined = out.join('').trim();
  if (!joined) return '';

  // Ensure stray root text without block wrapper gets wrapped neatly if mixed or kept clean
  return joined;
}

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export type ManuscriptBlock =
  | {
      type: 'paragraph';
      align?: TextAlignment;
      runs: InlineRun[];
    }
  | {
      type: 'heading2';
      align?: TextAlignment;
      runs: InlineRun[];
    }
  | {
      type: 'heading3';
      align?: TextAlignment;
      runs: InlineRun[];
    }
  | {
      type: 'blockquote';
      align?: TextAlignment;
      runs: InlineRun[];
    }
  | {
      type: 'separator';
    }
  | {
      type: 'bulletList';
      items: InlineRun[][];
    }
  | {
      type: 'orderedList';
      items: InlineRun[][];
    };

function mergeAdjacentRuns(runs: InlineRun[]): InlineRun[] {
  const merged: InlineRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(r.bold) &&
      Boolean(prev.italic) === Boolean(r.italic) &&
      Boolean(prev.underline) === Boolean(r.underline)
    ) {
      prev.text += r.text;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

function parseInlineRuns(fragment: string): InlineRun[] {
  const tokens = fragment.split(/(<[^>]+>)/g);
  const runs: InlineRun[] = [];
  let boldDepth = 0;
  let italicDepth = 0;
  let underlineDepth = 0;

  for (const token of tokens) {
    if (!token) continue;
    if (token.startsWith('<') && token.endsWith('>')) {
      const m = token.match(/^<\s*(\/?)\s*([a-zA-Z0-9]+)/);
      if (!m) continue;
      const isClose = m[1] === '/';
      const tag = m[2].toLowerCase();
      if (tag === 'br' && !isClose) {
        runs.push({
          text: '\n',
          bold: boldDepth > 0,
          italic: italicDepth > 0,
          underline: underlineDepth > 0,
        });
      } else if (tag === 'strong' || tag === 'b') {
        boldDepth = isClose ? Math.max(0, boldDepth - 1) : boldDepth + 1;
      } else if (tag === 'em' || tag === 'i') {
        italicDepth = isClose ? Math.max(0, italicDepth - 1) : italicDepth + 1;
      } else if (tag === 'u') {
        underlineDepth = isClose ? Math.max(0, underlineDepth - 1) : underlineDepth + 1;
      }
    } else {
      const text = decodeBasicEntities(token);
      if (text) {
        runs.push({
          text,
          bold: boldDepth > 0,
          italic: italicDepth > 0,
          underline: underlineDepth > 0,
        });
      }
    }
  }

  return mergeAdjacentRuns(runs);
}

/**
 * Converte HTML sanitizado em AST tipada de blocos literários para Leitura, DOCX e PDF sem usar dangerouslySetInnerHTML.
 */
export function parseManuscriptBlocks(rawHtml: string): ManuscriptBlock[] {
  const safeHtml = sanitizeManuscriptHtml(rawHtml);
  if (!safeHtml) return [];

  const blocks: ManuscriptBlock[] = [];
  // Match top-level block elements or inline runs between them
  const blockRe =
    /<(h2|h3|p|blockquote|ul|ol)([^>]*)>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushLooseTextAsParagraphs = (chunk: string) => {
    const trimmed = chunk.trim();
    if (!trimmed) return;
    const parts = trimmed.split(/<br\s*\/?>\s*<br\s*\/?>/i);
    for (const part of parts) {
      const runs = parseInlineRuns(part);
      if (runs.some((r) => r.text.trim().length > 0)) {
        blocks.push({ type: 'paragraph', align: 'left', runs });
      }
    }
  };

  while ((match = blockRe.exec(safeHtml)) !== null) {
    if (match.index > lastIndex) {
      pushLooseTextAsParagraphs(safeHtml.slice(lastIndex, match.index));
    }
    lastIndex = blockRe.lastIndex;

    const full = match[0];
    if (/^<hr/i.test(full)) {
      blocks.push({ type: 'separator' });
      continue;
    }

    const tag = (match[1] || 'p').toLowerCase();
    const attrs = match[2] || '';
    const inner = match[3] || '';
    const align = extractSafeAlign(attrs) || 'left';

    if (tag === 'ul' || tag === 'ol') {
      const items: InlineRun[][] = [];
      const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(inner)) !== null) {
        const runs = parseInlineRuns(liMatch[1]);
        items.push(runs.length > 0 ? runs : [{ text: '' }]);
      }
      if (items.length > 0) {
        blocks.push({
          type: tag === 'ul' ? 'bulletList' : 'orderedList',
          items,
        });
      }
      continue;
    }

    // Handle inner <hr> if nested inside a paragraph
    if (/<hr\s*\/?>/i.test(inner)) {
      const segments = inner.split(/<hr\s*\/?>/gi);
      segments.forEach((seg, idx) => {
        const runs = parseInlineRuns(seg);
        if (runs.some((r) => r.text.trim().length > 0)) {
          blocks.push({
            type: tag === 'h2' ? 'heading2' : tag === 'h3' ? 'heading3' : tag === 'blockquote' ? 'blockquote' : 'paragraph',
            align,
            runs,
          });
        }
        if (idx < segments.length - 1) {
          blocks.push({ type: 'separator' });
        }
      });
      continue;
    }

    const runs = parseInlineRuns(inner);
    const blockType: 'paragraph' | 'heading2' | 'heading3' | 'blockquote' =
      tag === 'h2'
        ? 'heading2'
        : tag === 'h3'
        ? 'heading3'
        : tag === 'blockquote'
        ? 'blockquote'
        : 'paragraph';

    if (runs.length === 0) {
      blocks.push({ type: blockType, align, runs: [] });
    } else {
      blocks.push({ type: blockType, align, runs });
    }
  }

  if (lastIndex < safeHtml.length) {
    pushLooseTextAsParagraphs(safeHtml.slice(lastIndex));
  }

  return blocks;
}

/**
 * Converte HTML para texto plano preservando quebras entre blocos e espaçamento correto para contagem de palavras.
 */
export function extractPlainTextFromHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';
  const withBreaks = html
    .replace(/<(script|style|iframe|object|embed|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n* * *\n')
    .replace(/<\/(p|div|h1|h2|h3|li|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeBasicEntities(withBreaks)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface TextMetrics {
  words: number;
  characters: number;
  charactersNoSpaces: number;
}

/**
 * Calcula rapidamente palavras e caracteres a partir do HTML ou texto plano.
 */
export function computeTextMetrics(htmlOrText: string): TextMetrics {
  const plain = extractPlainTextFromHtml(htmlOrText);
  if (!plain) {
    return { words: 0, characters: 0, charactersNoSpaces: 0 };
  }
  const normalizedForChar = plain.replace(/\n/g, '');
  const characters = normalizedForChar.length;
  const charactersNoSpaces = normalizedForChar.replace(/\s+/g, '').length;
  // Match sequences of letters/numbers (including accents/hyphens/apostrophes inside words); ignore standalone punctuation like "* * *" or "—"
  const wordMatches = plain.match(/[\p{L}\p{N}]+(?:['’\-–][\p{L}\p{N}]+)*/gu);
  const words = wordMatches ? wordMatches.length : 0;
  return { words, characters, charactersNoSpaces };
}

/**
 * Valida URLs de capa de obra para evitar esquemas inseguros (javascript:, data:text/html, etc.).
 */
export function sanitizeCoverImageUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export interface OrderedChapterItem<T extends ChapterSummary = Chapter> {
  chapter: T;
  part?: WorkPart;
  chapterNumber: number;
}

/**
 * Ordena capítulos respeitando a hierarquia (capítulos sem parte + partes em ordem -> capítulos da parte em ordem)
 * e calcula a numeração sequencial dinâmica sem usar o número como ID.
 */
export function getOrderedWorkChapters<T extends ChapterSummary = Chapter>(
  parts: WorkPart[],
  chapters: T[]
): OrderedChapterItem<T>[] {
  const sortedParts = [...(parts || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)
  );
  const partIds = new Set(sortedParts.map((p) => p.id));

  const unparted = [...(chapters || [])]
    .filter((c) => !c.partId || !partIds.has(c.partId))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));

  const ordered: OrderedChapterItem<T>[] = [];
  let seq = 1;

  for (const ch of unparted) {
    ordered.push({ chapter: ch, part: undefined, chapterNumber: seq++ });
  }

  for (const part of sortedParts) {
    const partChapters = [...(chapters || [])]
      .filter((c) => c.partId === part.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt));

    for (const ch of partChapters) {
      ordered.push({ chapter: ch, part, chapterNumber: seq++ });
    }
  }

  return ordered;
}

export function getChapterDisplayTitle(
  chapter: Pick<ChapterSummary, 'title'>,
  chapterNumber: number
): string {
  const trimmed = chapter.title?.trim();
  if (trimmed) {
    return `Cap. ${chapterNumber} — ${trimmed}`;
  }
  return `Capítulo ${chapterNumber} (sem título)`;
}

export interface WorkProgressSummary {
  totalWords: number;
  totalChars: number;
  totalChapters: number;
  completedChapters: number;
  inProgressChapters: number;
  notStartedChapters: number;
  completionPercentage: number;
  perChapter: Array<{
    id: string;
    title: string;
    chapterNumber: number;
    status: ChapterStatus;
    wordCount: number;
    charCount: number;
  }>;
}

/**
 * Calcula estatísticas consolidadas da obra.
 * A porcentagem de conclusão usa estritamente capítulos concluídos / total de capítulos.
 */
export function computeWorkProgress(
  chapters: ChapterSummary[],
  parts: WorkPart[] = []
): WorkProgressSummary {
  const ordered = getOrderedWorkChapters(parts, chapters);
  let totalWords = 0;
  let totalChars = 0;
  let completedChapters = 0;
  let inProgressChapters = 0;
  let notStartedChapters = 0;

  const perChapter = ordered.map(({ chapter, chapterNumber }) => {
    const words = Number(chapter.wordCount) || 0;
    const chars = Number(chapter.charCount) || 0;
    totalWords += words;
    totalChars += chars;

    if (chapter.status === 'concluido') {
      completedChapters += 1;
    } else if (chapter.status === 'em_escrita' || chapter.status === 'em_revisao') {
      inProgressChapters += 1;
    } else {
      notStartedChapters += 1;
    }

    return {
      id: chapter.id,
      title: chapter.title?.trim() || `Capítulo ${chapterNumber}`,
      chapterNumber,
      status: chapter.status,
      wordCount: words,
      charCount: chars,
    };
  });

  const totalChapters = ordered.length;
  const completionPercentage =
    totalChapters === 0 ? 0 : Math.round((completedChapters / totalChapters) * 100);

  return {
    totalWords,
    totalChars,
    totalChapters,
    completedChapters,
    inProgressChapters,
    notStartedChapters,
    completionPercentage,
    perChapter,
  };
}

/**
 * Atualiza a série temporal diária de palavras da obra para o gráfico de evolução.
 */
export function recordWorkWritingSnapshot(
  history: WorkWritingStatEntry[] | undefined,
  totalWords: number,
  dateIso?: string
): WorkWritingStatEntry[] {
  const dateKey = (dateIso || new Date().toISOString()).slice(0, 10);
  const existing = Array.isArray(history) ? [...history] : [];
  const idx = existing.findIndex((entry) => entry.date === dateKey);
  const normalizedWords = Math.max(0, Math.round(totalWords));

  if (idx >= 0) {
    existing[idx] = { date: dateKey, words: normalizedWords };
  } else {
    existing.push({ date: dateKey, words: normalizedWords });
  }

  return existing
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);
}

export function normalizePlainParagraphsToHtml(text: string): string {
  const safe = (text || '').trim();
  if (!safe) return '<p></p>';
  return safe
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtmlAttrAndText(para).replace(/\n/g, '<br />')}</p>`)
    .join('');
}
