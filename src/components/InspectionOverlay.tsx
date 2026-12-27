import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Download, FileJson, Crosshair, Smartphone, Compass, User } from 'lucide-react';
import { INSPECTION_VIEWPOINTS, type ViewpointPreset } from '../world/worldConfig';

import type { ExplorationMode, GraphicsQuality } from './FrontierViewport';

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

interface InspectionOverlayProps {
  mode: ExplorationMode;
  onChangeMode: (mode: ExplorationMode) => void;
  speed: number;
  cameraDistance: number;
  pointerLocked: boolean;
  touchControlsVisible: boolean;
  onToggleTouchControls: () => void;
  exporting: boolean;
  activeViewpointId: string;
  graphicsQuality: GraphicsQuality;
  onChangeGraphicsQuality: (quality: GraphicsQuality) => void;
  onSelectViewpoint: (preset: ViewpointPreset) => void;
  onExportGlb: () => void;
  onExportJson: () => void;
  onLockMouse: () => void;
}

/**
 * Minimal, collapsible inspection chrome strictly scoped to navigating the map
 * and exporting the standalone Blackwater County world module. No gameplay UI.
 */
export function InspectionOverlay({
  mode,
  onChangeMode,
  speed,
  cameraDistance,
  pointerLocked,
  touchControlsVisible,
  onToggleTouchControls,
  exporting,
  activeViewpointId,
  graphicsQuality,
  onChangeGraphicsQuality,
  onSelectViewpoint,
  onExportGlb,
  onExportJson,
  onLockMouse,
}: InspectionOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Subtle top-left editorial title stamp — no pills, no dots */}
      <div className="flex items-start justify-between">
        <div
          className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-md border border-[#e7d8bc]/18"
          style={{ backgroundColor: 'rgba(22, 18, 13, 0.72)' }}
        >
          <h1 className="font-display-western text-sm md:text-base font-semibold tracking-[0.12em] text-[#f4ead6] leading-tight whitespace-nowrap">
            Blackwater County
          </h1>
          <p className="text-[11px] text-[#cbb99a] tracking-wide whitespace-nowrap">
            The Last Frontier · 1926 · 72 km² County
          </p>
        </div>
      </div>

      {/* Collapsible unified bottom dock (zero viewport occlusion) */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-md border border-b-0 border-[#e7d8bc]/20 text-[11px] font-medium text-[#e6d7bd] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ backgroundColor: 'rgba(22, 18, 13, 0.84)' }}
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls (H)
            </>
          )}
        </button>

        {!collapsed && (
          <div
            className="pointer-events-auto flex flex-col gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg border border-[#e7d8bc]/22 max-w-[min(1080px,96vw)] shadow-2xl"
            style={{ backgroundColor: 'rgba(22, 18, 13, 0.86)' }}
          >
            {/* Row 1: Explore/Drone switcher + Viewpoint jump buttons + export actions */}
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
              <div
                className="flex items-center gap-0.5 rounded-md border border-[#e7d8bc]/20 p-0.5"
                role="group"
                aria-label="Camera mode"
              >
                <button
                  type="button"
                  onClick={() => onChangeMode('explore')}
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'explore'
                      ? 'bg-[#c49b4f] text-[#1a1510]'
                      : 'text-[#e3d4b8] hover:bg-[#ffffff]/10'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  Explore
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('drone')}
                  className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'drone'
                      ? 'bg-[#c49b4f] text-[#1a1510]'
                      : 'text-[#e3d4b8] hover:bg-[#ffffff]/10'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  Drone
                </button>
              </div>

              <span className="hidden sm:inline-block h-4 w-px bg-[#e7d8bc]/20" aria-hidden="true" />

              <div className="flex flex-wrap items-center justify-center gap-1">
                {INSPECTION_VIEWPOINTS.map((vp) => {
                  const active = activeViewpointId === vp.id;
                  return (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => onSelectViewpoint(vp)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#c49b4f] text-[#1a1510]'
                          : 'text-[#e3d4b8] hover:bg-[#ffffff]/10'
                      }`}
                    >
                      {vp.label}
                    </button>
                  );
                })}
              </div>

              <span className="hidden sm:inline-block h-4 w-px bg-[#e7d8bc]/20" aria-hidden="true" />

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onLockMouse}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#e3d4b8] border border-[#e7d8bc]/20 hover:bg-[#ffffff]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Lock mouse pointer for free-look (Esc to release)"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {pointerLocked ? 'Esc to Unlock' : 'Free Look'}
                </button>
                <button
                  type="button"
                  onClick={onExportGlb}
                  disabled={exporting}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#1a1510] bg-[#dfd0b4] hover:bg-[#f0e3ca] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Export standalone Blackwater County world as PlayCanvas-compatible GLB"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exporting ? 'Exporting…' : 'Export GLB'}
                </button>
                <button
                  type="button"
                  onClick={onExportJson}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#e3d4b8] border border-[#e7d8bc]/20 hover:bg-[#ffffff]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Download JSON world manifest backup"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  Backup JSON
                </button>
              </div>
            </div>

            {/* Row 2: Context controls legend, touch toggle, readout, and graphics quality preset */}
            <div className="flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3 gap-y-1.5 text-[11px] text-[#c2b194] border-t border-[#e7d8bc]/12 pt-1.5">
              {mode === 'explore' ? (
                <>
                  <span>WASD move</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift run</span>
                  <span aria-hidden="true">·</span>
                  <span>Space jump</span>
                  <span aria-hidden="true">·</span>
                  <span>Drag/Free Look orbit</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-[#eadcc2]">
                    {cameraDistance.toFixed(1)}m
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d8c8aa]">Horse: companion only</span>
                  <span className="hidden sm:inline-block h-3.5 w-px bg-[#e7d8bc]/18" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={onToggleTouchControls}
                    className={`flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded-sm border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      touchControlsVisible
                        ? 'border-[#c49b4f] bg-[#c49b4f]/20 text-[#f3dca8]'
                        : 'border-[#e7d8bc]/20 text-[#d5c5a8] hover:bg-[#ffffff]/10'
                    }`}
                    title="Show or hide mobile joystick and touch camera controls"
                  >
                    <Smartphone className="w-3 h-3" />
                    Touch
                  </button>
                </>
              ) : (
                <>
                  <span>WASD move</span>
                  <span aria-hidden="true">·</span>
                  <span>Drag or Free Look to rotate</span>
                  <span aria-hidden="true">·</span>
                  <span>Space up / Shift down</span>
                  <span aria-hidden="true">·</span>
                  <span>Scroll speed</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-[#eadcc2]">
                    {speed >= 1000 ? `${(speed / 1000).toFixed(speed % 1000 === 0 ? 0 : 1)} km/s` : `${speed} m/s`}
                  </span>
                </>
              )}
              <span className="hidden sm:inline-block h-3.5 w-px bg-[#e7d8bc]/18" aria-hidden="true" />
              <div
                className="flex items-center gap-0.5 rounded border border-[#e7d8bc]/16 p-0.5"
                role="group"
                aria-label="Graphics quality"
              >
                {QUALITY_OPTIONS.map((opt) => {
                  const active = graphicsQuality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeGraphicsQuality(opt.id)}
                      className={`px-2 py-0.5 text-[10px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#c49b4f] text-[#1a1510]'
                          : 'text-[#d5c5a8] hover:bg-[#ffffff]/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
