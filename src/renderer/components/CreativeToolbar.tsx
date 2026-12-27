import { useMemo, useState } from 'react';
import {
  Bookmark,
  Frame,
  ImagePlus,
  Layers,
  Palette,
  Search,
  Shapes,
  Sparkles,
  SwatchBook,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { BACKGROUND_GRADIENTS, BACKGROUND_TEXTURES, DECORATION_ASSETS, resolveDecorationSvg, svgToDataUrl } from '../../shared/decorations';
import { MASK_OPTIONS, PHOTO_EFFECT_PRESETS, buildMaskSvgPath } from '../../shared/photoEffects';
import { BUILTIN_THEMES, type AlbumTheme } from '../../shared/themes';
import { TYPOGRAPHY_PRESETS, type TypographyPreset } from '../../shared/typography';
import { BG_SWATCHES } from '../../shared/units';
import type { BackgroundSpec, MaskShape, PhotoEffectKind, ShapeKind } from '../../shared/types';
import { useAlbumStore } from '../store/useAlbumStore';

export type CreativeTab = 'themes' | 'backgrounds' | 'textures' | 'masks' | 'effects' | 'decorations' | 'shapes' | 'text' | 'styles';

const TABS: Array<{ id: CreativeTab; label: string; icon: typeof Palette }> = [
  { id: 'themes', label: 'Themes', icon: SwatchBook },
  { id: 'backgrounds', label: 'Backgrounds', icon: Palette },
  { id: 'textures', label: 'Textures', icon: Layers },
  { id: 'masks', label: 'Masks', icon: Frame },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'decorations', label: 'Decorations', icon: Wand2 },
  { id: 'shapes', label: 'Shapes', icon: Shapes },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'styles', label: 'Saved Styles', icon: Bookmark },
];

/** Render a real miniature preview card representing each photo effect */
function EffectMiniPreview({ id }: { id: PhotoEffectKind }) {
  const baseCard = 'relative w-12 h-9 bg-gradient-to-br from-amber-200 via-orange-200 to-rose-200 overflow-hidden';
  if (id === 'polaroid') {
    return (
      <div className="bg-[#FAF8F5] p-1 pb-2.5 shadow-md rounded-[1px]">
        <div className="w-10 h-6 bg-gradient-to-br from-amber-300 to-rose-300" />
      </div>
    );
  }
  if (id === 'film-strip') {
    return (
      <div className="w-12 h-9 bg-zinc-950 flex flex-col justify-between p-[2px] shadow">
        <div className="flex justify-around"><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /></div>
        <div className="flex-1 my-[1px] bg-gradient-to-br from-amber-200 to-slate-400" />
        <div className="flex justify-around"><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /><span className="w-1.5 h-1 bg-[#FAF8F5]/80 rounded-[1px]" /></div>
      </div>
    );
  }
  if (id === 'hanging') {
    return (
      <div className="relative bg-white p-[3px] shadow-lg -rotate-6">
        <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-amber-500 border border-amber-800 shadow" />
        <div className="w-10 h-7 bg-gradient-to-br from-amber-200 to-indigo-200" />
      </div>
    );
  }
  if (id === 'photo-corners') {
    return (
      <div className="relative bg-[#FAF8F5] p-[2px] shadow">
        <div className="w-11 h-7 bg-gradient-to-br from-amber-200 to-rose-300" />
        <span className="absolute top-0 left-0 w-2 h-2 bg-stone-800" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
        <span className="absolute top-0 right-0 w-2 h-2 bg-stone-800" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }} />
        <span className="absolute bottom-0 left-0 w-2 h-2 bg-stone-800" style={{ clipPath: 'polygon(0 0, 0 100%, 100% 100%)' }} />
        <span className="absolute bottom-0 right-0 w-2 h-2 bg-stone-800" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
      </div>
    );
  }
  if (id === 'double-frame' || id === 'fine-art-border') {
    return (
      <div className={`p-[3px] bg-white shadow ${id === 'fine-art-border' ? 'border border-amber-500/80' : 'border border-stone-300'}`}>
        <div className="w-10 h-7 border border-amber-600/70 bg-gradient-to-br from-amber-100 to-rose-200" />
      </div>
    );
  }
  if (id === 'editorial-frame') {
    return (
      <div className="relative p-[2px] bg-white/95 shadow">
        <div className="w-11 h-7 bg-gradient-to-br from-slate-200 to-amber-200" />
        <span className="absolute top-1 left-1 w-2.5 h-2.5 border-t-2 border-l-2 border-white" />
        <span className="absolute bottom-1 right-1 w-2.5 h-2.5 border-b-2 border-r-2 border-white" />
      </div>
    );
  }
  if (id === 'vintage') {
    return (
      <div className="bg-[#F1E8D6] p-[3px] shadow">
        <div className="w-10 h-7 bg-gradient-to-br from-amber-300 via-yellow-200 to-stone-400 sepia" />
      </div>
    );
  }
  if (id === 'torn-paper') {
    return (
      <div
        className="w-12 h-8 bg-gradient-to-br from-amber-200 to-rose-300 shadow"
        style={{ clipPath: 'polygon(2% 6%,18% 0%,35% 8%,54% 1%,74% 7%,92% 0%,98% 22%,94% 55%,99% 88%,82% 96%,61% 89%,42% 99%,19% 91%,3% 97%,0% 66%,5% 34%)' }}
      />
    );
  }
  if (id === 'staggered') {
    return (
      <div className="bg-white p-[2px] shadow-md rotate-6">
        <div className="w-10 h-7 bg-gradient-to-br from-amber-200 to-pink-200" />
      </div>
    );
  }
  if (id === 'floating') {
    return <div className={`${baseCard} rounded-[3px] shadow-[0_6px_10px_rgba(0,0,0,0.6)]`} />;
  }
  if (id === 'soft-fade') {
    return (
      <div className="w-12 h-9 rounded-full bg-gradient-to-br from-amber-200 to-rose-200 opacity-75 blur-[1px]" />
    );
  }
  return <div className={baseCard} />;
}

export function CreativeToolbar({
  activeTab,
  onTabChange,
  onApplyBackground,
  onApplyMask,
  onApplyEffect,
  onAddDecoration,
  onImportDecoration,
  onAddShape,
  onAddTextPreset,
  onApplyTheme,
  onApplySavedStyle,
  onCopyStyle,
  onPasteStyle,
  onSaveStyle,
  hasCopiedStyle,
}: {
  activeTab: CreativeTab | null;
  onTabChange: (tab: CreativeTab | null) => void;
  onApplyBackground: (bg: BackgroundSpec, scope: 'spread' | 'album') => void;
  onApplyMask: (mask: MaskShape, scope: 'selected' | 'spread' | 'album') => void;
  onApplyEffect: (effect: PhotoEffectKind, scope: 'selected' | 'spread' | 'album') => void;
  onAddDecoration: (assetId: string) => void;
  onImportDecoration: () => void;
  onAddShape: (shape: ShapeKind) => void;
  onAddTextPreset: (preset: TypographyPreset) => void;
  onApplyTheme: (theme: AlbumTheme, scope: 'spread' | 'album') => void;
  onApplySavedStyle: (styleId: string, scope: 'selected' | 'spread' | 'album') => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onSaveStyle: (name: string) => void;
  hasCopiedStyle: boolean;
}) {
  const { project, deleteSavedStyle } = useAlbumStore();
  const [scope, setScope] = useState<'selected' | 'spread' | 'album'>('selected');
  const [styleName, setStyleName] = useState('');
  const [query, setQuery] = useState('');

  const savedStyles = project?.savedStyles || [];
  const q = query.trim().toLowerCase();

  const filteredGradients = useMemo(() => BACKGROUND_GRADIENTS.filter((g) => !q || g.name.toLowerCase().includes(q)), [q]);
  const filteredTextures = useMemo(() => BACKGROUND_TEXTURES.filter((t) => !q || t.name.toLowerCase().includes(q)), [q]);
  const filteredMasks = useMemo(() => MASK_OPTIONS.filter((m) => !q || m.label.toLowerCase().includes(q)), [q]);
  const filteredEffects = useMemo(() => PHOTO_EFFECT_PRESETS.filter((fx) => !q || fx.label.toLowerCase().includes(q)), [q]);
  const filteredDecorations = useMemo(
    () => DECORATION_ASSETS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.category.toLowerCase().includes(q)),
    [q]
  );
  const filteredThemes = useMemo(
    () => BUILTIN_THEMES.filter((t) => !q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)),
    [q]
  );

  return (
    <div className="shrink-0 bg-panel border-t border-line flex flex-col">
      {activeTab && (
        <div className="h-36 border-b border-line px-3 py-2 flex flex-col gap-1.5 overflow-hidden bg-app/60">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-accent">
                {TABS.find((t) => t.id === activeTab)?.label}
              </span>
              {activeTab !== 'shapes' && activeTab !== 'text' && activeTab !== 'styles' && (
                <div className="relative">
                  <Search size={10} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter assets…"
                    className="w-32 bg-panel border border-line rounded pl-6 pr-2 py-0.5 text-[10px] outline-none focus:border-accent"
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {(activeTab === 'masks' || activeTab === 'effects' || activeTab === 'styles') && (
                <div className="flex items-center gap-1 bg-panel border border-line rounded p-0.5 text-[10px]">
                  {(['selected', 'spread', 'album'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setScope(s)}
                      className={`px-2 py-0.5 rounded capitalize cursor-pointer ${scope === s ? 'bg-accent text-neutral-950 font-semibold' : 'text-muted hover:text-fg'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {(activeTab === 'backgrounds' || activeTab === 'textures' || activeTab === 'themes') && (
                <div className="flex items-center gap-1 bg-panel border border-line rounded p-0.5 text-[10px]">
                  {(['spread', 'album'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setScope(s)}
                      className={`px-2 py-0.5 rounded capitalize cursor-pointer ${scope === s ? 'bg-accent text-neutral-950 font-semibold' : 'text-muted hover:text-fg'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <button onClick={() => onTabChange(null)} className="p-0.5 rounded hover:bg-hover text-muted cursor-pointer"><X size={13} /></button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto overflow-y-hidden flex items-center gap-2 pb-1">
            {activeTab === 'themes' && filteredThemes.map((th) => {
              const bgCss =
                th.background.kind === 'linear-gradient'
                  ? `linear-gradient(${th.background.angle ?? 135}deg, ${th.background.color}, ${th.background.color2})`
                  : th.background.kind === 'radial-gradient'
                  ? `radial-gradient(circle, ${th.background.color}, ${th.background.color2})`
                  : th.background.color;
              return (
                <button
                  key={th.id}
                  onClick={() => onApplyTheme(th, scope === 'album' ? 'album' : 'spread')}
                  title={th.description}
                  className="w-44 h-24 shrink-0 rounded-lg border border-line hover:border-accent overflow-hidden bg-panel flex flex-col cursor-pointer transition text-left"
                >
                  {/* Real miniature rendered spread preview */}
                  <div
                    className="relative h-16 w-full flex items-center justify-between px-2 py-1.5 overflow-hidden"
                    style={{ background: bgCss }}
                  >
                    {/* Center crease hint */}
                    <span className="absolute inset-y-0 left-1/2 w-px border-l border-dashed border-black/20" />
                    {/* Left hero photo frame with theme border & corner radius */}
                    <div
                      className="w-[46%] h-full bg-gradient-to-br from-amber-300/80 via-rose-300/75 to-indigo-400/70 shadow-sm flex items-end p-0.5"
                      style={{
                        border: th.borderWidthMm > 0 ? `1.5px solid ${th.borderColor}` : 'none',
                        borderRadius: `${Math.min(4, th.cornerRadiusMm)}px`,
                      }}
                    >
                      <span className="text-[6px] px-0.5 rounded bg-black/40 text-white" style={{ fontFamily: th.fontHeading }}>Aa</span>
                    </div>
                    {/* Right editorial pair + sample title */}
                    <div className="w-[46%] h-full flex flex-col justify-between gap-1">
                      <div
                        className="h-[58%] w-full bg-gradient-to-tr from-sky-200/80 via-amber-200/80 to-stone-300/80 shadow-sm"
                        style={{
                          border: th.borderWidthMm > 0 ? `1.5px solid ${th.borderColor}` : 'none',
                          borderRadius: `${Math.min(4, th.cornerRadiusMm)}px`,
                        }}
                      />
                      <div className="text-[7px] font-semibold truncate text-center leading-none" style={{ color: th.headingColor, fontFamily: th.fontHeading }}>
                        Forever Together
                      </div>
                    </div>
                  </div>
                  <div className="px-2 py-1 flex-1 flex items-center justify-between gap-1 bg-panel">
                    <span className="text-[10px] font-semibold truncate">{th.name}</span>
                    <div className="flex gap-0.5 shrink-0">
                      {th.palette.slice(0, 3).map((hex, i) => (
                        <span key={i} className="w-2 h-2 rounded-full border border-white/20" style={{ background: hex }} />
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}

            {activeTab === 'backgrounds' && (
              <>
                {BG_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onApplyBackground({ kind: 'solid', color: hex }, scope === 'album' ? 'album' : 'spread')}
                    className="w-16 h-20 shrink-0 rounded-lg border border-line hover:border-accent transition cursor-pointer flex flex-col items-center justify-end p-1"
                    style={{ background: hex }}
                  >
                    <span className="text-[9px] font-mono bg-black/55 text-white px-1 rounded">{hex}</span>
                  </button>
                ))}
                {filteredGradients.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onApplyBackground(g.spec, scope === 'album' ? 'album' : 'spread')}
                    className="w-24 h-20 shrink-0 rounded-lg border border-line hover:border-accent transition cursor-pointer flex items-end p-1"
                    style={{
                      background:
                        g.spec.kind === 'linear-gradient'
                          ? `linear-gradient(${g.spec.angle ?? 135}deg, ${g.spec.color}, ${g.spec.color2})`
                          : `radial-gradient(circle, ${g.spec.color}, ${g.spec.color2})`,
                    }}
                  >
                    <span className="text-[9px] bg-black/55 text-white px-1 rounded truncate w-full">{g.name}</span>
                  </button>
                ))}
              </>
            )}

            {activeTab === 'textures' && filteredTextures.map((tex) => {
              const url = svgToDataUrl(tex.buildSvg(180, 120, tex.baseColor, tex.accentColor));
              return (
                <button
                  key={tex.id}
                  onClick={() => onApplyBackground({ kind: 'texture', color: tex.baseColor, color2: tex.accentColor, textureId: tex.id }, scope === 'album' ? 'album' : 'spread')}
                  className="w-28 h-20 shrink-0 rounded-lg border border-line hover:border-accent overflow-hidden relative cursor-pointer"
                >
                  <img src={url} alt={tex.name} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 right-1 text-[9px] bg-black/60 text-white px-1 rounded truncate">{tex.name}</span>
                </button>
              );
            })}

            {activeTab === 'masks' && filteredMasks.map((m) => (
              <button
                key={m.id}
                onClick={() => onApplyMask(m.id, scope)}
                title={m.description}
                className="w-22 h-20 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1.5 cursor-pointer p-1.5"
              >
                <svg viewBox="0 0 60 44" className="w-12 h-9">
                  <defs>
                    <clipPath id={`mp_${m.id}`}>
                      <path d={buildMaskSvgPath(m.id, 60, 44, 7)} />
                    </clipPath>
                    <linearGradient id={`mg_${m.id}`} x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#fde68a" />
                      <stop offset="55%" stopColor="#fb923c" />
                      <stop offset="100%" stopColor="#4f46e5" />
                    </linearGradient>
                  </defs>
                  {/* Sample photographic scene clipped by the actual mask path */}
                  <g clipPath={`url(#mp_${m.id})`} opacity={m.id === 'soft-edge' || m.id === 'feathered' ? 0.72 : 1}>
                    <rect width="60" height="44" fill={`url(#mg_${m.id})`} />
                    <circle cx="44" cy="13" r="6" fill="#fef9c3" opacity="0.9" />
                    <path d="M0 36 L18 18 L34 32 L46 21 L60 36 V44 H0 Z" fill="#1e293b" opacity="0.72" />
                  </g>
                </svg>
                <span className="text-[9px] truncate w-full text-center">{m.label}</span>
              </button>
            ))}

            {activeTab === 'effects' && filteredEffects.map((fx) => (
              <button
                key={fx.id}
                onClick={() => onApplyEffect(fx.id, scope)}
                title={fx.description}
                className="w-24 h-20 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1.5 cursor-pointer px-1.5 text-center"
              >
                <EffectMiniPreview id={fx.id} />
                <span className="text-[9px] font-medium truncate w-full">{fx.label}</span>
              </button>
            ))}

            {activeTab === 'decorations' && (
              <>
                <button
                  onClick={onImportDecoration}
                  className="w-24 h-20 shrink-0 rounded-lg border border-dashed border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20 flex flex-col items-center justify-center gap-1 cursor-pointer text-amber-400"
                >
                  <Upload size={15} />
                  <span className="text-[10px] font-medium">Import PNG/SVG</span>
                </button>
                {filteredDecorations.map((d) => {
                  const preview = svgToDataUrl(resolveDecorationSvg(d.svgMarkup, '#f4f4f5'));
                  return (
                    <button
                      key={d.id}
                      onClick={() => onAddDecoration(d.id)}
                      className="w-22 h-20 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer p-1.5"
                    >
                      <img src={preview} alt={d.name} className="h-11 max-w-full object-contain" />
                      <span className="text-[9px] text-muted truncate w-full text-center">{d.name}</span>
                    </button>
                  );
                })}
              </>
            )}

            {activeTab === 'shapes' && (
              (['rect', 'frame', 'circle', 'ellipse', 'line', 'divider'] as ShapeKind[]).map((sh) => (
                <button
                  key={sh}
                  onClick={() => onAddShape(sh)}
                  className="w-22 h-20 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer capitalize"
                >
                  <ImagePlus size={15} className="text-muted" />
                  <span className="text-[10px]">{sh}</span>
                </button>
              ))
            )}

            {activeTab === 'text' && TYPOGRAPHY_PRESETS.map((tp) => (
              <button
                key={tp.id}
                onClick={() => onAddTextPreset(tp)}
                className="w-40 h-20 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer px-2 text-center"
              >
                <span
                  className="text-xs truncate w-full text-fg"
                  style={{ fontFamily: tp.fontFamily, fontStyle: tp.fontStyle, fontWeight: tp.fontWeight }}
                >
                  {tp.text.slice(0, 22)}
                </span>
                <span className="text-[9px] text-amber-400 font-medium">{tp.label}</span>
              </button>
            ))}

            {activeTab === 'styles' && (
              <>
                <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-line">
                  <button onClick={onCopyStyle} className="px-2.5 py-2 rounded-md bg-elevated border border-line hover:bg-hover text-[11px] cursor-pointer">Copy Style</button>
                  <button onClick={onPasteStyle} disabled={!hasCopiedStyle} className="px-2.5 py-2 rounded-md bg-elevated border border-line hover:bg-hover text-[11px] cursor-pointer disabled:opacity-40">Paste Style</button>
                  <input
                    value={styleName}
                    onChange={(e) => setStyleName(e.target.value)}
                    placeholder="Style name…"
                    className="w-28 bg-panel border border-line rounded px-2 py-1.5 text-[11px] outline-none focus:border-accent"
                  />
                  <button
                    onClick={() => {
                      if (!styleName.trim()) return;
                      onSaveStyle(styleName.trim());
                      setStyleName('');
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-accent text-neutral-950 font-semibold text-[11px] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                {savedStyles.length === 0 ? (
                  <span className="text-xs text-muted px-2">No saved styles yet — select a styled photo and click Save.</span>
                ) : (
                  savedStyles.map((st) => (
                    <div key={st.id} className="relative group shrink-0">
                      <button
                        onClick={() => onApplySavedStyle(st.id, scope)}
                        className="px-3 h-16 rounded-lg border border-line bg-elevated hover:border-accent text-[11px] font-medium cursor-pointer flex items-center gap-1.5"
                      >
                        <Bookmark size={12} className="text-amber-400" />
                        {st.name}
                      </button>
                      <button
                        onClick={() => deleteSavedStyle(st.id)}
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white hidden group-hover:flex items-center justify-center text-[9px] cursor-pointer"
                        title="Delete saved style"
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Creative Tool Strip */}
      <div className="h-9 px-2 flex items-center gap-1 overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => { setQuery(''); onTabChange(activeTab === id ? null : id); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer transition ${
              activeTab === id ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' : 'text-muted hover:text-fg hover:bg-hover border border-transparent'
            }`}
          >
            <Icon size={12} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
