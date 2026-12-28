import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAlbumStore } from '../store/useAlbumStore';
import { SPREAD_PRESETS, mmToPx, unitToMm } from '../../shared/units';
import { BUILTIN_THEMES } from '../../shared/themes';
import type { LayoutDensity, LayoutStylePreference } from '../../shared/smartLayoutEngine';
import { PixThariLogo } from './PixThariLogo';
import type { ColorProfile, ExportFormat, ExportProgressEvent, ExportValidationResult } from '../../shared/types';

export function Modals() {
  const { modal, setModal, project, createProject, deleteProject, renameProject, deleteSpread, mutate, autoGenerate, toast } = useAlbumStore();
  const [textInput, setTextInput] = useState('');

  // New Project state
  const [npName, setNpName] = useState('My Wedding Album');
  const [npPreset, setNpPreset] = useState(SPREAD_PRESETS[0].id);
  const [npSpreads, setNpSpreads] = useState(20);
  const [npDpi, setNpDpi] = useState(300);
  const [cUnit, setCUnit] = useState<'in' | 'cm' | 'mm'>('in');
  const [cWidth, setCWidth] = useState(24);
  const [cHeight, setCHeight] = useState(12);
  const [cBleed, setCBleed] = useState(0.125);
  const [cGutter, setCGutter] = useState(0.5);
  const [cSafe, setCSafe] = useState(0.5);

  // Auto-Gen state
  const [agSpreads, setAgSpreads] = useState(10);
  const [agMax, setAgMax] = useState(5);
  const [agOnlyShort, setAgOnlyShort] = useState(true);
  const [agSplitPages, setAgSplitPages] = useState(true);
  const [agStyle, setAgStyle] = useState<LayoutStylePreference>('balanced');
  const [agDensity, setAgDensity] = useState<LayoutDensity>('balanced');
  const [agCropTol, setAgCropTol] = useState(38);
  const [agThemeId, setAgThemeId] = useState<string>('');
  const [agSmartPresets, setAgSmartPresets] = useState(true);

  // Export state
  const [expFormat, setExpFormat] = useState<ExportFormat>('pdf');
  const [expDpi, setExpDpi] = useState(300);
  const [expIcc, setExpIcc] = useState<ColorProfile>('srgb');
  const [expRange, setExpRange] = useState('all');
  const [expPrefix, setExpPrefix] = useState('wedding_album');
  const [expDir, setExpDir] = useState('');
  const [expPageMode, setExpPageMode] = useState<'spreads' | 'pages'>('spreads');
  const [expZip, setExpZip] = useState(false);
  const [expQuality, setExpQuality] = useState(94);
  const [expTemplate, setExpTemplate] = useState('{prefix}_{index}');
  const [proofPw, setProofPw] = useState('');
  const [validation, setValidation] = useState<ExportValidationResult | null>(null);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (modal?.kind === 'autoGen' && project) {
      const nonRej = project.photos.filter((p) => p.status !== 'reject').length;
      setAgSpreads(Math.max(1, Math.min(nonRej, Math.ceil(nonRej / 3))));
      const shortC = project.photos.filter((p) => p.status === 'keep' || p.status === 'favorite').length;
      setAgOnlyShort(shortC > 0);
    }
    if (modal?.kind === 'renameProject') setTextInput(modal.projectName);
    if (modal?.kind === 'addChapter') setTextInput('');
    if (modal?.kind === 'export' && project) {
      setExpDpi(project.config.defaultDpi);
      setExpPrefix(project.config.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase());
      setProgress(null);
    }
  }, [modal, project]);

  useEffect(() => {
    if (modal?.kind !== 'export' || !project) return;
    window.albumApi.validateExport(project.id, expRange, expDpi).then(setValidation);
  }, [modal, project, expRange, expDpi]);

  useEffect(() => {
    return window.albumApi.onExportProgress(setProgress);
  }, []);

  if (!modal) return null;

  const wrap = (title: string, wide: boolean, body: React.ReactNode, foot: React.ReactNode) => (
    <div className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-xs flex items-center justify-center p-5">
      <div className={`bg-panel border border-line-strong rounded-xl shadow-2xl w-full flex flex-col max-h-[90vh] ${wide ? 'max-w-2xl' : 'max-w-lg'}`}>
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
          <h2 className="font-semibold text-sm">{title}</h2>
          <button onClick={() => setModal(null)} className="p-1 rounded hover:bg-hover text-muted cursor-pointer"><X size={15} /></button>
        </div>
        <div className="p-5 overflow-y-auto flex flex-col gap-3">{body}</div>
        <div className="px-5 py-3 border-t border-line flex justify-end gap-2">{foot}</div>
      </div>
    </div>
  );

  if (modal.kind === 'newProject') {
    const isCustom = npPreset === 'custom';
    const wMm = Math.max(50, unitToMm(cWidth || 24, cUnit));
    const hMm = Math.max(50, unitToMm(cHeight || 12, cUnit));
    const bMm = Math.max(0, unitToMm(cBleed || 0, cUnit));
    const pxW = mmToPx(wMm + bMm * 2, npDpi);
    const pxH = mmToPx(hMm + bMm * 2, npDpi);

    const handleCreate = () => {
      if (isCustom) {
        if (wMm < 50 || wMm > 2000 || hMm < 50 || hMm > 2000) {
          toast('Custom spread dimensions must be between 50 mm and 2000 mm', 'err');
          return;
        }
        createProject({
          name: npName.trim() || 'Untitled Album',
          presetId: 'custom',
          targetSpreads: npSpreads,
          dpi: npDpi,
          custom: {
            unit: cUnit,
            trimWidthMm: wMm,
            trimHeightMm: hMm,
            bleedMm: bMm,
            gutterWidthMm: Math.max(0, unitToMm(cGutter || 0, cUnit)),
            safeMarginMm: Math.max(0, unitToMm(cSafe || 0, cUnit)),
          },
        });
      } else {
        createProject({ name: npName.trim() || 'Untitled Album', presetId: npPreset, targetSpreads: npSpreads, dpi: npDpi });
      }
    };

    return wrap(
      'New Local Album Project',
      false,
      <>
        <label className="text-[11px] text-dim uppercase">Project Name
          <input value={npName} onChange={(e) => setNpName(e.target.value)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm outline-none focus:border-accent" />
        </label>
        <label className="text-[11px] text-dim uppercase">Spread Preset
          <select value={npPreset} onChange={(e) => setNpPreset(e.target.value)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm outline-none focus:border-accent">
            {SPREAD_PRESETS.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
            <option value="custom">Custom Size…</option>
          </select>
        </label>

        {isCustom && (
          <div className="bg-elevated border border-line rounded-lg p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-accent font-semibold">Custom Spread Dimensions</span>
              <div className="flex bg-app border border-line rounded p-0.5 text-[10px]">
                {(['in', 'cm', 'mm'] as const).map((u) => (
                  <button
                    key={u}
                    onClick={() => {
                      if (u === cUnit) return;
                      const factor = (v: number) => {
                        const mm = unitToMm(v, cUnit);
                        return Number((u === 'in' ? mm / 25.4 : u === 'cm' ? mm / 10 : mm).toFixed(u === 'mm' ? 1 : 2));
                      };
                      setCWidth(factor(cWidth));
                      setCHeight(factor(cHeight));
                      setCBleed(factor(cBleed));
                      setCGutter(factor(cGutter));
                      setCSafe(factor(cSafe));
                      setCUnit(u);
                    }}
                    className={`px-2 py-0.5 rounded uppercase cursor-pointer ${cUnit === u ? 'bg-elevated text-accent font-semibold' : 'text-muted'}`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-dim uppercase">Spread Width ({cUnit})
                <input type="number" step="0.1" min={1} value={cWidth} onChange={(e) => setCWidth(Number(e.target.value) || 0)} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
              </label>
              <label className="text-[10px] text-dim uppercase">Spread Height ({cUnit})
                <input type="number" step="0.1" min={1} value={cHeight} onChange={(e) => setCHeight(Number(e.target.value) || 0)} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-dim uppercase">Bleed ({cUnit})
                <input type="number" step="0.05" min={0} value={cBleed} onChange={(e) => setCBleed(Math.max(0, Number(e.target.value) || 0))} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
              </label>
              <label className="text-[10px] text-dim uppercase">Gutter ({cUnit})
                <input type="number" step="0.05" min={0} value={cGutter} onChange={(e) => setCGutter(Math.max(0, Number(e.target.value) || 0))} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
              </label>
              <label className="text-[10px] text-dim uppercase">Safe ({cUnit})
                <input type="number" step="0.05" min={0} value={cSafe} onChange={(e) => setCSafe(Math.max(0, Number(e.target.value) || 0))} className="mt-0.5 w-full bg-app border border-line rounded px-2 py-1 text-fg mono text-xs" />
              </label>
            </div>
            <div className="text-[11px] text-muted mono flex items-center justify-between pt-0.5">
              <span>Export size (incl. bleed): <strong className="text-fg">{pxW.toLocaleString()} × {pxH.toLocaleString()} px</strong></span>
              <span className="text-dim">{((pxW * pxH) / 1e6).toFixed(1)} MP</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-dim uppercase">Target Spreads
            <input type="number" min={4} max={120} value={npSpreads} onChange={(e) => setNpSpreads(Number(e.target.value) || 20)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg mono text-sm" />
          </label>
          <label className="text-[11px] text-dim uppercase">Default DPI
            <select value={npDpi} onChange={(e) => setNpDpi(Number(e.target.value))} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm">
              <option value={300}>300 DPI (Print Lab)</option>
              <option value={150}>150 DPI (Proof)</option>
              <option value={600}>600 DPI (Ultra)</option>
            </select>
          </label>
        </div>
        <p className="text-[11px] text-dim">Stored locally as a self-contained <span className="mono text-muted">.albumproj</span> folder using Node 26 <span className="mono text-muted">node:sqlite</span>. Original photos stay untouched on disk.</p>
      </>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button onClick={handleCreate} className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">Create Project</button>
      </>
    );
  }

  if (modal.kind === 'autoGen' && project) {
    const shortC = project.photos.filter((p) => p.status === 'keep' || p.status === 'favorite').length;
    const allC = project.photos.filter((p) => p.status !== 'reject').length;
    return wrap(
      'Automatic Album Generation',
      false,
      <>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-dim uppercase">Target Spreads
            <input type="number" min={1} max={100} value={agSpreads} onChange={(e) => setAgSpreads(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg mono text-sm" />
          </label>
          <label className="text-[11px] text-dim uppercase">Max Photos / Spread
            <input type="number" min={1} max={20} value={agMax} onChange={(e) => setAgMax(Math.max(1, Math.min(20, Number(e.target.value) || 4)))} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg mono text-sm" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-dim uppercase">Layout Style
            <select value={agStyle} onChange={(e) => setAgStyle(e.target.value as LayoutStylePreference)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-xs">
              <option value="balanced">Balanced (Diverse Mix)</option>
              <option value="hero">Hero Prominence</option>
              <option value="editorial">Editorial Magazine</option>
              <option value="minimal">Luxury Minimal</option>
              <option value="mosaic">Mosaic &amp; Collage</option>
              <option value="panoramic">Panoramic Wide</option>
              <option value="full-bleed">Full-Bleed Showcase</option>
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Layout Density
            <select value={agDensity} onChange={(e) => setAgDensity(e.target.value as LayoutDensity)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-xs">
              <option value="spacious">Spacious (Airy Margins)</option>
              <option value="balanced">Balanced</option>
              <option value="dense">Dense (Tight Collage)</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-dim uppercase">Album Theme (Optional)
            <select value={agThemeId} onChange={(e) => setAgThemeId(e.target.value)} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-xs">
              <option value="">Keep current styling</option>
              {BUILTIN_THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Crop Tolerance ({agCropTol}%)
            <input type="range" min={10} max={65} value={agCropTol} onChange={(e) => setAgCropTol(Number(e.target.value))} className="mt-2.5 w-full accent-amber-500" />
          </label>
        </div>
        <label className="text-[11px] text-dim uppercase">Photo Pool
          <select value={agOnlyShort ? 'short' : 'all'} onChange={(e) => setAgOnlyShort(e.target.value === 'short')} className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm">
            <option value="all">All non-rejected photos ({allC})</option>
            <option value="short">Shortlisted &amp; Favorites only ({shortC})</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-fg bg-elevated border border-line rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" checked={agSmartPresets} onChange={(e) => setAgSmartPresets(e.target.checked)} className="accent-amber-500" />
          <span>Use <strong>Smart Full-Spread Layouts</strong> <span className="text-dim">(avoids narrow horizontal rows)</span></span>
        </label>
        <label className="flex items-center gap-2 text-xs text-fg bg-elevated border border-line rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" checked={agSplitPages} onChange={(e) => setAgSplitPages(e.target.checked)} className="accent-amber-500" />
          <span><strong>Strict Page 1 | Page 2:</strong> keep photos off the center crease <span className="text-dim">(overrides Smart Full-Spread on photo bounds)</span></span>
        </label>
        <div className="bg-elevated border border-line rounded-lg p-3 text-xs text-muted">
          <strong className="text-fg">Protection:</strong> Locked spreads ({project.spreads.filter((s) => s.isLocked).length}), locked chapters ({project.chapters.filter((c) => c.isLocked).length}), and blank spacers are never modified. Reversible in a single Undo.
        </div>
      </>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button
          onClick={() =>
            autoGenerate({
              targetSpreads: agSpreads,
              maxPerSpread: agMax,
              onlyShortlisted: agOnlyShort,
              preventCreaseOverlap: agSplitPages,
              style: agStyle,
              density: agDensity,
              cropTolerance: agCropTol / 100,
              themeId: agThemeId || null,
              useSmartPresets: agSmartPresets,
            })
          }
          className="px-4 py-1.5 rounded bg-indigo text-white font-semibold text-xs hover:bg-indigo-500 cursor-pointer"
        >
          Generate Album
        </button>
      </>
    );
  }

  if (modal.kind === 'export' && project) {
    const start = async () => {
      let dir = expDir;
      if (!dir) {
        const picked = await window.albumApi.pickExportFolder();
        if (!picked) return;
        dir = picked;
        setExpDir(picked);
      }
      setExporting(true);
      try {
        const res = await window.albumApi.startExport(project.id, {
          outputDir: dir,
          format: expFormat,
          dpi: expDpi,
          colorIcc: expIcc,
          quality: expQuality / 100,
          rangeStr: expRange,
          prefix: expPrefix.trim() || 'album',
          pageMode: expPageMode,
          zipOutput: expZip,
          filenameTemplate: expTemplate,
        });
        if (res.cancelled) toast('Export cancelled', 'info');
        else {
          toast(`Exported ${res.exportedCount} file(s)!`, 'ok');
          await window.albumApi.openPath(res.outputDir);
        }
      } catch (err) {
        toast(`Export failed: ${String(err)}`, 'err');
      } finally {
        setExporting(false);
      }
    };

    return wrap(
      'Pre-Export Validation & Sharp Production Export',
      true,
      <>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[11px] text-dim uppercase">Format
            <select value={expFormat} onChange={(e) => setExpFormat(e.target.value as ExportFormat)} className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg text-xs">
              <option value="pdf">Print-Ready PDF (pdf-lib, TrimBox + BleedBox)</option>
              <option value="jpeg">JPEG Spreads (4:4:4, 95%)</option>
              <option value="png">PNG Spreads (Lossless)</option>
              <option value="tiff">TIFF Spreads (LZW Lossless)</option>
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Color Profile
            <select value={expIcc} onChange={(e) => setExpIcc(e.target.value as ColorProfile)} className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg text-xs">
              <option value="srgb">sRGB IEC61966-2.1 (Print Lab Default)</option>
              <option value="adobergb">Wide Gamut (Display P3 / AdobeRGB target)</option>
              <option value="prophoto">Wide Gamut (ProPhoto target)</option>
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Resolution
            <select value={expDpi} onChange={(e) => setExpDpi(Number(e.target.value))} className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg text-xs">
              <option value={150}>150 DPI (Proof)</option>
              <option value={300}>300 DPI (Print Standard)</option>
              <option value={600}>600 DPI (Ultra-High Sharp)</option>
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Spread Range
            <input value={expRange} onChange={(e) => setExpRange(e.target.value)} className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg mono text-xs" />
          </label>
          <label className="text-[11px] text-dim uppercase">Output Mode
            <select value={expPageMode} onChange={(e) => setExpPageMode(e.target.value as 'spreads' | 'pages')} className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg text-xs">
              <option value="spreads">Complete Spreads ({validation ? `${validation.pixelWidth}×${validation.pixelHeight}` : 'Full'})</option>
              <option value="pages">Individual Pages (L/R Split)</option>
            </select>
          </label>
          <label className="text-[11px] text-dim uppercase">Filename Template
            <input value={expTemplate} onChange={(e) => setExpTemplate(e.target.value)} placeholder="{prefix}_{index}" className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg mono text-xs" />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 bg-app/50 border border-line rounded-lg px-3 py-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={expZip} onChange={(e) => setExpZip(e.target.checked)} className="accent-amber-500" />
            <span>Package as complete album <strong>.ZIP</strong></span>
          </label>
          {(expFormat === 'jpeg' || expFormat === 'pdf') && (
            <label className="flex items-center gap-2 text-[11px] text-muted">
              <span>JPEG Quality: <strong className="text-fg mono">{expQuality}%</strong></span>
              <input type="range" min={60} max={100} value={expQuality} onChange={(e) => setExpQuality(Number(e.target.value))} className="w-24 accent-amber-500" />
            </label>
          )}
        </div>

        <div className="text-[10px] text-dim bg-app/40 border border-line rounded px-2.5 py-1.5">
          Colour pipeline note: Exports render in <strong>sRGB / Display-P3 RGB</strong> via Sharp/libvips using original source files (never cached thumbnails). CMYK soft-proofing/conversion should be completed at your print lab or ICC RIP profile step.
        </div>

        <div className="bg-elevated border border-line rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px]">
            <div className="font-semibold text-fg">Offline Client Proofing &amp; Backup</div>
            <div className="text-[10px] text-muted">Generate a mobile-friendly HTML proof (no cloud required).</div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="password"
              value={proofPw}
              onChange={(e) => setProofPw(e.target.value)}
              placeholder="Optional password"
              className="w-28 bg-app border border-line rounded px-2 py-1 text-[11px] outline-none focus:border-accent"
            />
            <button
              onClick={() => useAlbumStore.getState().exportProofingBundle(proofPw || undefined)}
              className="px-2.5 py-1 rounded bg-app border border-line hover:border-accent text-[11px] cursor-pointer"
            >
              Export Proof
            </button>
            <button
              onClick={() => useAlbumStore.getState().importProofingComments()}
              className="px-2.5 py-1 rounded bg-app border border-line hover:border-accent text-[11px] cursor-pointer"
            >
              Import Feedback
            </button>
            <button
              onClick={() => useAlbumStore.getState().exportPortableBackup()}
              className="px-2.5 py-1 rounded bg-app border border-line hover:border-accent text-[11px] cursor-pointer"
            >
              Backup ZIP
            </button>
          </div>
        </div>

        <div className="flex gap-2 items-end">
          <label className="flex-1 text-[11px] text-dim uppercase">Output Folder
            <input value={expDir} onChange={(e) => setExpDir(e.target.value)} placeholder="Choose on export…" className="mt-1 w-full bg-app border border-line rounded px-2.5 py-1.5 text-fg text-xs" />
          </label>
          <button onClick={async () => { const p = await window.albumApi.pickExportFolder(); if (p) setExpDir(p); }} className="px-3 py-1.5 rounded bg-elevated border border-line hover:bg-hover text-xs cursor-pointer">Browse…</button>
        </div>

        {validation && (
          <>
            <div className="bg-elevated border border-line rounded-lg p-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase text-dim font-semibold">Output Spread Resolution (incl. bleed)</div>
                <div className="text-base font-bold mono">{validation.pixelWidth.toLocaleString()} × {validation.pixelHeight.toLocaleString()} px</div>
              </div>
              <div className="text-right text-xs mono text-muted">
                <div>{validation.megapixels} MP / spread</div>
                <div>{validation.indices.length} spread(s)</div>
              </div>
            </div>
            <div className="bg-elevated border border-line rounded-lg p-3 flex flex-col gap-1 text-xs max-h-36 overflow-y-auto">
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[10px] uppercase text-dim font-semibold">Pre-Export Checks (Canonical Validator)</span>
                {typeof validation.criticalCount === 'number' && validation.criticalCount > 0 && (
                  <span className="text-[10px] font-semibold text-red-400 mono">{validation.criticalCount} critical issue(s)</span>
                )}
              </div>
              {validation.blockers.map((b, i) => <div key={i} className="text-red-400">⛔ {b}</div>)}
              {validation.warnings.map((w, i) => <div key={i} className="text-amber-400">⚠ {w}</div>)}
              {!validation.blockers.length && !validation.warnings.length && <div className="text-emerald-400">✓ All spreads passed missing-file, DPI, safe-zone &amp; gutter checks.</div>}
            </div>
          </>
        )}

        <div>
          <div className="text-[11px] text-dim mb-1">{progress ? progress.message : 'Ready to render.'}</div>
          <div className="h-2 rounded-full bg-app border border-line overflow-hidden">
            <div className="h-full bg-accent transition-all" style={{ width: progress ? `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%` : '0%' }} />
          </div>
        </div>
      </>,
      <>
        {exporting ? (
          <button onClick={() => window.albumApi.cancelExport()} className="px-3 py-1.5 rounded bg-red-600 text-white text-xs cursor-pointer">Cancel Export</button>
        ) : (
          <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Close</button>
        )}
        <button onClick={start} disabled={exporting || Boolean(validation?.blockers.length)} className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 disabled:opacity-40 cursor-pointer">
          {exporting ? 'Exporting…' : `Export ${expFormat.toUpperCase()}`}
        </button>
      </>
    );
  }

  if (modal.kind === 'confirmDeleteProject') {
    return wrap(
      'Delete Project',
      false,
      <p className="text-sm text-muted">
        Permanently delete <strong className="text-fg">{modal.projectName}</strong> and its cached thumbnails/database?
        <br />
        <span className="text-xs text-dim">Your original photographs on disk will not be touched.</span>
      </p>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button onClick={() => deleteProject(modal.projectId)} className="px-4 py-1.5 rounded bg-red-600 text-white font-semibold text-xs hover:bg-red-500 cursor-pointer">Delete Project</button>
      </>
    );
  }

  if (modal.kind === 'renameProject') {
    return wrap(
      'Rename Project',
      false,
      <label className="text-[11px] text-dim uppercase">New Name
        <input
          autoFocus
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && textInput.trim()) {
              renameProject(modal.projectId, textInput.trim());
              setModal(null);
            }
          }}
          className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm outline-none focus:border-accent"
        />
      </label>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button onClick={() => { if (textInput.trim()) { renameProject(modal.projectId, textInput.trim()); setModal(null); } }} className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">Save</button>
      </>
    );
  }

  if (modal.kind === 'confirmDeleteSpread') {
    return wrap(
      `Delete ${modal.spreadLabel}`,
      false,
      <p className="text-sm text-muted">
        Remove <strong className="text-fg">{modal.spreadLabel}</strong>? Its photos will return to the Unused pool. You can undo this with Ctrl+Z.
      </p>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button onClick={() => { deleteSpread(modal.spreadId); setModal(null); }} className="px-4 py-1.5 rounded bg-red-600 text-white font-semibold text-xs hover:bg-red-500 cursor-pointer">Delete Spread</button>
      </>
    );
  }

  if (modal.kind === 'addChapter') {
    const save = () => {
      if (!textInput.trim()) return;
      mutate('Add Chapter', (d) => {
        d.chapters.push({ id: `ch_${Date.now()}`, name: textInput.trim(), colorHex: '#f59e0b', sortOrder: d.chapters.length, targetSpreads: null, isLocked: false });
      });
      setModal(null);
    };
    return wrap(
      'New Chapter',
      false,
      <label className="text-[11px] text-dim uppercase">Chapter Name
        <input
          autoFocus
          value={textInput}
          placeholder="e.g. Cocktail Hour"
          onChange={(e) => setTextInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
          className="mt-1 w-full bg-app border border-line rounded px-3 py-1.5 text-fg text-sm outline-none focus:border-accent"
        />
      </label>,
      <>
        <button onClick={() => setModal(null)} className="px-3 py-1.5 rounded bg-elevated border border-line text-xs cursor-pointer">Cancel</button>
        <button onClick={save} className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">Add Chapter</button>
      </>
    );
  }

  if (modal.kind === 'about') {
    return wrap(
      'About PixThari',
      false,
      <div className="flex flex-col items-center text-center gap-3 py-2">
        <PixThariLogo size={76} />
        <div>
          <h3 className="text-xl font-bold tracking-tight">PixThari <span className="text-xs mono text-dim font-normal">v1.0.0</span></h3>
          <p className="text-sm text-accent font-medium mt-0.5">Weave your memories.</p>
          <p className="text-xs text-amber-300/80 mt-0.5">நினைவுகளை அழகாய் நெய்வோம்.</p>
        </div>
        <p className="text-xs text-muted max-w-sm leading-relaxed">
          A free, open-source professional photo album designer built for photographers and creators.
          100% offline, local-first, privacy-respecting.
        </p>
        <div className="w-full bg-elevated border border-line rounded-lg p-3 text-[11px] text-muted mono flex flex-col gap-1 text-left">
          <div className="flex justify-between"><span>License</span><span className="text-fg">MIT</span></div>
          <div className="flex justify-between"><span>Repository</span><span className="text-accent">github.com/aravindarts/PixThari</span></div>
          <div className="flex justify-between"><span>Engine</span><span className="text-fg">Electron · React 19 · node:sqlite · Sharp</span></div>
        </div>
      </div>,
      <button onClick={() => setModal(null)} className="px-4 py-1.5 rounded bg-accent text-neutral-950 font-semibold text-xs hover:bg-amber-400 cursor-pointer">Close</button>
    );
  }

  return null;
}
