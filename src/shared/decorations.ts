/**
 * Original Clean-Room Procedural Backgrounds, Textures & SVG Decorations
 * Zero copyrighted assets — every pattern and ornament is procedurally generated SVG.
 */

import type { BackgroundSpec } from './types';

export interface GradientPreset {
  id: string;
  name: string;
  spec: BackgroundSpec;
}

export const BACKGROUND_GRADIENTS: GradientPreset[] = [
  { id: 'champagne', name: 'Champagne Silk', spec: { kind: 'linear-gradient', color: '#FAF6F0', color2: '#E7D8C3', angle: 135 } },
  { id: 'ivory-glow', name: 'Ivory Glow', spec: { kind: 'radial-gradient', color: '#FFFFFF', color2: '#EDE6DB' } },
  { id: 'blush-mist', name: 'Blush Mist', spec: { kind: 'linear-gradient', color: '#FDF2F0', color2: '#E9CFCB', angle: 120 } },
  { id: 'sage-linen', name: 'Sage Linen', spec: { kind: 'linear-gradient', color: '#F1F5F0', color2: '#CFD9CE', angle: 145 } },
  { id: 'royal-maroon', name: 'Royal Maroon', spec: { kind: 'linear-gradient', color: '#4A1822', color2: '#1F0A0F', angle: 135 } },
  { id: 'obsidian', name: 'Studio Obsidian', spec: { kind: 'radial-gradient', color: '#272930', color2: '#0E0F12' } },
  { id: 'midnight-gold', name: 'Midnight Gold', spec: { kind: 'linear-gradient', color: '#141926', color2: '#2B2418', angle: 160 } },
  { id: 'sandstone', name: 'Warm Sandstone', spec: { kind: 'linear-gradient', color: '#EFE7DC', color2: '#C9B59C', angle: 180 } },
  { id: 'slate-dusk', name: 'Slate Dusk', spec: { kind: 'linear-gradient', color: '#2C3542', color2: '#161B22', angle: 135 } },
  { id: 'antique-gold', name: 'Antique Gold', spec: { kind: 'linear-gradient', color: '#6E5424', color2: '#2F230E', angle: 140 } },
  { id: 'pearl-fog', name: 'Pearl Fog', spec: { kind: 'linear-gradient', color: '#F7F8FA', color2: '#DDE2E8', angle: 135 } },
  { id: 'terracotta', name: 'Terracotta Dawn', spec: { kind: 'linear-gradient', color: '#F6E6DC', color2: '#D7A98C', angle: 130 } },
];

export interface TexturePreset {
  id: string;
  name: string;
  baseColor: string;
  accentColor: string;
  buildSvg: (w: number, h: number, base: string, accent: string) => string;
}

export const BACKGROUND_TEXTURES: TexturePreset[] = [
  {
    id: 'fine-linen',
    name: 'Fine Linen',
    baseColor: '#FAF7F2',
    accentColor: '#DDD5C7',
    buildSvg: (w, h, base, accent) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <defs><pattern id="ln" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 6H12M6 0V12" stroke="${accent}" stroke-width="0.6" opacity="0.55"/>
          <path d="M0 0H12" stroke="${accent}" stroke-width="0.35" opacity="0.3"/>
        </pattern></defs>
        <rect width="${w}" height="${h}" fill="${base}"/>
        <rect width="${w}" height="${h}" fill="url(#ln)"/>
      </svg>`,
  },
  {
    id: 'dot-grid',
    name: 'Editorial Dots',
    baseColor: '#FFFFFF',
    accentColor: '#C5C9D1',
    buildSvg: (w, h, base, accent) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <defs><pattern id="dg" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r="1.15" fill="${accent}" opacity="0.65"/>
        </pattern></defs>
        <rect width="${w}" height="${h}" fill="${base}"/>
        <rect width="${w}" height="${h}" fill="url(#dg)"/>
      </svg>`,
  },
  {
    id: 'gold-bokeh',
    name: 'Gold Bokeh',
    baseColor: '#1B1814',
    accentColor: '#D4A24C',
    buildSvg: (w, h, base, accent) => {
      const circles: string[] = [];
      for (let i = 0; i < 28; i++) {
        const cx = ((i * 197 + 41) % 100) / 100 * w;
        const cy = ((i * 131 + 29) % 100) / 100 * h;
        const r = (0.025 + ((i * 17) % 10) * 0.008) * Math.min(w, h);
        const op = (0.06 + ((i * 7) % 8) * 0.022).toFixed(2);
        circles.push(`<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${r.toFixed(0)}" fill="${accent}" opacity="${op}"/>`);
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <rect width="${w}" height="${h}" fill="${base}"/>
        ${circles.join('')}
      </svg>`;
    },
  },
  {
    id: 'archival-frame',
    name: 'Archival Double Rule',
    baseColor: '#FAF8F5',
    accentColor: '#B8A07E',
    buildSvg: (w, h, base, accent) => {
      const pad = Math.min(w, h) * 0.045;
      const gap = Math.max(4, pad * 0.16);
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <rect width="${w}" height="${h}" fill="${base}"/>
        <rect x="${pad}" y="${pad}" width="${w - pad * 2}" height="${h - pad * 2}" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.7"/>
        <rect x="${pad + gap}" y="${pad + gap}" width="${w - (pad + gap) * 2}" height="${h - (pad + gap) * 2}" fill="none" stroke="${accent}" stroke-width="0.7" opacity="0.45"/>
      </svg>`;
    },
  },
  {
    id: 'subtle-diagonal',
    name: 'Silk Stripes',
    baseColor: '#F5F2EC',
    accentColor: '#DDD4C6',
    buildSvg: (w, h, base, accent) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <defs><pattern id="ss" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="10" height="28" fill="${accent}" opacity="0.32"/>
        </pattern></defs>
        <rect width="${w}" height="${h}" fill="${base}"/>
        <rect width="${w}" height="${h}" fill="url(#ss)"/>
      </svg>`,
  },
  {
    id: 'floral-corner-bg',
    name: 'Botanical Wash',
    baseColor: '#FAF7F3',
    accentColor: '#C9B39D',
    buildSvg: (w, h, base, accent) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <defs>
          <radialGradient id="bw1" cx="15%" cy="20%" r="45%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/><stop offset="100%" stop-color="${base}" stop-opacity="0"/></radialGradient>
          <radialGradient id="bw2" cx="85%" cy="82%" r="48%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.25"/><stop offset="100%" stop-color="${base}" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="${base}"/>
        <rect width="${w}" height="${h}" fill="url(#bw1)"/>
        <rect width="${w}" height="${h}" fill="url(#bw2)"/>
      </svg>`,
  },
];

export interface DecorationAsset {
  id: string;
  name: string;
  category: 'wedding' | 'floral' | 'divider' | 'geometric' | 'frame';
  defaultTint: string;
  aspect: number; // width / height
  svgMarkup: string; // uses currentColor for effortless recoloring
}

export const DECORATION_ASSETS: DecorationAsset[] = [
  {
    id: 'deco-corner-flourish',
    name: 'Corner Flourish',
    category: 'wedding',
    defaultTint: '#C8A054',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 108V26C12 18 18 12 26 12h82"/><path d="M22 86V32c0-6 4-10 10-10h54"/><path d="M12 42c16 0 28-12 28-28"/><circle cx="32" cy="32" r="4" fill="currentColor"/><path d="M20 18c8 4 12 10 14 18"/></svg>`,
  },
  {
    id: 'deco-wedding-rings',
    name: 'Intertwined Rings',
    category: 'wedding',
    defaultTint: '#D4A24C',
    aspect: 1.5,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 100" fill="none" stroke="currentColor" stroke-width="4"><circle cx="56" cy="54" r="30"/><circle cx="94" cy="54" r="30"/><path d="M75 18l5-8 5 8-5 6-5-6z" fill="currentColor" stroke="none"/></svg>`,
  },
  {
    id: 'deco-heart-emblem',
    name: 'Minimal Heart',
    category: 'wedding',
    defaultTint: '#C97B7B',
    aspect: 1.15,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 104" fill="none" stroke="currentColor" stroke-width="3"><path d="M60 94C18 68 8 40 22 20c12-16 32-8 38 10 6-18 26-26 38-10 14 20 4 48-38 74z"/></svg>`,
  },
  {
    id: 'deco-floral-divider',
    name: 'Botanical Divider',
    category: 'divider',
    defaultTint: '#B89B72',
    aspect: 5,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 60" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 30h108M180 30h108"/><path d="M150 12c-8 10-8 26 0 36 8-10 8-26 0-36z" fill="currentColor" opacity="0.8"/><path d="M126 30c6-8 16-8 24 0-8 8-18 8-24 0zM174 30c-6-8-16-8-24 0 8 8 18 8 24 0z"/><circle cx="116" cy="30" r="2.5" fill="currentColor"/><circle cx="184" cy="30" r="2.5" fill="currentColor"/></svg>`,
  },
  {
    id: 'deco-ornate-line',
    name: 'Diamond Rule',
    category: 'divider',
    defaultTint: '#9CA3AF',
    aspect: 8,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 20h132M178 20h132"/><polygon points="160,8 172,20 160,32 148,20" fill="currentColor"/><circle cx="136" cy="20" r="2" fill="currentColor"/><circle cx="184" cy="20" r="2" fill="currentColor"/></svg>`,
  },
  {
    id: 'deco-botanical-sprig',
    name: 'Olive Sprig',
    category: 'floral',
    defaultTint: '#6F856B',
    aspect: 2.2,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M16 74Q110 28 206 42"/><path d="M52 56c-8-18 4-32 16-24-2 14-8 22-16 24z" fill="currentColor" opacity="0.72"/><path d="M96 42c-6-20 8-30 18-20-4 14-10 20-18 20z" fill="currentColor" opacity="0.72"/><path d="M144 38c-2-18 12-26 20-14-6 12-12 16-20 14z" fill="currentColor" opacity="0.72"/><path d="M74 62c8 18 26 20 28 6-10-10-18-10-28-6z" fill="currentColor" opacity="0.58"/><path d="M124 49c10 18 28 18 30 4-10-8-20-8-30-4z" fill="currentColor" opacity="0.58"/><path d="M170 44c8 16 24 14 26 2-10-8-18-6-26-2z" fill="currentColor" opacity="0.58"/></svg>`,
  },
  {
    id: 'deco-wreath',
    name: 'Laurel Crest',
    category: 'floral',
    defaultTint: '#C8A054',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="60" cy="60" r="46" stroke-dasharray="4 5"/><circle cx="60" cy="60" r="40" opacity="0.5"/><path d="M60 12l4 8-4 4-4-4 4-8z" fill="currentColor"/><path d="M60 108l4-8-4-4-4 4 4 8z" fill="currentColor"/></svg>`,
  },
  {
    id: 'deco-sparkle-cluster',
    name: 'Star Sparkles',
    category: 'geometric',
    defaultTint: '#EAB308',
    aspect: 1.2,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" fill="currentColor"><path d="M48 12l6 22 22 6-22 6-6 22-6-22-22-6 22-6z"/><path d="M90 52l4 14 14 4-14 4-4 14-4-14-14-4 14-4z" opacity="0.85"/><path d="M84 18l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" opacity="0.65"/></svg>`,
  },
  {
    id: 'deco-gold-frame',
    name: 'Editorial Frame',
    category: 'frame',
    defaultTint: '#C8A054',
    aspect: 1.4,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 100" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="132" height="92"/><rect x="10" y="10" width="120" height="80" stroke-width="0.9" opacity="0.7"/></svg>`,
  },
  {
    id: 'deco-quote-mark',
    name: 'Editorial Quote',
    category: 'geometric',
    defaultTint: '#9CA3AF',
    aspect: 1.3,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 100" fill="currentColor" opacity="0.8"><path d="M22 60c0-24 14-42 36-48v16c-12 4-18 14-18 26h18v34H22V60zm56 0c0-24 14-42 36-48v16c-12 4-18 14-18 26h18v34H78V60z"/></svg>`,
  },
  {
    id: 'deco-lotus-accent',
    name: 'Lotus Motif',
    category: 'floral',
    defaultTint: '#C8A054',
    aspect: 1.6,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" fill="currentColor" opacity="0.82"><path d="M80 14C68 38 66 64 80 84c14-20 12-46 0-70z"/><path d="M80 82C60 72 48 50 52 28c18 12 28 32 28 54z" opacity="0.75"/><path d="M80 82c20-10 32-32 28-54-18 12-28 32-28 54z" opacity="0.75"/><path d="M76 84C48 84 26 70 18 50c24-2 46 12 58 34z" opacity="0.55"/><path d="M84 84c28 0 50-14 58-34-24-2-46 12-58 34z" opacity="0.55"/></svg>`,
  },
  {
    id: 'deco-ribbon-banner',
    name: 'Ribbon Banner',
    category: 'wedding',
    defaultTint: '#3A322C',
    aspect: 3.4,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 100" fill="none" stroke="currentColor" stroke-width="2"><path d="M56 26h228v48H56z"/><path d="M56 42H18l16 18-16 18h38"/><path d="M284 42h38l-16 18 16 18h-38"/></svg>`,
  },
];

/** Replace `currentColor` with a concrete tint color and render as data URI for browser/Sharp */
export function resolveDecorationSvg(svgMarkup: string, tint?: string | null): string {
  const color = tint || '#C8A054';
  return svgMarkup.replace(/currentColor/g, color);
}

export function svgToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

export function buildBackgroundCss(bg?: BackgroundSpec | null, fallbackHex = '#FFFFFF'): string {
  if (!bg || bg.kind === 'solid') return bg?.color || fallbackHex;
  if (bg.kind === 'linear-gradient') {
    return `linear-gradient(${bg.angle ?? 135}deg, ${bg.color}, ${bg.color2 || bg.color})`;
  }
  if (bg.kind === 'radial-gradient') {
    return `radial-gradient(circle at 50% 50%, ${bg.color}, ${bg.color2 || bg.color})`;
  }
  if (bg.kind === 'texture' && bg.textureId) {
    const tex = BACKGROUND_TEXTURES.find((t) => t.id === bg.textureId);
    if (tex) {
      return `url("${svgToDataUrl(tex.buildSvg(400, 200, bg.color || tex.baseColor, bg.color2 || tex.accentColor))}") center / cover no-repeat`;
    }
  }
  return bg.color || fallbackHex;
}

/**
 * Strict clean-room SVG sanitizer for user-imported decorative SVG files.
 * Strips script tags, foreignObject, iframe, event handlers, javascript: URIs, and external links.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  let clean = rawSvg.trim();
  // Remove dangerous elements completely
  clean = clean.replace(/<\s*(script|foreignObject|iframe|object|embed|applet|meta|link)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  clean = clean.replace(/<\s*(script|foreignObject|iframe|object|embed|applet|meta|link)[^>]*\/?\s*>/gi, '');
  // Remove XML/DOCTYPE processing instructions that could declare external entities
  clean = clean.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
  clean = clean.replace(/<!ENTITY[\s\S]*?>/gi, '');
  // Remove inline event handlers (onclick, onload, onerror, etc.)
  clean = clean.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript: and external http(s): href/xlink:href/src attributes
  clean = clean.replace(/\s+(xlink:)?(href|src)\s*=\s*(["'])\s*(javascript:|https?:|file:|data:text\/html)[^"']*\3/gi, '');
  // Remove css url(http...) or expression(...)
  clean = clean.replace(/url\s*\(\s*['"]?\s*(?:https?:|javascript:)[^)]*\)/gi, 'none');
  clean = clean.replace(/expression\s*\([^)]*\)/gi, '');
  if (!/<svg[\s>]/i.test(clean)) return '';
  return clean;
}
