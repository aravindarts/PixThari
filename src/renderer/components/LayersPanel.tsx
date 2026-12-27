import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Lock,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import type { PhotoRecord, ProjectConfig, SpreadVariant } from '../../shared/types';
import { resolveVariantElements } from '../../shared/layoutEngine';

export function LayersPanel({
  config,
  variant,
  photos,
  selectedElId,
  onSelect,
  onToggleVisible,
  onToggleLock,
  onDuplicate,
  onDelete,
  onMoveZ,
  onRename,
}: {
  config: ProjectConfig;
  variant: SpreadVariant;
  photos: PhotoRecord[];
  selectedElId: string | null;
  onSelect: (id: string, photoId: string | null) => void;
  onToggleVisible: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMoveZ: (id: string, dir: 'up' | 'down' | 'front' | 'back') => void;
  onRename: (id: string, name: string) => void;
}) {
  const resolved = resolveVariantElements(config, variant);
  const photoMap = new Map(photos.map((p) => [p.id, p]));

  type LayerRow = {
    id: string;
    label: string;
    kind: 'photo' | 'text' | 'shape' | 'decoration';
    photoId: string | null;
    visible: boolean;
    locked: boolean;
    canReorder: boolean;
  };

  const rows: LayerRow[] = [];
  if (variant.editorMode === 'free') {
    for (let i = variant.elements.length - 1; i >= 0; i--) {
      const el = variant.elements[i];
      if (el.kind === 'photo') {
        const p = el.photoId ? photoMap.get(el.photoId) : null;
        rows.push({
          id: el.id,
          label: el.name || p?.filename || `Empty Slot ${(el.slotIndex ?? i) + 1}`,
          kind: 'photo',
          photoId: el.photoId,
          visible: el.visible !== false,
          locked: Boolean(el.locked),
          canReorder: true,
        });
      } else if (el.kind === 'text') {
        rows.push({
          id: el.id,
          label: el.name || el.text.slice(0, 20) || 'Text',
          kind: 'text',
          photoId: null,
          visible: el.visible !== false,
          locked: Boolean(el.locked),
          canReorder: true,
        });
      } else if (el.kind === 'shape') {
        rows.push({
          id: el.id,
          label: el.name || `Shape (${el.shapeType})`,
          kind: 'shape',
          photoId: null,
          visible: el.visible !== false,
          locked: Boolean(el.locked),
          canReorder: true,
        });
      } else {
        rows.push({
          id: el.id,
          label: el.name || 'Decoration',
          kind: 'decoration',
          photoId: null,
          visible: el.visible !== false,
          locked: Boolean(el.locked),
          canReorder: true,
        });
      }
    }
  } else {
    for (const t of [...resolved.texts].reverse()) {
      rows.push({ id: t.id, label: t.name || t.text.slice(0, 20), kind: 'text', photoId: null, visible: t.visible !== false, locked: Boolean(t.locked), canReorder: true });
    }
    for (const d of [...resolved.decorations].reverse()) {
      rows.push({ id: d.id, label: d.name || 'Decoration', kind: 'decoration', photoId: null, visible: d.visible !== false, locked: Boolean(d.locked), canReorder: true });
    }
    for (const s of [...resolved.shapes].reverse()) {
      rows.push({ id: s.id, label: s.name || `Shape (${s.shapeType})`, kind: 'shape', photoId: null, visible: s.visible !== false, locked: Boolean(s.locked), canReorder: true });
    }
    for (const p of [...resolved.photos].reverse()) {
      const ph = p.photoId ? photoMap.get(p.photoId) : null;
      rows.push({ id: p.id, label: ph?.filename || 'Photo Frame', kind: 'photo', photoId: p.photoId, visible: true, locked: false, canReorder: false });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1">
          <Layers size={11} /> Layers ({rows.length})
        </div>
        {variant.editorMode !== 'free' && (
          <span className="text-[9px] text-muted">Switch to Free mode for full reorder</span>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="p-4 text-center text-xs text-muted border border-dashed border-line rounded-lg">
          No layers on this spread yet.
        </div>
      ) : (
        <div className="space-y-1">
          {rows.map((r) => {
            const active = selectedElId === r.id;
            const Icon = r.kind === 'photo' ? ImageIcon : r.kind === 'text' ? Type : r.kind === 'shape' ? Shapes : Sparkles;
            return (
              <div
                key={r.id}
                onClick={() => onSelect(r.id, r.photoId)}
                className={`p-1.5 rounded-md border flex items-center gap-1.5 cursor-pointer transition ${
                  active ? 'bg-amber-500/15 border-amber-500/50' : 'bg-app border-line hover:bg-hover'
                }`}
              >
                <Icon size={12} className={active ? 'text-amber-400 shrink-0' : 'text-muted shrink-0'} />
                <input
                  value={r.label}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onRename(r.id, e.target.value)}
                  disabled={!r.canReorder}
                  className="flex-1 min-w-0 bg-transparent text-[11px] outline-none truncate disabled:opacity-90"
                />
                {r.canReorder && (
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => onMoveZ(r.id, 'up')} title="Bring Forward" className="p-0.5 rounded hover:bg-elevated text-muted hover:text-fg cursor-pointer"><ArrowUp size={10} /></button>
                    <button onClick={() => onMoveZ(r.id, 'down')} title="Send Backward" className="p-0.5 rounded hover:bg-elevated text-muted hover:text-fg cursor-pointer"><ArrowDown size={10} /></button>
                    <button onClick={() => onToggleVisible(r.id)} title="Toggle Visibility" className="p-0.5 rounded hover:bg-elevated text-muted hover:text-fg cursor-pointer">
                      {r.visible ? <Eye size={10} /> : <EyeOff size={10} className="text-red-400" />}
                    </button>
                    <button onClick={() => onToggleLock(r.id)} title="Toggle Lock" className="p-0.5 rounded hover:bg-elevated text-muted hover:text-fg cursor-pointer">
                      {r.locked ? <Lock size={10} className="text-amber-400" /> : <Unlock size={10} />}
                    </button>
                    <button onClick={() => onDuplicate(r.id)} title="Duplicate (Ctrl+D)" className="p-0.5 rounded hover:bg-elevated text-muted hover:text-fg cursor-pointer"><Copy size={10} /></button>
                    <button onClick={() => onDelete(r.id)} title="Delete" className="p-0.5 rounded hover:bg-red-500/20 text-muted hover:text-red-400 cursor-pointer"><Trash2 size={10} /></button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
