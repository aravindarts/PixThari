/**
 * Complete Album Theme Engine — 8 Curated Clean-Room Themes
 * Each theme coordinates palette, background, texture, typography, borders, effects, margins & layout style.
 */

import type { BackgroundSpec, PhotoEffectKind } from './types';
import type { LayoutStylePreference } from './smartLayoutEngine';

export interface AlbumTheme {
  id: string;
  name: string;
  description: string;
  palette: [string, string, string, string]; // [primary bg, secondary surface, accent, text]
  background: BackgroundSpec;
  fontHeading: string;
  fontBody: string;
  headingColor: string;
  bodyColor: string;
  borderWidthMm: number;
  borderColor: string;
  cornerRadiusMm: number;
  photoEffect: PhotoEffectKind;
  marginMm: number;
  gapMm: number;
  preferredStyle: LayoutStylePreference;
  isCustom?: boolean;
}

export const BUILTIN_THEMES: AlbumTheme[] = [
  {
    id: 'tamil-heritage',
    name: 'Tamil Heritage',
    description: 'Temple gold, deep maroon, traditional silk warmth, and Tamil-Unicode-friendly typography.',
    palette: ['#3F1219', '#FAF3E6', '#D4A24C', '#2B1416'],
    background: { kind: 'linear-gradient', color: '#4A1822', color2: '#210A0E', angle: 135 },
    fontHeading: '"Noto Sans Tamil", Georgia, serif',
    fontBody: '"Noto Sans Tamil", Inter, system-ui, sans-serif',
    headingColor: '#F3D28B',
    bodyColor: '#FAF3E6',
    borderWidthMm: 3,
    borderColor: '#D4A24C',
    cornerRadiusMm: 1,
    photoEffect: 'double-frame',
    marginMm: 14,
    gapMm: 4,
    preferredStyle: 'hero',
  },
  {
    id: 'traditional-indian',
    name: 'Traditional Indian Wedding',
    description: 'Rich saffron, vermilion warmth, archival ivory frames, and ornate celebratory pacing.',
    palette: ['#FAF1E3', '#E8CFA7', '#B45309', '#3B2314'],
    background: { kind: 'texture', color: '#FAF1E3', color2: '#C8A054', textureId: 'gold-bokeh' },
    fontHeading: 'Georgia, serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#92400E',
    bodyColor: '#3B2314',
    borderWidthMm: 3.5,
    borderColor: '#FAF8F5',
    cornerRadiusMm: 1.5,
    photoEffect: 'fine-art-border',
    marginMm: 14,
    gapMm: 4,
    preferredStyle: 'hero',
  },
  {
    id: 'luxury-ivory',
    name: 'Luxury Ivory',
    description: 'Quiet museum-grade ivory, generous whitespace, fine double borders, and serif poise.',
    palette: ['#FAF8F5', '#EDE6DB', '#B8A07E', '#1F2329'],
    background: { kind: 'texture', color: '#FAF8F5', color2: '#B8A07E', textureId: 'archival-frame' },
    fontHeading: 'Georgia, serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#2B2622',
    bodyColor: '#5B554D',
    borderWidthMm: 2,
    borderColor: '#FFFFFF',
    cornerRadiusMm: 0,
    photoEffect: 'floating',
    marginMm: 18,
    gapMm: 5,
    preferredStyle: 'minimal',
  },
  {
    id: 'royal-noir',
    name: 'Royal Noir',
    description: 'Cinematic charcoal gallery spreads with warm champagne gold accents and floating prints.',
    palette: ['#101215', '#23262E', '#F59E0B', '#F4F4F5'],
    background: { kind: 'radial-gradient', color: '#272930', color2: '#0E0F12' },
    fontHeading: 'Georgia, serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#F59E0B',
    bodyColor: '#E4E4E7',
    borderWidthMm: 1.5,
    borderColor: '#D4A24C',
    cornerRadiusMm: 0,
    photoEffect: 'floating',
    marginMm: 16,
    gapMm: 4,
    preferredStyle: 'editorial',
  },
  {
    id: 'botanical-romance',
    name: 'Botanical Romance',
    description: 'Soft sage linen, blush warmth, gentle arches, and delicate botanical rhythm.',
    palette: ['#F2F5F0', '#CFD9CE', '#6F856B', '#2F3A2E'],
    background: { kind: 'texture', color: '#F5F7F3', color2: '#B5C4B1', textureId: 'fine-linen' },
    fontHeading: 'Georgia, serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#3E523B',
    bodyColor: '#4B5849',
    borderWidthMm: 2.5,
    borderColor: '#FFFFFF',
    cornerRadiusMm: 3,
    photoEffect: 'editorial-frame',
    marginMm: 15,
    gapMm: 4.5,
    preferredStyle: 'editorial',
  },
  {
    id: 'modern-editorial',
    name: 'Modern Editorial',
    description: 'High-contrast magazine asymmetry with crisp zero-radius full-bleed grids.',
    palette: ['#FFFFFF', '#F3F4F6', '#18181B', '#111827'],
    background: { kind: 'solid', color: '#FFFFFF' },
    fontHeading: 'Inter, system-ui, sans-serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#111827',
    bodyColor: '#4B5563',
    borderWidthMm: 0,
    borderColor: '#FFFFFF',
    cornerRadiusMm: 0,
    photoEffect: 'none',
    marginMm: 10,
    gapMm: 3,
    preferredStyle: 'editorial',
  },
  {
    id: 'vintage-memories',
    name: 'Vintage Memories',
    description: 'Warm parchment, heritage photo corners, subtle sepia tone, and nostalgic storytelling.',
    palette: ['#F3EADF', '#D9C5A7', '#7C5A3A', '#3B2C20'],
    background: { kind: 'texture', color: '#F3EADF', color2: '#C7AE8B', textureId: 'parchment' },
    fontHeading: 'Georgia, serif',
    fontBody: 'Georgia, serif',
    headingColor: '#4A3321',
    bodyColor: '#664B35',
    borderWidthMm: 3.5,
    borderColor: '#FAF5EC',
    cornerRadiusMm: 1,
    photoEffect: 'photo-corners',
    marginMm: 16,
    gapMm: 5,
    preferredStyle: 'balanced',
  },
  {
    id: 'minimal-white',
    name: 'Minimal White',
    description: 'Pure archival white letting photography command 100% attention with airy margins.',
    palette: ['#FFFFFF', '#FAFAFA', '#71717A', '#18181B'],
    background: { kind: 'solid', color: '#FFFFFF' },
    fontHeading: 'Inter, system-ui, sans-serif',
    fontBody: 'Inter, system-ui, sans-serif',
    headingColor: '#18181B',
    bodyColor: '#71717A',
    borderWidthMm: 0,
    borderColor: '#FFFFFF',
    cornerRadiusMm: 0,
    photoEffect: 'none',
    marginMm: 18,
    gapMm: 4,
    preferredStyle: 'minimal',
  },
];

export function parseCustomThemesJson(raw: string): AlbumTheme[] {
  const parsed = JSON.parse(raw);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr
    .filter((t) => t && typeof t.name === 'string' && t.background && Array.isArray(t.palette))
    .map((t, i) => ({
      ...BUILTIN_THEMES[0],
      ...t,
      id: typeof t.id === 'string' && t.id ? t.id : `theme_custom_${Date.now().toString(36)}_${i}`,
      isCustom: true,
    }));
}
