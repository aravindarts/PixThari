/**
 * Typography Registry — Multilingual & Tamil Unicode Ready
 * Reusable presets for wedding titles, couple names, dates, quotes, captions & Tamil greetings.
 */

export interface FontOption {
  id: string;
  label: string;
  family: string;
  script: 'latin' | 'tamil' | 'multilingual';
}

export const FONT_OPTIONS: FontOption[] = [
  { id: 'georgia', label: 'Georgia Serif', family: 'Georgia, serif', script: 'latin' },
  { id: 'inter', label: 'Inter Sans', family: 'Inter, system-ui, sans-serif', script: 'latin' },
  { id: 'palatino', label: 'Palatino Classic', family: '"Palatino Linotype", "Book Antiqua", Palatino, serif', script: 'latin' },
  { id: 'garamond', label: 'Garamond Editorial', family: 'Garamond, Georgia, serif', script: 'latin' },
  { id: 'times', label: 'Times Formal', family: '"Times New Roman", Times, serif', script: 'latin' },
  { id: 'noto-tamil', label: 'Noto Sans Tamil', family: '"Noto Sans Tamil", "Nirmala UI", Latha, sans-serif', script: 'tamil' },
  { id: 'nirmala-tamil', label: 'Nirmala UI (Tamil/Indic)', family: '"Nirmala UI", "Noto Sans Tamil", sans-serif', script: 'multilingual' },
  { id: 'noto-serif-tamil', label: 'Noto Serif Tamil', family: '"Noto Serif Tamil", Georgia, "Nirmala UI", serif', script: 'tamil' },
  { id: 'mono', label: 'Editorial Mono', family: '"Cascadia Mono", Consolas, monospace', script: 'latin' },
];

export interface TypographyPreset {
  id: string;
  label: string;
  text: string;
  fontFamily: string;
  fontSizeMm: number;
  fontWeight: string;
  fontStyle: 'normal' | 'italic';
  letterSpacing: number;
  lineHeight: number;
  color: string;
}

export const TYPOGRAPHY_PRESETS: TypographyPreset[] = [
  {
    id: 'tp-couple-names',
    label: 'Couple Names',
    text: 'ARAVIND & KIRUTHIKA',
    fontFamily: 'Georgia, serif',
    fontSizeMm: 16,
    fontWeight: '400',
    fontStyle: 'normal',
    letterSpacing: 3.2,
    lineHeight: 1.15,
    color: '#1F2329',
  },
  {
    id: 'tp-wedding-title',
    label: 'Wedding Title',
    text: 'A Celebration of Love',
    fontFamily: '"Palatino Linotype", "Book Antiqua", Palatino, serif',
    fontSizeMm: 14,
    fontWeight: '400',
    fontStyle: 'italic',
    letterSpacing: 0.4,
    lineHeight: 1.25,
    color: '#2B2622',
  },
  {
    id: 'tp-date',
    label: 'Date Line',
    text: 'NOVEMBER 14 · 2026',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSizeMm: 5.5,
    fontWeight: '600',
    fontStyle: 'normal',
    letterSpacing: 4,
    lineHeight: 1.3,
    color: '#92400E',
  },
  {
    id: 'tp-quote',
    label: 'Editorial Quote',
    text: '“Two souls, one journey, woven into forever.”',
    fontFamily: 'Garamond, Georgia, serif',
    fontSizeMm: 8.5,
    fontWeight: '400',
    fontStyle: 'italic',
    letterSpacing: 0.2,
    lineHeight: 1.35,
    color: '#3F3A34',
  },
  {
    id: 'tp-caption',
    label: 'Photo Caption',
    text: 'Golden hour portraits at the courtyard.',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSizeMm: 4.8,
    fontWeight: '400',
    fontStyle: 'normal',
    letterSpacing: 0.5,
    lineHeight: 1.35,
    color: '#5B6270',
  },
  {
    id: 'tp-tamil-greeting',
    label: 'Tamil Title (தமிழ்)',
    text: 'நினைவுகளை அழகாய் நெய்வோம்',
    fontFamily: '"Noto Sans Tamil", "Nirmala UI", Latha, sans-serif',
    fontSizeMm: 11,
    fontWeight: '600',
    fontStyle: 'normal',
    letterSpacing: 0.2,
    lineHeight: 1.4,
    color: '#92400E',
  },
  {
    id: 'tp-tamil-blessing',
    label: 'Tamil Blessing (தமிழ்)',
    text: 'வாழ்க வளமுடன் · இனிய திருமண நல்வாழ்த்துக்கள்',
    fontFamily: '"Noto Serif Tamil", "Nirmala UI", Georgia, serif',
    fontSizeMm: 7.5,
    fontWeight: '400',
    fontStyle: 'normal',
    letterSpacing: 0.1,
    lineHeight: 1.45,
    color: '#3B2314',
  },
];
