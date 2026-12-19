import React from 'react';
import { TextAlignment } from '../../../types/codex';
import { InlineRun, ManuscriptBlock, parseManuscriptBlocks } from '../../../utils/manuscriptUtils';

interface ManuscriptBlocksRendererProps {
  html: string;
  className?: string;
  paragraphClassName?: string;
}

function getAlignClass(align?: TextAlignment): string {
  switch (align) {
    case 'center':
      return 'text-center';
    case 'right':
      return 'text-right';
    case 'justify':
      return 'text-justify';
    default:
      return 'text-left';
  }
}

function renderRuns(runs: InlineRun[], keyPrefix: string): React.ReactNode {
  if (!runs || runs.length === 0) {
    return '\u00A0';
  }
  return runs.map((run, idx) => {
    const lines = run.text.split('\n');
    const content = lines.map((line, lineIdx) => (
      <React.Fragment key={`${keyPrefix}_${idx}_${lineIdx}`}>
        {lineIdx > 0 && <br />}
        {line}
      </React.Fragment>
    ));

    let node: React.ReactNode = content;
    if (run.underline) {
      node = <u>{node}</u>;
    }
    if (run.italic) {
      node = <em>{node}</em>;
    }
    if (run.bold) {
      node = <strong>{node}</strong>;
    }
    return <React.Fragment key={`${keyPrefix}_${idx}`}>{node}</React.Fragment>;
  });
}

export const ManuscriptBlocksRenderer: React.FC<ManuscriptBlocksRendererProps> = ({
  html,
  className = '',
  paragraphClassName = '',
}) => {
  const blocks: ManuscriptBlock[] = React.useMemo(() => parseManuscriptBlocks(html || ''), [html]);

  if (blocks.length === 0) {
    return (
      <p className="italic text-[var(--text-muted)] text-sm">
        Este capítulo ainda não possui texto escrito.
      </p>
    );
  }

  return (
    <div className={`space-y-5 ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'separator') {
          return (
            <div
              key={`blk_${idx}`}
              role="separator"
              className="py-4 text-center text-sm tracking-[0.55em] text-[var(--text-muted)] select-none"
            >
              * * *
            </div>
          );
        }

        if (block.type === 'heading2') {
          return (
            <h2
              key={`blk_${idx}`}
              className={`text-xl sm:text-2xl font-bold pt-4 pb-1 codex-theme-heading text-[var(--text-primary)] ${getAlignClass(
                block.align
              )}`}
            >
              {renderRuns(block.runs, `h2_${idx}`)}
            </h2>
          );
        }

        if (block.type === 'heading3') {
          return (
            <h3
              key={`blk_${idx}`}
              className={`text-lg font-semibold pt-2 text-[var(--text-primary)] ${getAlignClass(
                block.align
              )}`}
            >
              {renderRuns(block.runs, `h3_${idx}`)}
            </h3>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={`blk_${idx}`}
              className={`pl-5 pr-2 py-1 italic text-[var(--text-secondary)] border-l-2 border-[var(--border-strong)] ${getAlignClass(
                block.align
              )}`}
            >
              {renderRuns(block.runs, `bq_${idx}`)}
            </blockquote>
          );
        }

        if (block.type === 'bulletList') {
          return (
            <ul key={`blk_${idx}`} className="list-disc pl-6 space-y-2 leading-relaxed">
              {block.items.map((itemRuns, liIdx) => (
                <li key={`ul_${idx}_${liIdx}`}>{renderRuns(itemRuns, `ul_${idx}_${liIdx}`)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === 'orderedList') {
          return (
            <ol key={`blk_${idx}`} className="list-decimal pl-6 space-y-2 leading-relaxed">
              {block.items.map((itemRuns, liIdx) => (
                <li key={`ol_${idx}_${liIdx}`}>{renderRuns(itemRuns, `ol_${idx}_${liIdx}`)}</li>
              ))}
            </ol>
          );
        }

        return (
          <p
            key={`blk_${idx}`}
            className={`leading-[1.85] ${getAlignClass(block.align)} ${paragraphClassName}`}
          >
            {renderRuns(block.runs, `p_${idx}`)}
          </p>
        );
      })}
    </div>
  );
};
