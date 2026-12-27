import { useState } from 'react';
import {
  Bookmark,
  Frame,
  ImagePlus,
  Layers,
  Palette,
  Shapes,
  Sparkles,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { BACKGROUND_GRADIENTS, BACKGROUND_TEXTURES, DECORATION_ASSETS, resolveDecorationSvg, svgToDataUrl } from '../../shared/decorations';
import { MASK_OPTIONS, PHOTO_EFFECT_PRESETS } from '../../shared/photoEffects';
import { BG_SWATCHES } from '../../shared/units';
import type { BackgroundSpec, MaskShape, PhotoEffectKind, ShapeKind } from '../../shared/types';
import { useAlbumStore } from '../store/useAlbumStore';

export type CreativeTab = 'backgrounds' | 'textures' | 'masks' | 'effects' | 'decorations' | 'shapes' | 'text' | 'styles';

const TABS: Array<{ id: CreativeTab; label: string; icon: typeof Palette }> = [
  { id: 'backgrounds', label: 'Backgrounds', icon: Palette },
  { id: 'textures', label: 'Textures', icon: Layers },
  { id: 'masks', label: 'Masks', icon: Frame },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'decorations', label: 'Decorations', icon: Wand2 },
  { id: 'shapes', label: 'Shapes', icon: Shapes },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'styles', label: 'Saved Styles', icon: Bookmark },
];

export function CreativeToolbar({
  activeTab,
  onTabChange,
  onApplyBackground,
  onApplyMask,
  onApplyEffect,
  onAddDecoration,
  onImportDecoration,
  onAddShape,
  onAddText,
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
  onAddText: (preset: 'title' | 'caption' | 'quote') => void;
  onApplySavedStyle: (styleId: string, scope: 'selected' | 'spread' | 'album') => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onSaveStyle: (name: string) => void;
  hasCopiedStyle: boolean;
}) {
  const { project, deleteSavedStyle } = useAlbumStore();
  const [scope, setScope] = useState<'selected' | 'spread' | 'album'>('selected');
  const [styleName, setStyleName] = useState('');

  const savedStyles = project?.savedStyles || [];

  return (
    <div className="shrink-0 bg-panel border-t border-line flex flex-col">
      {/* Compact Drawer Content */}
      {activeTab && (
        <div className="h-32 border-b border-line px-3 py-2 flex flex-col gap-1.5 overflow-hidden bg-app/55">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-accent">
              {TABS.find((t) => t.id === activeTab)?.label}
            </span>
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
              {activeTab === 'backgrounds' && (
                <div className="flex items-center gap-1 bg-panel border border-line rounded p-0.5 text-[10px]">
                  {(['spread', 'album'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setScope(s === 'album' ? 'album' : 'spread')}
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
            {activeTab === 'backgrounds' && (
              <>
                {BG_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onApplyBackground({ kind: 'solid', color: hex }, scope === 'album' ? 'album' : 'spread')}
                    className="w-16 h-16 shrink-0 rounded-lg border border-line hover:border-accent transition cursor-pointer flex flex-col items-center justify-end p-1"
                    style={{ background: hex }}
                    title={`Solid ${hex}`}
                  >
                    <span className="text-[9px] font-mono bg-black/55 text-white px-1 rounded">{hex}</span>
                  </button>
                ))}
                {BACKGROUND_GRADIENTS.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onApplyBackground(g.spec, scope === 'album' ? 'album' : 'spread')}
                    className="w-20 h-16 shrink-0 rounded-lg border border-line hover:border-accent transition cursor-pointer flex items-end p-1"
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

            {activeTab === 'textures' && BACKGROUND_TEXTURES.map((tex) => {
              const url = svgToDataUrl(tex.buildSvg(160, 110, tex.baseColor, tex.accentColor));
              return (
                <button
                  key={tex.id}
                  onClick={() => onApplyBackground({ kind: 'texture', color: tex.baseColor, color2: tex.accentColor, textureId: tex.id }, scope === 'album' ? 'album' : 'spread')}
                  className="w-24 h-16 shrink-0 rounded-lg border border-line hover:border-accent overflow-hidden relative cursor-pointer"
                >
                  <img src={url} alt={tex.name} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 right-1 text-[9px] bg-black/60 text-white px-1 rounded truncate">{tex.name}</span>
                </button>
              );
            })}

            {activeTab === 'masks' && MASK_OPTIONS.map((m) => (
              <button
                key={m.id}
                onClick={() => onApplyMask(m.id, scope)}
                title={m.description}
                className="w-20 h-16 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer p-1"
              >
                <div className="w-9 h-7 bg-amber-400/75 border border-amber-300" style={{
                  borderRadius: m.id === 'rounded' ? '6px' : m.id === 'circle' ? '9999px' : m.id === 'ellipse' ? '50%' : m.id === 'arch' ? '9999px 9999px 0 0' : '1px',
                  clipPath: m.id === 'diamond' ? 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)' : m.id === 'heart' ? 'polygon(50% 90%,10% 45%,20% 15%,42% 15%,50% 30%,58% 15%,80% 15%,90% 45%)' : undefined,
                  opacity: m.id === 'soft-edge' ? 0.65 : 1,
                }} />
                <span className="text-[10px] truncate w-full text-center">{m.label}</span>
              </button>
            ))}

            {activeTab === 'effects' && PHOTO_EFFECT_PRESETS.map((fx) => (
              <button
                key={fx.id}
                onClick={() => onApplyEffect(fx.id, scope)}
                title={fx.description}
                className="w-24 h-16 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-0.5 cursor-pointer px-2 text-center"
              >
                <Sparkles size={14} className="text-amber-400" />
                <span className="text-[10px] font-medium">{fx.label}</span>
              </button>
            ))}

            {activeTab === 'decorations' && (
              <>
                <button
                  onClick={onImportDecoration}
                  className="w-24 h-16 shrink-0 rounded-lg border border-dashed border-amber-500/60 bg-amber-500/10 hover:bg-amber-500/20 flex flex-col items-center justify-center gap-1 cursor-pointer text-amber-400"
                >
                  <Upload size={14} />
                  <span className="text-[10px] font-medium">Import PNG/SVG</span>
                </button>
                {DECORATION_ASSETS.map((d) => {
                  const preview = svgToDataUrl(resolveDecorationSvg(d.svgMarkup, '#f4f4f5'));
                  return (
                    <button
                      key={d.id}
                      onClick={() => onAddDecoration(d.id)}
                      className="w-20 h-16 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer p-1"
                    >
                      <img src={preview} alt={d.name} className="h-9 max-w-full object-contain" />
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
                  className="w-20 h-16 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-1 cursor-pointer capitalize"
                >
                  <ImagePlus size={14} className="text-muted" />
                  <span className="text-[10px]">{sh}</span>
                </button>
              ))
            )}

            {activeTab === 'text' && (
              (['title', 'caption', 'quote'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => onAddText(t)}
                  className="w-28 h-16 shrink-0 rounded-lg border border-line bg-elevated hover:border-accent flex flex-col items-center justify-center gap-0.5 cursor-pointer capitalize"
                >
                  <Type size={16} className="text-amber-400" />
                  <span className="text-[11px] font-medium">Add {t}</span>
                </button>
              ))
            )}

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
                        className="px-3 h-14 rounded-lg border border-line bg-elevated hover:border-accent text-[11px] font-medium cursor-pointer flex items-center gap-1.5"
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
            onClick={() => onTabChange(activeTab === id ? null : id)}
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
