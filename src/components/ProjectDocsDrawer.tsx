import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../docs/04-engineering-skills.md?raw';
import type { Lang, Theme } from '../types/logistics';
import { CloseIcon, FileTextIcon } from './Icons';

export interface ProjectDocEntry {
  readonly id: string;
  readonly indexLabel: string;
  readonly filePath: string;
  readonly tabVi: string;
  readonly tabEn: string;
  readonly subtitleVi: string;
  readonly subtitleEn: string;
  readonly content: string;
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: 'overview',
    indexLabel: '01',
    filePath: 'docs/01-project-overview.md',
    tabVi: 'Tổng Quan',
    tabEn: 'Overview',
    subtitleVi: 'Bài toán thực tế, mục tiêu, Living World 3D & ROI',
    subtitleEn: 'Domain problem, flagship capabilities, 3D Living World & ROI',
    content: overviewDoc,
  },
  {
    id: 'user-guide',
    indexLabel: '02',
    filePath: 'docs/02-user-guide.md',
    tabVi: 'Hướng Dẫn',
    tabEn: 'User Guide',
    subtitleVi: 'Điều khiển 3D, 4 pha Living World, SOLAS VGM, 3D Packer & Thuế FTA',
    subtitleEn: '3D Port controls, 4 Living phases, SOLAS VGM, 3D Packer & VN FTA Tax',
    content: userGuideDoc,
  },
  {
    id: 'tech-architecture',
    indexLabel: '03',
    filePath: 'docs/03-tech-architecture.md',
    tabVi: 'Công Nghệ',
    tabEn: 'Tech & Arch',
    subtitleVi: 'React 19 + Three.js + .NET 10, 4 GLSL shaders, 60 FPS & OWASP CSP',
    subtitleEn: 'React 19 + Three.js + .NET 10, 4 GLSL shaders, 60 FPS & OWASP CSP',
    content: techArchDoc,
  },
  {
    id: 'engineering-skills',
    indexLabel: '04',
    filePath: 'docs/04-engineering-skills.md',
    tabVi: 'Kỹ Năng',
    tabEn: 'Skills Matrix',
    subtitleVi: 'Ma trận năng lực Solution Architect & Senior/Master Full-Stack',
    subtitleEn: 'Solution Architect & Senior/Master engineering competency matrix',
    content: skillsDoc,
  },
] as const;

export interface DocHeadingAnchor {
  readonly id: string;
  readonly level: 2 | 3;
  readonly text: string;
}

type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string; id: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

function slugifyHeading(text: string, idx: number): string {
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `doc-sec-${idx}-${clean || 'section'}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
    } else if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseMarkdownDocument(raw: string): {
  blocks: MarkdownBlock[];
  headings: DocHeadingAnchor[];
} {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  const headings: DocHeadingAnchor[] = [];
  let i = 0;
  let headingSeq = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      headingSeq += 1;
      const id = slugifyHeading(text, headingSeq);
      blocks.push({ type: 'heading', level, text, id });
      if (level === 2 || level === 3) {
        headings.push({ id, level, text: text.replace(/`/g, '') });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^[-*]\s+/.test(cur)) {
          items.push(cur.replace(/^[-*]\s+/, ''));
          i += 1;
        } else if (cur && lines[i].startsWith('  ') && items.length > 0) {
          items[items.length - 1] += ` ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (/^\d+\.\s+/.test(cur)) {
          items.push(cur.replace(/^\d+\.\s+/, ''));
          i += 1;
        } else if (cur && lines[i].startsWith('  ') && items.length > 0) {
          items[items.length - 1] += ` ${cur}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        cur.startsWith('#') ||
        cur.startsWith('>') ||
        /^[-*_]{3,}$/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return { blocks, headings };
}

function isSafeHref(rawUrl: string): boolean {
  const url = rawUrl.trim();
  return (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('./') ||
    url.startsWith('/') ||
    url.startsWith('#')
  );
}

/**
 * Pure React JSX inline Markdown parser (inline code, bold, italic, safe links).
 * Strictly AST-to-JSX rendering with zero raw HTML injection.
 */
function renderInlineTokens(text: string, isDark: boolean, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|\*[^*\n]+\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let seq = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    seq += 1;
    const key = `${keyPrefix}-${seq}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className={`font-mono-tech rounded px-1.5 py-0.5 text-[0.86em] font-semibold ${
            isDark
              ? 'border border-sky-400/25 bg-slate-900 text-sky-300'
              : 'border border-sky-200 bg-sky-50 text-sky-800'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong
          key={key}
          className={`font-bold ${isDark ? 'text-white' : 'text-slate-950'}`}
        >
          {renderInlineTokens(token.slice(2, -2), isDark, `${key}-b`)}
        </strong>,
      );
    } else if (token.startsWith('[') && token.includes('](')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      if (isSafeHref(href)) {
        const isExternal = href.startsWith('http://') || href.startsWith('https://');
        nodes.push(
          <a
            key={key}
            href={href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className={`underline decoration-sky-400/70 underline-offset-2 transition-colors ${
              isDark
                ? 'text-sky-300 hover:text-sky-200'
                : 'text-sky-700 hover:text-sky-900'
            }`}
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export interface ProjectDocsDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly lang: Lang;
  readonly theme: Theme;
  readonly initialTabIndex?: number;
}

export function ProjectDocsDrawer({
  open,
  onClose,
  lang,
  theme,
  initialTabIndex = 0,
}: ProjectDocsDrawerProps) {
  const [activeIdx, setActiveIdx] = useState<number>(initialTabIndex);
  const [copied, setCopied] = useState<boolean>(false);
  const articleRef = useRef<HTMLDivElement | null>(null);
  const isDark = theme === 'dark';
  const isVi = lang === 'vi';

  const activeDoc = PROJECT_DOCS[activeIdx] ?? PROJECT_DOCS[0];
  const parsed = useMemo(
    () => parseMarkdownDocument(activeDoc.content),
    [activeDoc.content],
  );

  // Pause background Three.js WebGL loop for 0% GPU usage while reading docs!
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }),
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
      );
    };
  }, [open]);

  // Escape key closes drawer
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Reset article scroll position when switching tabs
  useEffect(() => {
    if (articleRef.current) {
      articleRef.current.scrollTop = 0;
    }
    setCopied(false);
  }, [activeIdx]);

  const handleCopyMarkdown = useCallback(async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(activeDoc.content);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Clipboard blocked in restricted contexts; fail silently without console errors
    }
  }, [activeDoc.content]);

  const handleJumpHeading = useCallback((headingId: string) => {
    const el = document.getElementById(headingId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          isVi
            ? 'Tài liệu Kỹ thuật & Kiến trúc Dự án Meridian Logistics'
            : 'Meridian Logistics Engineering Dossier & Documentation'
        }
        data-testid="project-docs-drawer"
        className={`flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl sm:max-h-[88vh] ${
          isDark
            ? 'border-sky-400/35 bg-[#0B1628] text-slate-100'
            : 'border-slate-300 bg-white text-slate-900'
        }`}
      >
        {/* Top Dossier Header */}
        <div
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 ${
            isDark
              ? 'border-slate-700/80 bg-[#08111D]'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                isDark
                  ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                  : 'border-sky-300 bg-sky-50 text-sky-700'
              }`}
            >
              <FileTextIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-mono-tech text-xs font-extrabold uppercase tracking-wider sm:text-sm">
                  {isVi
                    ? 'Hồ Sơ Tài Liệu Kỹ Thuật · MERIDIAN v6.0'
                    : 'Engineering Dossier · MERIDIAN v6.0'}
                </h2>
                <span
                  className={`hidden rounded-full border px-2 py-0.5 font-mono-tech text-[10px] font-bold sm:inline-flex ${
                    isDark
                      ? 'border-emerald-400/35 bg-emerald-950/60 text-emerald-300'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  4 DOCS · VI/EN · 0% GPU
                </span>
              </div>
              <p
                className={`truncate text-[11px] ${
                  isDark ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {isVi ? activeDoc.subtitleVi : activeDoc.subtitleEn}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              data-testid="project-docs-copy-btn"
              className={`cursor-pointer rounded-md border px-2.5 py-1.5 font-mono-tech text-[10px] font-bold transition-colors ${
                copied
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                  : isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400 hover:text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500 hover:text-slate-950'
              }`}
            >
              {copied
                ? isVi
                  ? 'Đã chép .md'
                  : 'Copied .md'
                : isVi
                  ? 'Chép Markdown'
                  : 'Copy Markdown'}
            </button>

            <button
              type="button"
              onClick={onClose}
              data-testid="project-docs-close-btn"
              aria-label={isVi ? 'Đóng tài liệu' : 'Close documentation'}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1.5 font-mono-tech text-[10px] font-bold transition-colors ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-rose-400 hover:text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-rose-500 hover:text-slate-950'
              }`}
            >
              <span className="hidden sm:inline">ESC</span>
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 4 Standalone Document Switcher Tabs */}
        <div
          role="tablist"
          aria-label={isVi ? 'Chọn tài liệu dự án' : 'Select project document'}
          className={`grid shrink-0 grid-cols-2 gap-1.5 border-b px-4 py-2 sm:grid-cols-4 ${
            isDark
              ? 'border-slate-700/80 bg-[#0D192B]'
              : 'border-slate-200 bg-slate-100/80'
          }`}
        >
          {PROJECT_DOCS.map((doc, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`project-docs-tab-${idx}`}
                onClick={() => startTransition(() => setActiveIdx(idx))}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 font-mono-tech text-[11px] font-bold transition-colors ${
                  isActive
                    ? 'border-sky-400 bg-sky-500 text-slate-950 shadow-sm'
                    : isDark
                      ? 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:border-sky-400/70 hover:text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500 hover:text-slate-950'
                }`}
              >
                <span
                  className={`text-[10px] font-extrabold ${
                    isActive
                      ? 'text-slate-900'
                      : isDark
                        ? 'text-sky-400'
                        : 'text-sky-600'
                  }`}
                >
                  {doc.indexLabel}
                </span>
                <span className="truncate">{isVi ? doc.tabVi : doc.tabEn}</span>
              </button>
            );
          })}
        </div>

        {/* Main Reader Split: Quick Section Jump Sidebar (Desktop) + Scrollable Pure-JSX Markdown */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <aside
            aria-label={isVi ? 'Mục lục nhanh' : 'Quick section jump'}
            className={`scroll-contain hidden w-60 shrink-0 flex-col overflow-y-auto border-r p-3 lg:flex ${
              isDark
                ? 'border-slate-700/70 bg-[#08111D]/90'
                : 'border-slate-200 bg-slate-50/90'
            }`}
          >
            <div className="space-y-2 pb-3">
              <div
                className={`font-mono-tech text-[10px] font-extrabold uppercase tracking-widest ${
                  isDark ? 'text-sky-400' : 'text-sky-700'
                }`}
              >
                {isVi ? 'Mục Lục Nhanh' : 'On This Document'}
              </div>
              <div
                className={`truncate rounded border px-2 py-1 font-mono-tech text-[10px] ${
                  isDark
                    ? 'border-slate-700/80 bg-slate-900 text-slate-300'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {activeDoc.filePath}
              </div>

              <nav className="space-y-0.5 pt-1">
                {parsed.headings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleJumpHeading(h.id)}
                    className={`block w-full cursor-pointer rounded px-2 py-1 text-left text-[11px] leading-snug transition-colors ${
                      h.level === 3 ? 'pl-4 text-[10.5px]' : 'font-semibold'
                    } ${
                      isDark
                        ? 'text-slate-300 hover:bg-slate-800/80 hover:text-sky-300'
                        : 'text-slate-700 hover:bg-sky-50 hover:text-sky-800'
                    }`}
                  >
                    {h.text}
                  </button>
                ))}
              </nav>
            </div>
          </aside>

          {/* Scrollable Pure-JSX Article Body */}
          <article
            ref={articleRef}
            className="scroll-contain min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6"
          >
            <div className="mx-auto max-w-3xl space-y-4">
              {parsed.blocks.map((block, bIdx) => {
                if (block.type === 'heading') {
                  if (block.level === 1) {
                    return (
                      <h1
                        key={block.id}
                        id={block.id}
                        className={`border-b pb-2.5 text-lg font-extrabold tracking-tight sm:text-xl ${
                          isDark
                            ? 'border-slate-700/80 text-white'
                            : 'border-slate-200 text-slate-950'
                        }`}
                      >
                        {renderInlineTokens(block.text, isDark, `h1-${bIdx}`)}
                      </h1>
                    );
                  }
                  if (block.level === 2) {
                    return (
                      <h2
                        key={block.id}
                        id={block.id}
                        className={`pt-2 text-base font-extrabold tracking-tight sm:text-[17px] ${
                          isDark ? 'text-sky-300' : 'text-sky-800'
                        }`}
                      >
                        {renderInlineTokens(block.text, isDark, `h2-${bIdx}`)}
                      </h2>
                    );
                  }
                  if (block.level === 3) {
                    return (
                      <h3
                        key={block.id}
                        id={block.id}
                        className={`pt-1 text-sm font-bold ${
                          isDark ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        {renderInlineTokens(block.text, isDark, `h3-${bIdx}`)}
                      </h3>
                    );
                  }
                  return (
                    <h4
                      key={block.id}
                      id={block.id}
                      className={`text-xs font-bold uppercase tracking-wider ${
                        isDark ? 'text-slate-200' : 'text-slate-800'
                      }`}
                    >
                      {renderInlineTokens(block.text, isDark, `h4-${bIdx}`)}
                    </h4>
                  );
                }

                if (block.type === 'hr') {
                  return (
                    <hr
                      key={`hr-${bIdx}`}
                      className={isDark ? 'border-slate-700/70' : 'border-slate-200'}
                    />
                  );
                }

                if (block.type === 'blockquote') {
                  return (
                    <blockquote
                      key={`bq-${bIdx}`}
                      className={`rounded-r-lg border-l-4 px-3.5 py-2.5 text-xs leading-relaxed ${
                        isDark
                          ? 'border-sky-400 bg-sky-950/35 text-slate-200'
                          : 'border-sky-600 bg-sky-50 text-slate-700'
                      }`}
                    >
                      {block.lines.map((line, lIdx) => (
                        <p key={`bql-${bIdx}-${lIdx}`} className="my-0.5">
                          {renderInlineTokens(line, isDark, `bq-${bIdx}-${lIdx}`)}
                        </p>
                      ))}
                    </blockquote>
                  );
                }

                if (block.type === 'code') {
                  return (
                    <div
                      key={`code-${bIdx}`}
                      className={`overflow-hidden rounded-xl border ${
                        isDark
                          ? 'border-slate-700/80 bg-[#060E1A]'
                          : 'border-slate-300 bg-slate-900 text-slate-100'
                      }`}
                    >
                      {block.lang && (
                        <div className="border-b border-slate-700/70 bg-slate-900/90 px-3 py-1 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-sky-300">
                          {block.lang}
                        </div>
                      )}
                      <pre className="overflow-x-auto p-3.5 font-mono-tech text-[11px] leading-relaxed text-slate-100">
                        <code>{block.code}</code>
                      </pre>
                    </div>
                  );
                }

                if (block.type === 'table') {
                  return (
                    <div
                      key={`tbl-${bIdx}`}
                      className={`overflow-x-auto rounded-xl border ${
                        isDark ? 'border-slate-700/80' : 'border-slate-200'
                      }`}
                    >
                      <table className="w-full border-collapse text-left text-xs">
                        <thead
                          className={
                            isDark
                              ? 'bg-slate-900/95 text-sky-300'
                              : 'bg-slate-100 text-slate-900'
                          }
                        >
                          <tr>
                            {block.headers.map((header, hIdx) => (
                              <th
                                key={`th-${bIdx}-${hIdx}`}
                                className={`border-b px-3 py-2 font-mono-tech text-[11px] font-bold ${
                                  isDark ? 'border-slate-700' : 'border-slate-200'
                                }`}
                              >
                                {renderInlineTokens(header, isDark, `th-${bIdx}-${hIdx}`)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {block.rows.map((row, rIdx) => (
                            <tr
                              key={`tr-${bIdx}-${rIdx}`}
                              className={
                                rIdx % 2 === 1
                                  ? isDark
                                    ? 'bg-slate-900/45'
                                    : 'bg-slate-50/80'
                                  : ''
                              }
                            >
                              {block.headers.map((_, cIdx) => (
                                <td
                                  key={`td-${bIdx}-${rIdx}-${cIdx}`}
                                  className={`border-b px-3 py-2 align-top leading-relaxed ${
                                    isDark
                                      ? 'border-slate-800/90 text-slate-200'
                                      : 'border-slate-200/80 text-slate-700'
                                  }`}
                                >
                                  {renderInlineTokens(
                                    row[cIdx] ?? '',
                                    isDark,
                                    `td-${bIdx}-${rIdx}-${cIdx}`,
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }

                if (block.type === 'list') {
                  const ListTag = block.ordered ? 'ol' : 'ul';
                  return (
                    <ListTag
                      key={`list-${bIdx}`}
                      className={`space-y-1.5 pl-5 text-[13px] leading-relaxed ${
                        block.ordered ? 'list-decimal' : 'list-disc'
                      } ${isDark ? 'text-slate-200' : 'text-slate-700'}`}
                    >
                      {block.items.map((item, itIdx) => (
                        <li key={`li-${bIdx}-${itIdx}`}>
                          {renderInlineTokens(item, isDark, `li-${bIdx}-${itIdx}`)}
                        </li>
                      ))}
                    </ListTag>
                  );
                }

                return (
                  <p
                    key={`p-${bIdx}`}
                    className={`text-[13px] leading-relaxed ${
                      isDark ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    {renderInlineTokens(block.text, isDark, `p-${bIdx}`)}
                  </p>
                );
              })}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}

export default ProjectDocsDrawer;
