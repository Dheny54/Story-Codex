import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  TextRun,
} from 'docx';
import { jsPDF } from 'jspdf';
import {
  Chapter,
  LiteraryWork,
  TextAlignment,
  WorkPart,
} from '../types/codex';
import {
  getOrderedWorkChapters,
  InlineRun,
  ManuscriptBlock,
  OrderedChapterItem,
  parseManuscriptBlocks,
  WORK_TYPE_LABELS,
} from '../utils/manuscriptUtils';
import { sanitizeFilename } from './exportService';

export type ManuscriptExportScope = 'work' | 'chapter' | 'selected';
export type ManuscriptExportFormat = 'docx' | 'pdf';

export interface ManuscriptExportOptions {
  work: LiteraryWork;
  parts: WorkPart[];
  chapters: Chapter[];
  scope: ManuscriptExportScope;
  chapterId?: string;
  selectedChapterIds?: string[];
  includeCoverPage?: boolean;
}

interface ExportGroup {
  part?: WorkPart;
  items: OrderedChapterItem<Chapter>[];
}

function resolveChaptersForExport(options: ManuscriptExportOptions): {
  orderedSelected: OrderedChapterItem<Chapter>[];
  groups: ExportGroup[];
} {
  const allOrdered = getOrderedWorkChapters(options.parts || [], options.chapters || []);
  let orderedSelected: OrderedChapterItem<Chapter>[];

  if (options.scope === 'chapter' && options.chapterId) {
    orderedSelected = allOrdered.filter((item) => item.chapter.id === options.chapterId);
  } else if (options.scope === 'selected' && Array.isArray(options.selectedChapterIds)) {
    const idSet = new Set(options.selectedChapterIds);
    orderedSelected = allOrdered.filter((item) => idSet.has(item.chapter.id));
  } else {
    orderedSelected = allOrdered;
  }

  const groups: ExportGroup[] = [];
  for (const item of orderedSelected) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && (lastGroup.part?.id || '') === (item.part?.id || '')) {
      lastGroup.items.push(item);
    } else {
      groups.push({ part: item.part, items: [item] });
    }
  }

  return { orderedSelected, groups };
}

function mapDocxAlignment(align?: TextAlignment) {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    default:
      return AlignmentType.LEFT;
  }
}

function runsToDocxChildren(runs: InlineRun[], sizeHalfPts = 24): TextRun[] {
  if (!runs || runs.length === 0) {
    return [new TextRun({ text: '', size: sizeHalfPts, font: 'Georgia' })];
  }
  const result: TextRun[] = [];
  for (const run of runs) {
    const lines = run.text.split('\n');
    lines.forEach((line, idx) => {
      if (idx > 0) {
        result.push(new TextRun({ break: 1, font: 'Georgia', size: sizeHalfPts }));
      }
      if (line.length > 0 || lines.length === 1) {
        result.push(
          new TextRun({
            text: line,
            bold: Boolean(run.bold),
            italics: Boolean(run.italic),
            underline: run.underline ? {} : undefined,
            font: 'Georgia',
            size: sizeHalfPts,
          })
        );
      }
    });
  }
  return result;
}

function blockToDocxParagraphs(block: ManuscriptBlock): Paragraph[] {
  if (block.type === 'separator') {
    return [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 240 },
        children: [
          new TextRun({
            text: '*   *   *',
            font: 'Georgia',
            size: 24,
            bold: true,
          }),
        ],
      }),
    ];
  }

  if (block.type === 'heading2') {
    return [
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: mapDocxAlignment(block.align),
        spacing: { before: 280, after: 140 },
        children: runsToDocxChildren(block.runs, 28),
      }),
    ];
  }

  if (block.type === 'heading3') {
    return [
      new Paragraph({
        heading: HeadingLevel.HEADING_3,
        alignment: mapDocxAlignment(block.align),
        spacing: { before: 220, after: 110 },
        children: runsToDocxChildren(block.runs, 25),
      }),
    ];
  }

  if (block.type === 'blockquote') {
    return [
      new Paragraph({
        alignment: mapDocxAlignment(block.align),
        indent: { left: 560, right: 360 },
        spacing: { before: 140, after: 140, line: 340 },
        children: runsToDocxChildren(
          block.runs.map((r) => ({ ...r, italic: r.italic ?? true })),
          23
        ),
      }),
    ];
  }

  if (block.type === 'bulletList' || block.type === 'orderedList') {
    if (block.type === 'bulletList') {
      return block.items.map(
        (itemRuns) =>
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 60, after: 80, line: 340 },
            children: runsToDocxChildren(itemRuns, 24),
          })
      );
    }
    return block.items.map(
      (itemRuns, idx) =>
        new Paragraph({
          indent: { left: 420 },
          spacing: { before: 60, after: 80, line: 340 },
          children: [
            new TextRun({ text: `${idx + 1}. `, bold: true, font: 'Georgia', size: 24 }),
            ...runsToDocxChildren(itemRuns, 24),
          ],
        })
    );
  }

  return [
    new Paragraph({
      alignment: mapDocxAlignment(block.align),
      spacing: { before: 0, after: 160, line: 360 },
      children: runsToDocxChildren(block.runs, 24),
    }),
  ];
}

/**
 * Gera um documento DOCX literário válido contendo apenas a obra/capítulos selecionados.
 * Nunca inclui notas internas, planejamento, referências nem fichas da enciclopédia.
 */
export async function buildManuscriptDocxBytes(
  options: ManuscriptExportOptions
): Promise<Uint8Array> {
  const { orderedSelected, groups } = resolveChaptersForExport(options);
  if (orderedSelected.length === 0) {
    throw new Error('Nenhum capítulo disponível para exportação.');
  }

  const children: Paragraph[] = [];
  const includeCover = options.includeCoverPage !== false && options.scope !== 'chapter';

  if (includeCover) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 1400, after: 200 },
        children: [
          new TextRun({
            text: (WORK_TYPE_LABELS[options.work.type] || 'Obra Literária').toUpperCase(),
            font: 'Georgia',
            size: 20,
            color: '666666',
          }),
        ],
      }),
      new Paragraph({
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { before: 200, after: 220 },
        children: [
          new TextRun({
            text: options.work.title || 'Obra sem título',
            bold: true,
            font: 'Georgia',
            size: 48,
          }),
        ],
      })
    );

    if (options.work.subtitle?.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 360 },
          children: [
            new TextRun({
              text: options.work.subtitle.trim(),
              italics: true,
              font: 'Georgia',
              size: 28,
              color: '555555',
            }),
          ],
        })
      );
    }

    if (options.work.synopsis?.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          indent: { left: 720, right: 720 },
          spacing: { before: 480, after: 200, line: 340 },
          children: [
            new TextRun({
              text: options.work.synopsis.trim(),
              italics: true,
              font: 'Georgia',
              size: 22,
              color: '444444',
            }),
          ],
        })
      );
    }

    children.push(new Paragraph({ children: [new PageBreak()] }));
  }

  groups.forEach((group, groupIdx) => {
    if (group.part) {
      if (groupIdx > 0) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { before: 960, after: 220 },
          children: [
            new TextRun({
              text: group.part.title,
              bold: true,
              font: 'Georgia',
              size: 36,
            }),
          ],
        })
      );
      if (group.part.description?.trim()) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            indent: { left: 560, right: 560 },
            spacing: { before: 120, after: 480, line: 340 },
            children: [
              new TextRun({
                text: group.part.description.trim(),
                italics: true,
                font: 'Georgia',
                size: 22,
                color: '555555',
              }),
            ],
          })
        );
      }
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    group.items.forEach((item, itemIdx) => {
      if ((groupIdx > 0 && !group.part) || itemIdx > 0) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }

      const chapterHeading = item.chapter.title?.trim()
        ? `Capítulo ${item.chapterNumber} — ${item.chapter.title.trim()}`
        : `Capítulo ${item.chapterNumber}`;

      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 320, after: 80 },
          children: [
            new TextRun({
              text: `CAPÍTULO ${item.chapterNumber}`,
              font: 'Georgia',
              size: 18,
              color: '777777',
            }),
          ],
        }),
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 420 },
          children: [
            new TextRun({
              text: item.chapter.title?.trim() || `Capítulo ${item.chapterNumber}`,
              bold: true,
              font: 'Georgia',
              size: 32,
            }),
          ],
        })
      );

      // Evita unused var lint on chapterHeading while keeping semantic clarity
      void chapterHeading;

      const blocks = parseManuscriptBlocks(item.chapter.content || '');
      if (blocks.length === 0) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 160 },
            children: [new TextRun({ text: '', font: 'Georgia', size: 24 })],
          })
        );
      } else {
        for (const block of blocks) {
          children.push(...blockToDocxParagraphs(block));
        }
      }
    });
  });

  const doc = new Document({
    title: options.work.title,
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,
              bottom: 1440,
              left: 1440,
              right: 1440,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: options.work.title || '',
                    font: 'Georgia',
                    size: 18,
                    italics: true,
                    color: '888888',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: 'Georgia',
                    size: 18,
                    color: '777777',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const ab = await Packer.toArrayBuffer(doc);
  return new Uint8Array(ab);
}

function toPdfSafeText(text: string): string {
  // Normaliza pontuação tipográfica comum e remove caracteres fora do plano BMP básico suportado por fontes Type1 WinAnsi
  return (text || '')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function getFontStyleForRun(run: InlineRun): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (run.bold && run.italic) return 'bolditalic';
  if (run.bold) return 'bold';
  if (run.italic) return 'italic';
  return 'normal';
}

interface PdfStyledSegment {
  text: string;
  style: 'normal' | 'bold' | 'italic' | 'bolditalic';
  underline?: boolean;
}

/**
 * Gera um arquivo PDF editorial em layout de leitura/impressão com margens adequadas,
 * títulos de obra/partes/capítulos, formatação preservada, quebras de página e numeração.
 * Nunca inclui notas internas, planejamento, referências nem fichas da enciclopédia.
 */
export function buildManuscriptPdfBytes(options: ManuscriptExportOptions): Uint8Array {
  const { orderedSelected, groups } = resolveChaptersForExport(options);
  if (orderedSelected.length === 0) {
    throw new Error('Nenhum capítulo disponível para exportação.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: false,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginLeft = 25;
  const marginRight = 25;
  const marginTop = 26;
  const marginBottom = 24;
  const contentWidth = pageWidth - marginLeft - marginRight;
  const contentBottom = pageHeight - marginBottom;

  let cursorY = marginTop;
  let isCoverOnCurrentPage = false;

  const startNewPage = () => {
    doc.addPage();
    cursorY = marginTop;
    isCoverOnCurrentPage = false;
  };

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > contentBottom) {
      startNewPage();
    }
  };

  const drawStyledRuns = (
    runs: InlineRun[],
    opts: {
      fontSize: number;
      lineHeightMm: number;
      align?: TextAlignment;
      indentLeft?: number;
      indentRight?: number;
      forceItalic?: boolean;
      color?: [number, number, number];
    }
  ) => {
    const leftX = marginLeft + (opts.indentLeft || 0);
    const maxW = contentWidth - (opts.indentLeft || 0) - (opts.indentRight || 0);
    const [rCol, gCol, bCol] = opts.color || [32, 32, 36];
    doc.setFontSize(opts.fontSize);
    doc.setTextColor(rCol, gCol, bCol);

    // Split runs into hard lines (explicit \n), then wrap words cleanly preserving style
    type WordToken = { word: string; style: 'normal' | 'bold' | 'italic' | 'bolditalic'; underline?: boolean };
    const hardLines: WordToken[][] = [[]];

    for (const run of runs) {
      const style = getFontStyleForRun({
        ...run,
        italic: opts.forceItalic ? true : run.italic,
      });
      const safe = toPdfSafeText(run.text);
      const parts = safe.split('\n');
      parts.forEach((part, pIdx) => {
        if (pIdx > 0) hardLines.push([]);
        const tokens = part.match(/\S+|\s+/g) || [];
        for (const tok of tokens) {
          hardLines[hardLines.length - 1].push({
            word: tok,
            style,
            underline: run.underline,
          });
        }
      });
    }

    for (const lineTokens of hardLines) {
      if (lineTokens.length === 0) {
        ensureSpace(opts.lineHeightMm);
        cursorY += opts.lineHeightMm * 0.7;
        continue;
      }

      // Wrap lineTokens into visual lines fitting maxW
      const wrappedLines: Array<Array<PdfStyledSegment & { width: number }>> = [[]];
      let currentWidth = 0;

      for (const tok of lineTokens) {
        doc.setFont('times', tok.style);
        const w = doc.getTextWidth(tok.word);
        const currentLine = wrappedLines[wrappedLines.length - 1];
        const isWhitespace = /^\s+$/.test(tok.word);

        if (currentLine.length === 0 && isWhitespace) {
          continue;
        }

        if (currentLine.length > 0 && !isWhitespace && currentWidth + w > maxW) {
          // Trim trailing space on previous line
          while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
            currentLine.pop();
          }
          wrappedLines.push([{ text: tok.word, style: tok.style, underline: tok.underline, width: w }]);
          currentWidth = w;
        } else {
          currentLine.push({ text: tok.word, style: tok.style, underline: tok.underline, width: w });
          currentWidth += w;
        }
      }

      for (let lineIdx = 0; lineIdx < wrappedLines.length; lineIdx++) {
        const segs = wrappedLines[lineIdx];
        while (segs.length > 0 && /^\s+$/.test(segs[segs.length - 1].text)) {
          segs.pop();
        }
        if (segs.length === 0) continue;

        ensureSpace(opts.lineHeightMm);
        const totalLineWidth = segs.reduce((acc, s) => acc + s.width, 0);
        let drawX = leftX;
        if (opts.align === 'center') {
          drawX = leftX + Math.max(0, (maxW - totalLineWidth) / 2);
        } else if (opts.align === 'right') {
          drawX = leftX + Math.max(0, maxW - totalLineWidth);
        }

        const isLastVisualLine = lineIdx === wrappedLines.length - 1;
        let extraSpaceGap = 0;
        const spaceSegmentsCount = segs.filter((s) => /^\s+$/.test(s.text)).length;
        if (opts.align === 'justify' && !isLastVisualLine && spaceSegmentsCount > 0) {
          const remaining = maxW - totalLineWidth;
          if (remaining > 0 && remaining < maxW * 0.35) {
            extraSpaceGap = remaining / spaceSegmentsCount;
          }
        }

        const mergedSegs: Array<PdfStyledSegment & { width: number }> = [];
        for (const seg of segs) {
          const prev = mergedSegs[mergedSegs.length - 1];
          if (
            extraSpaceGap === 0 &&
            prev &&
            prev.style === seg.style &&
            Boolean(prev.underline) === Boolean(seg.underline)
          ) {
            prev.text += seg.text;
            prev.width += seg.width;
          } else {
            mergedSegs.push({ ...seg });
          }
        }

        for (const seg of mergedSegs) {
          doc.setFont('times', seg.style);
          doc.text(seg.text, drawX, cursorY);
          if (seg.underline && !/^\s+$/.test(seg.text)) {
            doc.setDrawColor(rCol, gCol, bCol);
            doc.setLineWidth(0.2);
            doc.line(drawX, cursorY + 0.7, drawX + seg.width, cursorY + 0.7);
          }
          const isSpace = /^\s+$/.test(seg.text);
          drawX += seg.width + (isSpace ? extraSpaceGap : 0);
        }

        cursorY += opts.lineHeightMm;
      }
    }
  };

  const includeCover = options.includeCoverPage !== false && options.scope !== 'chapter';
  if (includeCover) {
    isCoverOnCurrentPage = true;
    cursorY = pageHeight * 0.32;
    drawStyledRuns(
      [{ text: (WORK_TYPE_LABELS[options.work.type] || 'Obra Literária').toUpperCase() }],
      { fontSize: 10, lineHeightMm: 6, align: 'center', color: [110, 110, 115] }
    );
    cursorY += 4;
    drawStyledRuns([{ text: options.work.title || 'Obra sem título', bold: true }], {
      fontSize: 24,
      lineHeightMm: 10,
      align: 'center',
      color: [20, 20, 24],
    });
    if (options.work.subtitle?.trim()) {
      cursorY += 3;
      drawStyledRuns([{ text: options.work.subtitle.trim(), italic: true }], {
        fontSize: 14,
        lineHeightMm: 7,
        align: 'center',
        color: [85, 85, 92],
      });
    }
    if (options.work.synopsis?.trim()) {
      cursorY += 12;
      drawStyledRuns([{ text: options.work.synopsis.trim(), italic: true }], {
        fontSize: 11,
        lineHeightMm: 5.6,
        align: 'center',
        indentLeft: 12,
        indentRight: 12,
        color: [75, 75, 82],
      });
    }
    startNewPage();
  }

  groups.forEach((group, groupIdx) => {
    if (group.part) {
      if (groupIdx > 0 || !includeCover) {
        if (groupIdx > 0) startNewPage();
      }
      cursorY = pageHeight * 0.36;
      drawStyledRuns([{ text: group.part.title, bold: true }], {
        fontSize: 19,
        lineHeightMm: 9,
        align: 'center',
        color: [24, 24, 28],
      });
      if (group.part.description?.trim()) {
        cursorY += 4;
        drawStyledRuns([{ text: group.part.description.trim(), italic: true }], {
          fontSize: 11.5,
          lineHeightMm: 6,
          align: 'center',
          indentLeft: 10,
          indentRight: 10,
          color: [90, 90, 96],
        });
      }
      startNewPage();
    }

    group.items.forEach((item, itemIdx) => {
      if ((groupIdx > 0 && !group.part) || itemIdx > 0) {
        startNewPage();
      }

      cursorY += 6;
      drawStyledRuns([{ text: `CAPÍTULO ${item.chapterNumber}` }], {
        fontSize: 9.5,
        lineHeightMm: 5,
        align: 'center',
        color: [115, 115, 122],
      });
      cursorY += 2;
      drawStyledRuns(
        [{ text: item.chapter.title?.trim() || `Capítulo ${item.chapterNumber}`, bold: true }],
        {
          fontSize: 16.5,
          lineHeightMm: 7.8,
          align: 'center',
          color: [20, 20, 24],
        }
      );
      cursorY += 8;

      const blocks = parseManuscriptBlocks(item.chapter.content || '');
      for (const block of blocks) {
        if (block.type === 'separator') {
          ensureSpace(10);
          cursorY += 2;
          drawStyledRuns([{ text: '*   *   *', bold: true }], {
            fontSize: 11,
            lineHeightMm: 6,
            align: 'center',
            color: [90, 90, 96],
          });
          cursorY += 3;
          continue;
        }

        if (block.type === 'heading2') {
          cursorY += 3;
          drawStyledRuns(block.runs, {
            fontSize: 13.5,
            lineHeightMm: 6.5,
            align: block.align || 'left',
          });
          cursorY += 2;
          continue;
        }

        if (block.type === 'heading3') {
          cursorY += 2;
          drawStyledRuns(block.runs, {
            fontSize: 12,
            lineHeightMm: 6,
            align: block.align || 'left',
          });
          cursorY += 1.5;
          continue;
        }

        if (block.type === 'blockquote') {
          drawStyledRuns(block.runs, {
            fontSize: 11,
            lineHeightMm: 5.6,
            align: block.align || 'left',
            indentLeft: 10,
            indentRight: 6,
            forceItalic: true,
            color: [65, 65, 72],
          });
          cursorY += 2.5;
          continue;
        }

        if (block.type === 'bulletList' || block.type === 'orderedList') {
          if (block.type === 'bulletList') {
            for (const itemRuns of block.items) {
              drawStyledRuns([{ text: '- ' }, ...itemRuns], {
                fontSize: 11.5,
                lineHeightMm: 5.8,
                indentLeft: 6,
              });
            }
          } else {
            block.items.forEach((itemRuns, listIdx) => {
              drawStyledRuns([{ text: `${listIdx + 1}. `, bold: true }, ...itemRuns], {
                fontSize: 11.5,
                lineHeightMm: 5.8,
                indentLeft: 6,
              });
            });
          }
          cursorY += 2.5;
          continue;
        }

        drawStyledRuns(block.runs, {
          fontSize: 11.5,
          lineHeightMm: 6,
          align: block.align || 'left',
        });
        cursorY += 2.8;
      }
    });
  });

  void isCoverOnCurrentPage;

  // Add subtle header & page numbers (skipping cover page 1 if cover is enabled)
  const totalPages = doc.getNumberOfPages();
  const safeWorkHeader = toPdfSafeText(options.work.title || '');
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    if (includeCover && pageNum === 1) continue;
    doc.setPage(pageNum);
    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(135, 135, 140);
    if (safeWorkHeader) {
      doc.text(safeWorkHeader, pageWidth - marginRight, 14, { align: 'right' });
    }
    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    doc.text(String(includeCover ? pageNum - 1 : pageNum), pageWidth / 2, pageHeight - 12, {
      align: 'center',
    });
  }

  const ab = doc.output('arraybuffer');
  return new Uint8Array(ab);
}

function triggerBinaryDownload(filename: string, bytes: Uint8Array, mimeType: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(url);
  }, 1000);
}

function resolveExportFilename(options: ManuscriptExportOptions, ext: 'docx' | 'pdf'): string {
  const baseWork = sanitizeFilename(options.work.title || 'obra');
  if (options.scope === 'chapter' && options.chapterId) {
    const ch = options.chapters.find((c) => c.id === options.chapterId);
    const chSlug = sanitizeFilename(ch?.title || 'capitulo');
    return `${baseWork}_${chSlug}.${ext}`;
  }
  if (options.scope === 'selected') {
    return `${baseWork}_selecao.${ext}`;
  }
  return `${baseWork}.${ext}`;
}

export async function exportManuscriptToDocx(options: ManuscriptExportOptions): Promise<Uint8Array> {
  const bytes = await buildManuscriptDocxBytes(options);
  triggerBinaryDownload(
    resolveExportFilename(options, 'docx'),
    bytes,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  return bytes;
}

export async function exportManuscriptToPdf(options: ManuscriptExportOptions): Promise<Uint8Array> {
  const bytes = buildManuscriptPdfBytes(options);
  triggerBinaryDownload(resolveExportFilename(options, 'pdf'), bytes, 'application/pdf');
  return bytes;
}
