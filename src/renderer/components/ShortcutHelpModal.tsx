import { useMemo, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';

interface ShortcutEntry {
  group: string;
  keys: string;
  desc: string;
}

const SHORTCUTS: ShortcutEntry[] = [
  { group: 'General & History', keys: 'Ctrl + Z', desc: 'Undo last edit (including sliders & positions)' },
  { group: 'General & History', keys: 'Ctrl + Shift + Z / Ctrl + Y', desc: 'Redo edit' },
  { group: 'General & History', keys: '?  or  Ctrl + /', desc: 'Open this searchable shortcut reference' },
  { group: 'General & History', keys: 'Esc', desc: 'Close dropdowns / modals' },

  { group: 'Layout Presets', keys: 'L', desc: 'Toggle Layout Presets gallery' },
  { group: 'Layout Presets', keys: 'Shift + L', desc: 'Open presets filtered for active spread photo count' },
  { group: 'Layout Presets', keys: 'Alt + 0', desc: 'Open presets showing all layouts' },
  { group: 'Layout Presets', keys: 'Alt + 1 … Alt + 8', desc: 'Open presets filtered by 1–8+ photos' },
  { group: 'Layout Presets', keys: '1 – 9', desc: 'Apply corresponding preset while gallery is open' },
  { group: 'Layout Presets', keys: 'Arrow Keys / Enter', desc: 'Navigate & apply highlighted preset' },
  { group: 'Layout Presets', keys: '[  /  ]', desc: 'Cycle previous / next layout of same photo count' },
  { group: 'Layout Presets', keys: 'Alt + R / Alt + Shift + R', desc: 'Mirror current layout horizontally / vertically' },
  { group: 'Layout Presets', keys: 'R', desc: 'Shuffle reactive layout' },

  { group: 'Layers & Editing', keys: 'Ctrl + D', desc: 'Duplicate selected element' },
  { group: 'Layers & Editing', keys: 'Ctrl + G / Ctrl + Shift + G', desc: 'Group / ungroup selected elements' },
  { group: 'Layers & Editing', keys: 'Ctrl + ] / Ctrl + [', desc: 'Bring layer forward / send backward' },
  { group: 'Layers & Editing', keys: 'Ctrl + Shift + C / V', desc: 'Copy / paste photo style' },
  { group: 'Layers & Editing', keys: 'Ctrl + Shift + L', desc: 'Lock / unlock active spread' },
  { group: 'Layers & Editing', keys: 'Alt + Drag', desc: 'Swap photos between two frames (Free mode)' },
  { group: 'Layers & Editing', keys: 'Delete / Backspace', desc: 'Clear slot, remove element, or delete blank spread' },

  { group: 'Navigation & View', keys: 'PageUp / PageDown', desc: 'Previous / next spread' },
  { group: 'Navigation & View', keys: 'Ctrl + Shift + P', desc: 'Toggle full-screen album preview' },

  { group: 'Photo Selection (Swipe)', keys: '→  /  ←', desc: 'Next / previous photo' },
  { group: 'Photo Selection (Swipe)', keys: 'Space', desc: 'Keep photo' },
  { group: 'Photo Selection (Swipe)', keys: 'X', desc: 'Reject photo' },
  { group: 'Photo Selection (Swipe)', keys: '↑', desc: 'Mark photo as Favorite' },
  { group: 'Photo Selection (Swipe)', keys: '1 – 5', desc: 'Set star rating' },
];

export function ShortcutHelpModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SHORTCUTS;
    return SHORTCUTS.filter((s) => s.keys.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q) || s.group.toLowerCase().includes(q));
  }, [query]);

  const groups = useMemo(() => {
    const map = new Map<string, ShortcutEntry[]>();
    for (const s of filtered) {
      if (!map.has(s.group)) map.set(s.group, []);
      map.get(s.group)!.push(s);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-2xl max-h-[82vh] bg-panel border border-line rounded-xl shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard size={16} className="text-accent" />
            <h2 className="text-sm font-semibold">Keyboard Shortcuts Reference</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-hover cursor-pointer"><X size={16} /></button>
        </div>

        <div className="px-4 py-2.5 border-b border-line">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shortcuts (e.g. preset, undo, mirror, style)…"
              className="w-full bg-app border border-line rounded-md pl-8 pr-3 py-1.5 text-xs outline-none focus:border-accent"
            />
          </div>
        </div>

        <div className="p-4 overflow-auto space-y-4">
          {groups.length === 0 ? (
            <div className="text-center text-xs text-muted py-6">No matching shortcuts found.</div>
          ) : (
            groups.map(([group, items]) => (
              <div key={group}>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted mb-1.5">{group}</div>
                <div className="border border-line rounded-lg divide-y divide-line overflow-hidden">
                  {items.map((item) => (
                    <div key={`${item.group}-${item.keys}`} className="px-3 py-2 flex items-center justify-between gap-3 bg-app/40">
                      <span className="text-xs text-fg">{item.desc}</span>
                      <kbd className="px-2 py-0.5 rounded bg-elevated border border-line font-mono text-[10px] text-amber-400 shrink-0">
                        {item.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
