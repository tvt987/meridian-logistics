import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseMarkdownDocument,
  PROJECT_DOCS,
} from '../ProjectDocsDrawer';

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HTML_INJECTION =
  /(<\s*(script|iframe|object|embed|svg|img|style)\b|on(error|load|click|mouseover)\s*=|javascript\s*:)/i;

describe('Meridian Logistics Wave 18 Engineering Dossier (4 Standalone Docs)', () => {
  it('loads all 4 standalone markdown docs non-empty with valid metadata', () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filePath)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.content.trim().length).toBeGreaterThan(2500);
      expect(doc.indexLabel).toMatch(/^0[1-4]$/);
      expect(doc.tabVi.length).toBeGreaterThan(2);
      expect(doc.tabEn.length).toBeGreaterThan(2);

      const diskContent = readFileSync(
        resolve(process.cwd(), doc.filePath),
        'utf-8',
      );
      expect(diskContent).toBe(doc.content);
    }
  });

  it('contains factual bilingual domain anchors across all 4 dossier documents', () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS;

    // 01 Project Overview
    expect(overview.content).toContain('MERIDIAN LOGISTICS');
    expect(overview.content).toContain('Cái Mép');
    expect(overview.content).toContain('SOLAS');
    expect(overview.content).toContain('Living World');
    expect(overview.content).toContain('AGV');
    expect(overview.content).toContain('Drone');

    // 02 User Guide — Tug & Berth, STS Crane Hoist, Straddle AGVs, OCR Customs, 3D Packer, SOLAS VGM & FTA Tax
    expect(guide.content).toContain('Tug & Berth');
    expect(guide.content).toContain('STS Crane Hoist');
    expect(guide.content).toContain('Straddle AGVs');
    expect(guide.content).toContain('OCR Customs');
    expect(guide.content).toContain('3D Packer');
    expect(guide.content).toContain('SOLAS');
    expect(guide.content).toContain('FTA');
    expect(guide.content).toContain('EVFTA');

    // 03 Tech Stack & Architecture
    expect(arch.content).toContain('19.2.0');
    expect(arch.content).toContain('0.187.0');
    expect(arch.content).toContain('.NET 10');
    expect(arch.content).toContain('WaterFresnelGLSL');
    expect(arch.content).toContain('StudioStageRuntime');
    expect(arch.content).toContain('0 PointLights');
    expect(arch.content).toContain('tvt:pause-bg-webgl');
    expect(arch.content).toContain('Strict CSP');

    // 04 Engineering Skills Matrix
    expect(skills.content).toContain('Solution Architect');
    expect(skills.content).toContain('Clean Architecture');
    expect(skills.content).toContain('Idempotency');
    expect(skills.content).toContain('GLSL');
    expect(skills.content).toContain('SOLAS');
    expect(skills.content).toContain('Vitest');
    expect(skills.content).toContain('Playwright');
  });

  it('contains zero forbidden UI emojis/dingbats and zero raw HTML injection tags', () => {
    for (const doc of PROJECT_DOCS) {
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(doc.content)).toBe(false);
      expect(FORBIDDEN_HTML_INJECTION.test(doc.content)).toBe(false);
    }

    const drawerSource = readFileSync(
      resolve(process.cwd(), 'src/components/ProjectDocsDrawer.tsx'),
      'utf-8',
    );
    expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(drawerSource)).toBe(false);
    expect(drawerSource).not.toContain('dangerouslySetInnerHTML');
    expect(drawerSource).not.toContain('.innerHTML');
    expect(drawerSource).not.toMatch(/\beval\s*\(/);
  });

  it('parses markdown headings, tables, lists, blockquotes, and code blocks cleanly', () => {
    for (const doc of PROJECT_DOCS) {
      const parsed = parseMarkdownDocument(doc.content);
      expect(parsed.blocks.length).toBeGreaterThan(10);
      expect(parsed.headings.length).toBeGreaterThanOrEqual(4);
      expect(parsed.blocks.some((b) => b.type === 'heading' && b.level === 1)).toBe(true);
      expect(parsed.blocks.some((b) => b.type === 'table')).toBe(true);
      expect(parsed.blocks.some((b) => b.type === 'list')).toBe(true);
    }

    const archParsed = parseMarkdownDocument(PROJECT_DOCS[2].content);
    expect(archParsed.blocks.some((b) => b.type === 'code')).toBe(true);
    const firstTable = archParsed.blocks.find((b) => b.type === 'table');
    expect(firstTable && firstTable.type === 'table').toBe(true);
    if (firstTable && firstTable.type === 'table') {
      const stylingRow = firstTable.rows.find((r) => r[0].includes('Styling'));
      expect(stylingRow?.[3]).toContain("[data-theme='dark'|'light']");
    }
  });
});
