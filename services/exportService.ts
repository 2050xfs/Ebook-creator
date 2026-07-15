import { jsPDF, GState } from "jspdf";
import {
  Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel,
  AlignmentType, PageBreak, Header, Footer, PageNumber
} from "docx";
import { AssetPackage } from "../types";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const base64ToUint8Array = (base64: string) => {
  const binaryString = window.atob(base64.split(',')[1]);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

const getImageType = (base64: string) => base64.startsWith('data:image/png') ? 'PNG' : 'JPEG';

const safeFilename = (name: string) => name.replace(/[^a-z0-9]/gi, '_').replace(/_+/g, '_').toLowerCase();

const downloadBlob = (blob: Blob, filename: string) => {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
};

const licenseText = (title: string) => [
  `This copy of "${title}" is licensed for the personal use of the original purchaser.`,
  `You may print one copy for your own use. You may not resell, redistribute, or share this book or its bonuses in any form without written permission from the publisher.`,
  `The information in this book is provided for educational purposes only and does not constitute professional, legal, or financial advice. Results described are examples, not guarantees.`,
  `© ${new Date().getFullYear()} All rights reserved.`
];

/** A word with an inline style, used for rich word-wrapping in the PDF. */
interface StyledWord { text: string; bold: boolean; }

const tokenizeInline = (line: string): StyledWord[] => {
  const words: StyledWord[] = [];
  for (const part of line.split(/(\*\*[^*]+\*\*)/g)) {
    if (!part) continue;
    const bold = part.startsWith('**') && part.endsWith('**');
    const clean = (bold ? part.slice(2, -2) : part).replace(/\*/g, '');
    for (const w of clean.split(/\s+/)) {
      if (w) words.push({ text: w, bold });
    }
  }
  return words;
};

type MdBlock =
  | { type: 'h2' | 'h3'; text: string }
  | { type: 'bullet' | 'numbered'; text: string; marker: string }
  | { type: 'p'; text: string };

const parseMarkdownBlocks = (markdown: string): MdBlock[] => {
  const blocks: MdBlock[] = [];
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (!line || line === '---') continue;
    if (line.startsWith('### ')) blocks.push({ type: 'h3', text: line.slice(4) });
    else if (line.startsWith('## ')) blocks.push({ type: 'h2', text: line.slice(3) });
    else if (line.startsWith('# ')) blocks.push({ type: 'h2', text: line.slice(2) });
    else if (/^[-*]\s+/.test(line)) blocks.push({ type: 'bullet', text: line.replace(/^[-*]\s+/, ''), marker: '•' });
    else if (/^\d+[.)]\s+/.test(line)) {
      const marker = line.match(/^(\d+)[.)]/)?.[1] ?? '1';
      blocks.push({ type: 'numbered', text: line.replace(/^\d+[.)]\s+/, ''), marker: `${marker}.` });
    }
    else blocks.push({ type: 'p', text: line });
  }
  return blocks;
};

// ---------------------------------------------------------------------------
// PDF export
// ---------------------------------------------------------------------------

export const exportPDF = async (asset: AssetPackage) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 22;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - margin - 6;

  let pageNumber = 1;

  const addPageDecorations = () => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(150, 150, 150);
    doc.text(asset.title.substring(0, 60), margin, 14);
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.2);
    doc.line(margin, 17, pageWidth - margin, 17);
    doc.text(`${pageNumber}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
  };

  const newPage = (decorated = true) => {
    doc.addPage();
    pageNumber++;
    if (decorated) addPageDecorations();
    return 30;
  };

  /** Move to a new page when the cursor passes the bottom limit. */
  const ensureSpace = (y: number, needed = 0) => (y + needed > bottomLimit ? newPage() : y);

  /** Write a paragraph with inline bold support and word-wrap. Returns the new Y. */
  const writeRich = (line: string, y: number, opts: { x?: number; fontSize?: number; lineHeight?: number; color?: [number, number, number]; hangingMarker?: string } = {}) => {
    const { x = margin, fontSize = 10.5, lineHeight = 5.4, color = [45, 45, 45], hangingMarker } = opts;
    const words = tokenizeInline(line);
    if (words.length === 0) return y;

    doc.setFontSize(fontSize);
    doc.setTextColor(...color);

    let indent = 0;
    y = ensureSpace(y, lineHeight);
    if (hangingMarker) {
      doc.setFont("helvetica", "normal");
      doc.text(hangingMarker, x, y);
      indent = doc.getTextWidth(hangingMarker) + 2;
    }

    let cursorX = x + indent;
    const maxX = x + (contentWidth - (x - margin));
    for (const word of words) {
      doc.setFont("helvetica", word.bold ? "bold" : "normal");
      const w = doc.getTextWidth(word.text);
      if (cursorX + w > maxX && cursorX > x + indent) {
        y = ensureSpace(y + lineHeight, 0);
        cursorX = x + indent;
      }
      doc.text(word.text, cursorX, y);
      cursorX += w + doc.getTextWidth(' ');
    }
    return y + lineHeight;
  };

  const writeHeading = (text: string, y: number, size: number, color: [number, number, number] = [15, 23, 42]) => {
    y = ensureSpace(y, size * 0.6 + 6);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text.replace(/\*\*/g, ''), contentWidth);
    doc.text(lines, margin, y);
    return y + lines.length * (size * 0.42) + 3;
  };

  const writeMarkdown = (markdown: string, y: number) => {
    for (const block of parseMarkdownBlocks(markdown)) {
      switch (block.type) {
        case 'h2':
          y = writeHeading(block.text, y + 4, 15);
          break;
        case 'h3':
          y = writeHeading(block.text, y + 3, 12.5, [67, 56, 202]);
          break;
        case 'bullet':
        case 'numbered':
          y = writeRich(block.text, y, { x: margin + 4, hangingMarker: block.marker });
          break;
        default:
          y = writeRich(block.text, y) + 2.2;
      }
    }
    return y;
  };

  // --- PAGE 1: COVER ---
  if (asset.coverImageBase64) {
    try {
      doc.addImage(asset.coverImageBase64, getImageType(asset.coverImageBase64), 0, 0, pageWidth, pageHeight);
      doc.setFillColor(2, 6, 23);
      doc.setGState(new GState({ opacity: 0.55 }));
      doc.rect(0, 0, pageWidth, pageHeight, 'F');
      doc.setGState(new GState({ opacity: 1 }));
    } catch (e) { console.warn("Cover image error", e); }
  } else {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  const titleLines = doc.splitTextToSize(asset.title, pageWidth - 44);
  doc.text(titleLines, pageWidth / 2, pageHeight / 2 - 24, { align: 'center' });

  doc.setDrawColor(129, 140, 248);
  doc.setLineWidth(0.8);
  const dividerY = pageHeight / 2 - 24 + titleLines.length * 12 + 4;
  doc.line(pageWidth / 2 - 22, dividerY, pageWidth / 2 + 22, dividerY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  const subtitleLines = doc.splitTextToSize(asset.subtitle || "", pageWidth - 60);
  doc.text(subtitleLines, pageWidth / 2, dividerY + 12, { align: 'center' });

  // --- TABLE OF CONTENTS (reserve the page; fill after chapter pages are known) ---
  const tocPage = pageNumber + 1;
  newPage();

  // --- LICENSE PAGE ---
  let y = newPage();
  y = writeHeading("License & Disclaimer", y + 10, 18);
  y += 4;
  for (const para of licenseText(asset.title)) {
    y = writeRich(para, y, { fontSize: 10, color: [90, 90, 90] }) + 3;
  }

  // --- CHAPTERS ---
  const chapterPages: { title: string; page: number }[] = [];
  asset.chapters.forEach((chapter, index) => {
    y = newPage();
    chapterPages.push({ title: chapter.title, page: pageNumber });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(99, 102, 241);
    doc.text(`CHAPTER ${index + 1}`, margin, y);
    y = writeHeading(chapter.title, y + 8, 20);
    doc.setDrawColor(99, 102, 241);
    doc.setLineWidth(0.6);
    doc.line(margin, y, margin + 24, y);
    y += 8;

    y = writeMarkdown(chapter.content, y);
  });

  // --- BONUSES PAGE ---
  const stack = asset.valueStack;
  const bonusesPage = pageNumber + 1;
  y = newPage();
  y = writeHeading("Your Included Bonuses", y + 8, 20);
  y = writeRich(`Your purchase includes the complete value stack — a total value of **${stack.totalValue || 'hundreds of dollars'}**.`, y + 2) + 4;

  y = writeHeading(`Workbook: ${stack.workbook.title}`, y + 2, 13, [67, 56, 202]);
  y = writeRich(stack.workbook.description, y) + 1;
  y = writeRich(`**Value: ${stack.workbook.value}**`, y) + 4;
  for (const section of stack.workbook.sections) {
    y = writeRich(section, y, { x: margin + 4, hangingMarker: '•' });
  }
  y += 4;

  for (const bonus of stack.bonuses) {
    y = ensureSpace(y, 20);
    y = writeHeading(`${bonus.title}`, y + 2, 12.5, [67, 56, 202]);
    y = writeRich(bonus.description, y) + 1;
    y = writeRich(`**Value: ${bonus.value}**`, y) + 3;
  }

  // --- OTO / UPGRADE PAGE ---
  y = newPage();
  y = writeHeading("Ready for the Next Level?", y + 8, 20);
  y = ensureSpace(y, 70);
  const boxTop = y;
  y += 10;
  y = writeHeading(stack.oto.title, y, 15, [67, 56, 202]);
  y = writeRich(stack.oto.description, y + 1) + 3;
  for (const bullet of stack.oto.bullets) {
    y = writeRich(bullet, y, { x: margin + 4, hangingMarker: '✓' });
  }
  y += 3;
  y = writeRich(`**Today only: ${stack.oto.price}** (normally ${stack.oto.originalPrice})`, y, { fontSize: 12 });
  doc.setDrawColor(99, 102, 241);
  doc.setLineWidth(0.8);
  doc.roundedRect(margin - 4, boxTop - 4, contentWidth + 8, y - boxTop + 8, 3, 3);

  // --- FILL IN THE TOC ---
  doc.setPage(tocPage);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(15, 23, 42);
  doc.text("Contents", margin, 40);
  let tocY = 56;
  const tocEntry = (label: string, page: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(11);
    doc.setTextColor(45, 45, 45);
    const labelLines = doc.splitTextToSize(label, contentWidth - 20);
    doc.text(labelLines[0], margin, tocY);
    doc.setTextColor(120, 120, 120);
    doc.text(String(page), pageWidth - margin, tocY, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(margin + doc.getTextWidth(labelLines[0]) + 3, tocY - 1, pageWidth - margin - 8, tocY - 1);
    tocY += 9;
  };
  chapterPages.forEach((c, i) => tocEntry(`${i + 1}.  ${c.title}`, c.page));
  tocEntry("Your Included Bonuses", bonusesPage, true);

  doc.save(`${safeFilename(asset.title || asset.keyword)}_ebook.pdf`);
};

// ---------------------------------------------------------------------------
// DOCX export
// ---------------------------------------------------------------------------

/** Convert a markdown inline string into docx TextRuns with bold support. */
const inlineRuns = (text: string, opts: { size?: number; color?: string } = {}) =>
  text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map(part => {
    const bold = part.startsWith('**') && part.endsWith('**');
    return new TextRun({
      text: (bold ? part.slice(2, -2) : part).replace(/\*/g, ''),
      bold,
      size: opts.size,
      color: opts.color,
    });
  });

const markdownToDocxParagraphs = (markdown: string): Paragraph[] => {
  const paragraphs: Paragraph[] = [];
  for (const block of parseMarkdownBlocks(markdown)) {
    switch (block.type) {
      case 'h2':
        paragraphs.push(new Paragraph({ children: inlineRuns(block.text), heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 } }));
        break;
      case 'h3':
        paragraphs.push(new Paragraph({ children: inlineRuns(block.text), heading: HeadingLevel.HEADING_3, spacing: { before: 220, after: 100 } }));
        break;
      case 'bullet':
        paragraphs.push(new Paragraph({ children: inlineRuns(block.text), bullet: { level: 0 }, spacing: { after: 60 } }));
        break;
      case 'numbered':
        paragraphs.push(new Paragraph({ children: [new TextRun({ text: `${block.marker} `, bold: true }), ...inlineRuns(block.text)], spacing: { after: 60 } }));
        break;
      default:
        paragraphs.push(new Paragraph({ children: inlineRuns(block.text), spacing: { after: 140 } }));
    }
  }
  return paragraphs;
};

export const exportDOCX = async (asset: AssetPackage) => {
  const children: Paragraph[] = [];

  // 1. Cover page
  if (asset.coverImageBase64) {
    try {
      const imageBytes = base64ToUint8Array(asset.coverImageBase64);
      children.push(new Paragraph({
        children: [
          new ImageRun({
            data: imageBytes,
            transformation: { width: 500, height: 660 }
          })
        ],
        alignment: AlignmentType.CENTER
      }));
    } catch (e) {
      console.warn("Could not add image to DOCX", e);
    }
    children.push(new Paragraph({ children: [new PageBreak()] }));
  }

  // 2. Title page
  children.push(new Paragraph({ text: asset.title, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { before: 400, after: 200 } }));
  children.push(new Paragraph({ text: asset.subtitle || "", heading: HeadingLevel.HEADING_2, alignment: AlignmentType.CENTER, spacing: { after: 800 } }));
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // 3. Table of contents
  children.push(new Paragraph({ text: "Contents", heading: HeadingLevel.HEADING_1, spacing: { after: 240 } }));
  asset.chapters.forEach((chapter, i) => {
    children.push(new Paragraph({ text: `${i + 1}.  ${chapter.title}`, spacing: { after: 100 } }));
  });
  children.push(new Paragraph({ text: "Your Included Bonuses", spacing: { after: 100 } }));
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // 4. License page
  children.push(new Paragraph({ text: "License & Disclaimer", heading: HeadingLevel.HEADING_1, spacing: { after: 240 } }));
  for (const para of licenseText(asset.title)) {
    children.push(new Paragraph({ children: [new TextRun({ text: para, color: "666666" })], spacing: { after: 160 } }));
  }
  children.push(new Paragraph({ children: [new PageBreak()] }));

  // 5. Chapters
  asset.chapters.forEach((chapter, index) => {
    children.push(new Paragraph({
      children: [new TextRun({ text: `CHAPTER ${index + 1}`, color: "6366F1", size: 20, bold: true })],
      spacing: { before: 200, after: 80 }
    }));
    children.push(new Paragraph({ text: chapter.title, heading: HeadingLevel.HEADING_1, spacing: { after: 240 } }));
    children.push(...markdownToDocxParagraphs(chapter.content));
    children.push(new Paragraph({ children: [new PageBreak()] }));
  });

  // 6. Bonuses / value stack
  const stack = asset.valueStack;
  children.push(new Paragraph({ text: "Your Included Bonuses", heading: HeadingLevel.HEADING_1, spacing: { after: 200 } }));
  children.push(new Paragraph({
    children: inlineRuns(`Your purchase includes the complete value stack — a total value of **${stack.totalValue || 'hundreds of dollars'}**.`),
    spacing: { after: 240 }
  }));

  children.push(new Paragraph({ text: `Workbook: ${stack.workbook.title}`, heading: HeadingLevel.HEADING_2 }));
  children.push(new Paragraph({ text: stack.workbook.description, spacing: { after: 80 } }));
  children.push(new Paragraph({ children: [new TextRun({ text: `Value: ${stack.workbook.value}`, bold: true })], spacing: { after: 160 } }));
  stack.workbook.sections.forEach(section => {
    children.push(new Paragraph({ text: section, bullet: { level: 0 } }));
  });

  children.push(new Paragraph({ text: "Exclusive Bonuses", heading: HeadingLevel.HEADING_2, spacing: { before: 280 } }));
  stack.bonuses.forEach(bonus => {
    children.push(new Paragraph({ text: bonus.title, heading: HeadingLevel.HEADING_3 }));
    children.push(new Paragraph({ text: bonus.description, spacing: { after: 60 } }));
    children.push(new Paragraph({ children: [new TextRun({ text: `Value: ${bonus.value}`, bold: true })], spacing: { after: 160 } }));
  });

  // 7. OTO
  children.push(new Paragraph({ children: [new PageBreak()] }));
  children.push(new Paragraph({ text: "Ready for the Next Level?", heading: HeadingLevel.HEADING_1, spacing: { after: 200 } }));
  children.push(new Paragraph({ text: stack.oto.title, heading: HeadingLevel.HEADING_2 }));
  children.push(new Paragraph({ text: stack.oto.description, spacing: { after: 160 } }));
  stack.oto.bullets.forEach(bullet => {
    children.push(new Paragraph({ text: bullet, bullet: { level: 0 } }));
  });
  children.push(new Paragraph({
    children: [new TextRun({ text: `Today only: ${stack.oto.price} `, bold: true }), new TextRun({ text: `(normally ${stack.oto.originalPrice})`, strike: true, color: "888888" })],
    spacing: { before: 160 }
  }));

  const doc = new Document({
    sections: [{
      properties: {},
      children,
      headers: {
        default: new Header({
          children: [new Paragraph({
            children: [new TextRun({ text: asset.title, size: 18, color: "888888" })],
            alignment: AlignmentType.RIGHT
          })]
        })
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            children: [new TextRun({ children: ["Page ", PageNumber.CURRENT] })],
            alignment: AlignmentType.CENTER
          })]
        })
      }
    }]
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${safeFilename(asset.title || asset.keyword)}_ebook.docx`);
};

// ---------------------------------------------------------------------------
// Launch kit export (seller-facing: sales page, emails, social, pricing)
// ---------------------------------------------------------------------------

export const exportLaunchKit = (asset: AssetPackage) => {
  const sales = asset.salesAssets;
  if (!sales) return;

  const lines: string[] = [
    `# Launch Kit — ${asset.title}`,
    ``,
    `> Generated by AI Asset Sprint. Everything you need to sell "${asset.title}".`,
    ``,
    `---`,
    ``,
    `## 1. Sales Page Copy`,
    ``,
    sales.salesPage,
    ``,
    `---`,
    ``,
    `## 2. Pricing Ladder`,
    ``,
    ...sales.pricingTiers.flatMap(tier => [
      `### ${tier.name} — ${tier.price}${tier.highlighted ? '  ⭐ (recommended)' : ''}`,
      `*${tier.tagline}*`,
      ``,
      ...tier.includes.map(i => `- ${i}`),
      ``,
    ]),
    `---`,
    ``,
    `## 3. Launch Email Sequence`,
    ``,
    ...sales.emails.flatMap(email => [
      `### ${email.day} — Subject: ${email.subject}`,
      ``,
      email.body,
      ``,
    ]),
    `---`,
    ``,
    `## 4. Social Posts`,
    ``,
    ...sales.socialPosts.flatMap((post, i) => [`### Post ${i + 1}`, ``, post, ``]),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
  downloadBlob(blob, `${safeFilename(asset.title || asset.keyword)}_launch_kit.md`);
};
