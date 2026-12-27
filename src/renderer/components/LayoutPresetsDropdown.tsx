import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, LayoutGrid } from 'lucide-react';
import { LAYOUT_PRESETS, PRESET_TABS, classifyCanvasRatio } from '../../shared/layoutPresets';
import { getActiveSpread, getActiveVariant, useAlbumStore } from '../store/useAlbumStore';

export const PRESET_GRID_COLS = 4;

export function getPresetsForTab(tabId: string) {
  const tabDef = PRESET_TABS.find((t) => t.id === tabId) || PRESET_TABS[0];
  const custom = useAlbumStore.getState().project?.customPresets || [];
  return [...custom, ...LAYOUT_PRESETS].filter((p) => tabDef.match(p.photoCount));
}

export function LayoutPresetsDropdown() {
  const store = useAlbumStore();
  const {
    project,
    presetsOpen,
    presetsTab,
    presetsFocusIdx,
    setPresetsOpen,
    setPresetsTab,
    setPresetsFocusIdx,
    togglePresetsDropdown,
    applyLayoutPreset,
    saveActiveSpreadAsPreset,
    exportCustomPresetsJson,
    importCustomPresetsJson,
    toast,
  } = store;

  const [hoverId, setHoverId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!presetsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [presetsOpen, setPresetsOpen]);

  const spread = getActiveSpread(store);
  const variant = getActiveVariant(spread);
  const activePresetId = variant?.activePresetId ?? null;

  const canvasRatio = useMemo(() => {
    if (!project) return 2;
    return project.config.trimWidthMm / Math.max(1, project.config.trimHeightMm);
  }, [project]);

  const ratioClass = project
    ? classifyCanvasRatio(project.config.trimWidthMm, project.config.trimHeightMm)
    : 'panoramic';

  const filtered = useMemo(() => getPresetsForTab(presetsTab), [presetsTab]);

  // Scroll keyboard-focused thumbnail cleanly into view whenever focus moves
  useEffect(() => {
    if (!presetsOpen) return;
    const el = itemRefs.current[presetsFocusIdx];
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [presetsOpen, presetsFocusIdx, presetsTab]);

  const svgW = 120;
  const svgH = Math.max(38, Math.min(82, Math.round(svgW / canvasRatio)));
  const hovered = hoverId
    ? LAYOUT_PRESETS.find((p) => p.id === hoverId)
    : filtered[presetsFocusIdx] || null;

  const tabHint = (id: string) => (id === 'all' ? 'Alt+0' : id === '8+' ? 'Alt+8' : `Alt+${id}`);

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={togglePresetsDropdown}
        disabled={!spread || spread.isLocked}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition cursor-pointer disabled:opacity-40 ${
          presetsOpen || activePresetId
            ? 'bg-amber-500/15 border-accent text-accent'
            : 'bg-elevated border-line hover:bg-hover text-fg'
        }`}
        title="Layout Presets (L) · Shift+L Match Spread · [ / ] Cycle"
      >
        <LayoutGrid size={12} />
        <span>Layout Presets</span>
        <span className="text-[9px] px-1 rounded bg-black/25 text-muted mono">L</span>
      </button>

      {presetsOpen && project && (
        <div
          className="fixed z-[90] mt-2 w-[660px] max-w-[94vw] bg-panel border border-line-strong rounded-xl shadow-2xl overflow-hidden flex flex-col"
          style={{
            top: rootRef.current ? rootRef.current.getBoundingClientRect().bottom : 88,
            left: Math.min(
              window.innerWidth - 676,
              Math.max(12, rootRef.current ? rootRef.current.getBoundingClientRect().left : 160)
            ),
          }}
        >
          {/* Header & Photo Count Tabs with Shortcut Hints */}
          <div className="px-3.5 pt-3 pb-2 border-b border-line bg-panel">
            <div className="flex items-center justify-between mb-2 gap-2">
              <div className="flex items-center gap-2">
                <LayoutGrid size={14} className="text-accent" />
                <span className="text-xs font-semibold">Layout Presets</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-elevated border border-line text-muted mono">
                  {filtered.length} layouts
                </span>
              </div>
              <span className="text-[10px] text-dim mono">
                {canvasRatio.toFixed(1)}:1 ratio
              </span>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {PRESET_TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setPresetsTab(t.id)}
                  className={`flex flex-col items-center px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                    presetsTab === t.id
                      ? 'bg-accent text-neutral-950 font-semibold'
                      : 'bg-elevated text-muted hover:text-fg hover:bg-hover'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className={`text-[8px] mono leading-tight ${presetsTab === t.id ? 'text-neutral-900/75' : 'text-dim'}`}>
                    {tabHint(t.id)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable 4-Column SVG Gallery */}
          <div className="p-3 grid grid-cols-4 gap-2.5 max-h-[420px] overflow-y-auto bg-app/70">
            {filtered.map((preset, idx) => {
              const isSelected = preset.id === activePresetId;
              const isFocused = idx === presetsFocusIdx;
              const isMatch = preset.supportedRatios.includes(ratioClass);
              const pad = 6;
              const gap = 2.5;
              const innerW = svgW - pad * 2;
              const innerH = svgH - pad * 2;
              return (
                <button
                  key={preset.id}
                  ref={(el) => { itemRefs.current[idx] = el; }}
                  onMouseEnter={() => {
                    setHoverId(preset.id);
                    setPresetsFocusIdx(idx);
                  }}
                  onMouseLeave={() => setHoverId(null)}
                  onClick={() => {
                    applyLayoutPreset(preset, { silent: true });
                    toast(`${preset.name} — ${idx + 1} of ${filtered.length} layouts`, 'ok');
                    setPresetsOpen(false);
                  }}
                  title={idx < 9 ? `${preset.name} (${idx + 1})` : preset.name}
                  className={`group relative flex flex-col gap-1 p-1.5 rounded-lg border text-left transition cursor-pointer ${
                    isFocused
                      ? 'bg-amber-500/15 border-accent ring-2 ring-accent/70 shadow-lg shadow-amber-500/10'
                      : isSelected
                      ? 'bg-amber-500/10 border-accent/80 ring-1 ring-accent/50'
                      : 'bg-panel border-line hover:border-line-strong hover:bg-elevated'
                  } ${isMatch ? '' : 'opacity-75 hover:opacity-100'}`}
                >
                  {/* Numbered keyboard shortcut badge (1-9) */}
                  {idx < 9 && (
                    <span
                      className={`absolute top-1 left-1 z-10 w-4 h-4 rounded text-[9px] font-bold mono flex items-center justify-center shadow ${
                        isFocused
                          ? 'bg-accent text-neutral-950'
                          : 'bg-neutral-950/75 text-neutral-200 border border-white/15'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}

                  {isSelected && (
                    <span className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 rounded-full bg-emerald-500 text-neutral-950 flex items-center justify-center shadow">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}

                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-auto rounded-xs bg-[#FAF8F5] shadow-inner"
                  >
                    <line
                      x1={svgW / 2}
                      y1={0}
                      x2={svgW / 2}
                      y2={svgH}
                      stroke="rgba(15,23,42,0.14)"
                      strokeWidth="0.7"
                      strokeDasharray="2 2"
                    />
                    {preset.frames.map((nf, fIdx) => {
                      const rx = pad + nf.x * innerW + (nf.x > 1e-4 ? gap / 2 : 0);
                      const ry = pad + nf.y * innerH + (nf.y > 1e-4 ? gap / 2 : 0);
                      const rw = Math.max(
                        2,
                        nf.w * innerW - (nf.x > 1e-4 ? gap / 2 : 0) - (nf.x + nf.w < 1 - 1e-4 ? gap / 2 : 0)
                      );
                      const rh = Math.max(
                        2,
                        nf.h * innerH - (nf.y > 1e-4 ? gap / 2 : 0) - (nf.y + nf.h < 1 - 1e-4 ? gap / 2 : 0)
                      );
                      return (
                        <g key={fIdx}>
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            rx={1.5}
                            className={
                              isFocused || isSelected
                                ? 'fill-amber-500/80'
                                : 'fill-slate-400/75 group-hover:fill-amber-500/75 transition-colors'
                            }
                          />
                          {rw > 11 && rh > 10 && (
                            <text
                              x={rx + rw / 2}
                              y={ry + rh / 2 + 2.2}
                              fontSize="6.5"
                              fontWeight="600"
                              textAnchor="middle"
                              className="fill-white/90 select-none"
                            >
                              {fIdx + 1}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[10px] font-medium truncate text-fg/90">{preset.name}</span>
                    <span className="text-[9px] text-dim mono shrink-0">{preset.photoCount}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer with Keyboard Navigation Instructions */}
          <div className="px-3.5 py-2 border-t border-line bg-panel flex flex-col gap-1 text-[10px] text-muted">
            <div className="flex items-center justify-between">
              {hovered ? (
                <span>
                  <strong className="text-fg">{hovered.name}</strong> · {hovered.photoCount} photo{hovered.photoCount > 1 ? 's' : ''} ·{' '}
                  <span className="capitalize text-accent">{hovered.category}</span>
                </span>
              ) : (
                <span>Ready</span>
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => saveActiveSpreadAsPreset(`Custom ${(project?.spreads.length || 1)}`)}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  + Save Current
                </button>
                <button
                  onClick={importCustomPresetsJson}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  Import JSON
                </button>
                <button
                  onClick={exportCustomPresetsJson}
                  className="px-1.5 py-0.5 rounded bg-elevated border border-line hover:border-accent text-[9px] cursor-pointer"
                >
                  Export JSON
                </button>
                <span className="text-dim mono">{LAYOUT_PRESETS.length + (project?.customPresets?.length || 0)} total</span>
              </div>
            </div>
            <div className="text-dim mono flex flex-wrap gap-x-2.5 gap-y-0.5">
              <span><b className="text-muted">1–9</b> Apply</span>
              <span><b className="text-muted">Arrows</b> Navigate</span>
              <span><b className="text-muted">Enter</b> Select</span>
              <span><b className="text-muted">[ ]</b> Cycle</span>
              <span><b className="text-muted">Alt+R</b> Mirror H</span>
              <span><b className="text-muted">Alt+Shift+R</b> Mirror V</span>
              <span><b className="text-muted">Esc</b> Close</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
