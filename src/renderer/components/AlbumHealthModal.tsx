/**
 * Review & Optimize Album — Non-Destructive Audit & Safe Repair Workflow
 * - Read-only analysis on open (never silently modifies saved projects)
 * - Shows Left/Right/Total coverage, 7-component score breakdown, critical failures & warnings
 * - Per-spread accept/reject repair proposals, preserves locked spreads & photo order
 * - Single atomic Ctrl+Z-reversible undo transaction
 */

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Lock, ShieldCheck, Wrench, X, XCircle } from 'lucide-react';
import { useAlbumStore, getActiveVariant } from '../store/useAlbumStore';
import { analyzeSpreadQuality, type SpreadQualityReport } from '../../shared/layoutQuality';
import { selectBestSmartLayout } from '../../shared/smartLayoutEngine';
import { getPlacedPhotoIds } from '../../shared/layoutEngine';
import type { PhotoRecord, SpreadRecord } from '../../shared/types';

interface RepairProposal {
  spreadId: string;
  spreadNumber: number;
  before: SpreadQualityReport;
  proposedPresetId: string | null;
  proposedPresetName: string;
  proposedReason: string;
  afterScore: number;
  afterLeftPct: number;
  afterRightPct: number;
  applyMode: 'smart-layout' | 'switch-fit-safe';
}

export function AlbumHealthModal({ onClose }: { onClose: () => void }) {
  const { project, mutate, toast, setActiveSpread } = useAlbumStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedFixes, setSelectedFixes] = useState<Set<string>>(new Set());

  const analysis = useMemo(() => {
    if (!project) return { reports: [], proposals: [], unusedCount: 0, dupCount: 0 };
    const photosById = new Map(project.photos.map((p) => [p.id, p]));
    const globalCounts = new Map<string, number>();
    for (const sp of project.spreads) {
      const v = getActiveVariant(sp);
      if (v) for (const id of getPlacedPhotoIds(v)) globalCounts.set(id, (globalCounts.get(id) || 0) + 1);
    }

    const reports: Array<{ sp: SpreadRecord; idx: number; report: SpreadQualityReport }> = [];
    const proposals: RepairProposal[] = [];

    for (let i = 0; i < project.spreads.length; i++) {
      const sp = project.spreads[i];
      const v = getActiveVariant(sp);
      if (!v) continue;
      const report = analyzeSpreadQuality(sp, v, project.config, photosById, { globalPlacedCounts: globalCounts });
      reports.push({ sp, idx: i, report });

      // Generate conservative repair proposals ONLY for unlocked spreads with critical issues
      if (!sp.isLocked && report.status === 'invalid' && report.renderedPhotos > 0) {
        const placedIds = getPlacedPhotoIds(v);
        const placedPhotos = placedIds.map((id) => photosById.get(id)).filter((x): x is PhotoRecord => Boolean(x));

        const smart = selectBestSmartLayout(placedPhotos, project.config, {
          style: placedPhotos.length === 1 ? 'minimal' : 'balanced',
          density: 'balanced',
          gutterSafe: true,
          extraPresets: project.customPresets || [],
        });

        if (smart && placedPhotos.length >= 2) {
          const mockSp: SpreadRecord = {
            ...sp,
            variants: [{ ...v, editorMode: 'free', activePresetId: smart.preset.id, elements: smart.elements }],
          };
          const afterRep = analyzeSpreadQuality(mockSp, mockSp.variants[0], project.config, photosById);
          proposals.push({
            spreadId: sp.id,
            spreadNumber: i + 1,
            before: report,
            proposedPresetId: smart.preset.id,
            proposedPresetName: smart.preset.name,
            proposedReason: `Replaces invalid layout with gutter-safe "${smart.preset.name}" + headroom-safe crop bias.`,
            afterScore: afterRep.finalScore,
            afterLeftPct: afterRep.leftPageCoveragePct,
            afterRightPct: afterRep.rightPageCoveragePct,
            applyMode: 'smart-layout',
          });
        } else {
          // Single photo or extreme crop: non-destructive Fit mode preserves 100% of photo safely
          const mockEls = v.elements.map((e) => (e.kind === 'photo' ? { ...e, fitMode: 'fit' as const, cropPanY: 0 } : e));
          const mockSp: SpreadRecord = { ...sp, variants: [{ ...v, elements: mockEls }] };
          const afterRep = analyzeSpreadQuality(mockSp, mockSp.variants[0], project.config, photosById);
          proposals.push({
            spreadId: sp.id,
            spreadNumber: i + 1,
            before: report,
            proposedPresetId: v.activePresetId ?? null,
            proposedPresetName: 'Safe Fit Mode (No Cropping)',
            proposedReason: 'Switches frame(s) to Fit mode to preserve 100% of the subject without clipping or stretching.',
            afterScore: afterRep.finalScore,
            afterLeftPct: afterRep.leftPageCoveragePct,
            afterRightPct: afterRep.rightPageCoveragePct,
            applyMode: 'switch-fit-safe',
          });
        }
      }
    }

    const unusedCount = project.photos.filter((p) => p.status !== 'reject' && !globalCounts.has(p.id)).length;
    const dupCount = Array.from(globalCounts.values()).filter((c) => c > 1).length;
    return { reports, proposals, unusedCount, dupCount };
  }, [project]);

  if (!project) return null;

  const invalidCount = analysis.reports.filter((r) => r.report.status === 'invalid').length;
  const warningCount = analysis.reports.filter((r) => r.report.status === 'warning').length;
  const validCount = analysis.reports.filter((r) => r.report.status === 'valid').length;
  const proposalById = new Map(analysis.proposals.map((p) => [p.spreadId, p]));

  const toggleFix = (spreadId: string) => {
    setSelectedFixes((prev) => {
      const next = new Set(prev);
      if (next.has(spreadId)) next.delete(spreadId);
      else next.add(spreadId);
      return next;
    });
  };

  const applySelected = () => {
    if (!selectedFixes.size) return;
    const count = selectedFixes.size;
    mutate(`Repair ${count} Spread(s)`, (draft) => {
      const photosById = new Map(draft.photos.map((p) => [p.id, p]));
      for (const sp of draft.spreads) {
        if (!selectedFixes.has(sp.id) || sp.isLocked) continue;
        const prop = proposalById.get(sp.id);
        if (!prop) continue;
        const v = getActiveVariant(sp);
        if (!v) continue;

        if (prop.applyMode === 'smart-layout') {
          const placedIds = getPlacedPhotoIds(v);
          const placedPhotos = placedIds.map((id) => photosById.get(id)).filter((x): x is PhotoRecord => Boolean(x));
          const smart = selectBestSmartLayout(placedPhotos, draft.config, {
            style: placedPhotos.length === 1 ? 'minimal' : 'balanced',
            density: 'balanced',
            gutterSafe: true,
            extraPresets: draft.customPresets || [],
          });
          if (smart) {
            const textsAndDecos = v.elements.filter((e) => e.kind !== 'photo');
            v.editorMode = 'free';
            v.activePresetId = smart.preset.id;
            v.elements = [...smart.elements, ...textsAndDecos];
          }
        } else {
          for (const el of v.elements) {
            if (el.kind === 'photo') {
              el.fitMode = 'fit';
              el.cropPanY = 0;
            }
          }
        }
      }
    });
    toast(`Applied ${count} approved repair(s). Press Ctrl+Z to undo completely.`, 'ok');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-4xl max-h-[86vh] bg-panel border border-line rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={18} className="text-accent" />
            <div>
              <h2 className="text-base font-bold">Review &amp; Optimize Album (Read-Only Analysis)</h2>
              <p className="text-[11px] text-muted">
                No changes are applied until you approve individual spread repairs. All approved repairs undo in one Ctrl+Z.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-hover cursor-pointer"><X size={16} /></button>
        </div>

        {/* Summary KPIs */}
        <div className="px-5 py-3 bg-app/50 border-b border-line grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div className="bg-panel border border-line rounded-lg px-3 py-2">
            <div className="text-[10px] text-dim uppercase">Valid Spreads</div>
            <div className="text-lg font-bold text-emerald-400 mono">{validCount}</div>
          </div>
          <div className="bg-panel border border-line rounded-lg px-3 py-2">
            <div className="text-[10px] text-dim uppercase">Warnings</div>
            <div className="text-lg font-bold text-amber-400 mono">{warningCount}</div>
          </div>
          <div className="bg-panel border border-line rounded-lg px-3 py-2">
            <div className="text-[10px] text-dim uppercase">Critical Invalid</div>
            <div className="text-lg font-bold text-red-400 mono">{invalidCount}</div>
          </div>
          <div className="bg-panel border border-line rounded-lg px-3 py-2">
            <div className="text-[10px] text-dim uppercase">Unused Photos</div>
            <div className="text-lg font-bold mono">{analysis.unusedCount}</div>
          </div>
          <div className="bg-panel border border-line rounded-lg px-3 py-2">
            <div className="text-[10px] text-dim uppercase">Reused Photos</div>
            <div className="text-lg font-bold mono">{analysis.dupCount}</div>
          </div>
        </div>

        {/* Per-spread Audit & Repair List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {analysis.reports.map(({ sp, idx, report }) => {
            const prop = proposalById.get(sp.id);
            const open = expandedId === sp.id;
            const checked = selectedFixes.has(sp.id);
            const StatusIcon = report.status === 'invalid' ? XCircle : report.status === 'warning' ? AlertTriangle : CheckCircle2;
            const statusColor = report.status === 'invalid' ? 'text-red-400' : report.status === 'warning' ? 'text-amber-400' : 'text-emerald-400';

            return (
              <div key={sp.id} className={`border rounded-lg overflow-hidden ${report.status === 'invalid' ? 'border-red-500/45 bg-red-950/10' : 'border-line bg-app/40'}`}>
                <div className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <button onClick={() => setExpandedId(open ? null : sp.id)} className="text-muted hover:text-fg cursor-pointer">
                      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    <StatusIcon size={14} className={`${statusColor} shrink-0`} />
                    <button
                      onClick={() => { setActiveSpread(sp.id); onClose(); }}
                      className="font-semibold hover:text-accent cursor-pointer shrink-0"
                    >
                      Spread #{idx + 1}
                    </button>
                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-elevated border border-line text-muted shrink-0">
                      {report.layoutIntent}
                    </span>
                    <span className="text-[11px] text-dim mono truncate">
                      L {report.leftPageCoveragePct}% · R {report.rightPageCoveragePct}% · Total {report.totalCoveragePct}%
                    </span>
                    {sp.isLocked && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-400 shrink-0"><Lock size={10} /> Locked</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-bold mono ${statusColor}`}>
                      {report.finalScore} {report.status === 'invalid' ? '(INVALID)' : ''}
                    </span>
                    {prop && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] bg-amber-500/15 border border-amber-500/40 rounded px-2 py-0.5 cursor-pointer text-amber-200">
                        <input type="checkbox" checked={checked} onChange={() => toggleFix(sp.id)} className="accent-amber-500" />
                        Fix
                      </label>
                    )}
                  </div>
                </div>

                {open && (
                  <div className="px-4 py-3 border-t border-line bg-panel/60 space-y-2.5 text-[11px]">
                    {/* Component breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mono">
                      <div className="bg-app border border-line rounded px-2 py-1">Composition (25%): <strong>{report.components.composition}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Subject/Face (25%): <strong className="text-amber-300">{report.components.subjectPreservation ?? 'Unverified'}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Aspect Ratio (15%): <strong>{report.components.aspectRatio}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Balance (15%): <strong>{report.components.visualBalance}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Alignment (10%): <strong>{report.components.alignmentSpacing}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Gutter/Consist (5%): <strong>{report.components.consistency}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Print DPI (5%): <strong>{report.components.printQuality}</strong></div>
                      <div className="bg-app border border-line rounded px-2 py-1">Max Crop Loss: <strong>{Math.round(report.maxCropLoss * 100)}%</strong></div>
                    </div>

                    {/* Issues */}
                    <div className="space-y-1">
                      {report.issues.map((iss, i) => (
                        <div key={i} className={iss.severity === 'critical' ? 'text-red-300' : iss.severity === 'warning' ? 'text-amber-300' : 'text-dim'}>
                          • [{iss.severity.toUpperCase()}] {iss.message}
                        </div>
                      ))}
                    </div>

                    {/* Proposed Fix Before / After */}
                    {prop && (
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-100 flex flex-col gap-1">
                        <div className="font-semibold flex items-center gap-1.5"><Wrench size={12} /> Proposed Repair: {prop.proposedPresetName}</div>
                        <div className="text-amber-200/85">{prop.proposedReason}</div>
                        <div className="mono text-[10px]">
                          Before: {report.finalScore} (L {report.leftPageCoveragePct}% / R {report.rightPageCoveragePct}%) → After: <strong>{prop.afterScore}</strong> (L {prop.afterLeftPct}% / R {prop.afterRightPct}%)
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-line bg-app/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            {analysis.proposals.length > 0 && (
              <button
                onClick={() => setSelectedFixes(new Set(analysis.proposals.map((p) => p.spreadId)))}
                className="px-2.5 py-1 rounded bg-elevated border border-line hover:bg-hover cursor-pointer"
              >
                Select All {analysis.proposals.length} Proposed Fixes
              </button>
            )}
            <span className="text-[11px] text-dim">Locked spreads &amp; photo order are strictly preserved.</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">
              Cancel (No Changes)
            </button>
            <button
              onClick={applySelected}
              disabled={selectedFixes.size === 0}
              className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
            >
              Apply {selectedFixes.size} Approved Repair{selectedFixes.size === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
