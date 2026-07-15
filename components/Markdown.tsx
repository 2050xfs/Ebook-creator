import React from 'react';

/**
 * Minimal Markdown renderer covering the subset our prompts produce:
 * #/##/### headings, **bold**, *italic*, bulleted and numbered lists, paragraphs.
 * Keeps the app dependency-free (the import map pins CDN packages).
 */

const renderInline = (text: string): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  // Split on bold first, then italics inside the remaining plain segments.
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  parts.forEach((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      nodes.push(<strong key={i} className="text-white font-semibold">{part.slice(2, -2)}</strong>);
    } else {
      const italicParts = part.split(/(\*[^*]+\*)/g);
      italicParts.forEach((seg, j) => {
        if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
          nodes.push(<em key={`${i}-${j}`}>{seg.slice(1, -1)}</em>);
        } else if (seg) {
          nodes.push(<React.Fragment key={`${i}-${j}`}>{seg}</React.Fragment>);
        }
      });
    }
  });
  return nodes;
};

interface Block {
  type: 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'p';
  lines: string[];
}

const parseBlocks = (markdown: string): Block[] => {
  const blocks: Block[] = [];
  const lines = markdown.split('\n');

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', lines: [trimmed.slice(4)] });
    } else if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', lines: [trimmed.slice(3)] });
    } else if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', lines: [trimmed.slice(2)] });
    } else if (/^[-*]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^[-*]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ul') last.lines.push(item);
      else blocks.push({ type: 'ul', lines: [item] });
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      const item = trimmed.replace(/^\d+[.)]\s+/, '');
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ol') last.lines.push(item);
      else blocks.push({ type: 'ol', lines: [item] });
    } else if (trimmed === '---') {
      continue;
    } else {
      blocks.push({ type: 'p', lines: [trimmed] });
    }
  }
  return blocks;
};

export const Markdown: React.FC<{ content: string; className?: string }> = ({ content, className = '' }) => {
  const blocks = parseBlocks(content);
  return (
    <div className={`space-y-4 ${className}`}>
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'h1':
            return <h1 key={i} className="text-3xl font-bold text-white mt-6">{renderInline(block.lines[0])}</h1>;
          case 'h2':
            return <h2 key={i} className="text-2xl font-bold text-white mt-6">{renderInline(block.lines[0])}</h2>;
          case 'h3':
            return <h3 key={i} className="text-lg font-semibold text-indigo-300 mt-5">{renderInline(block.lines[0])}</h3>;
          case 'ul':
            return (
              <ul key={i} className="list-disc pl-6 space-y-1.5 text-slate-300">
                {block.lines.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="list-decimal pl-6 space-y-1.5 text-slate-300">
                {block.lines.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
              </ol>
            );
          default:
            return <p key={i} className="text-slate-300 leading-relaxed">{renderInline(block.lines[0])}</p>;
        }
      })}
    </div>
  );
};
