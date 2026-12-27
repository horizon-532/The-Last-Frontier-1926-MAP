import { useCallback, useRef, useState } from 'react';
import {
  FrontierViewport,
  type ExplorationMode,
  type FrontierViewportHandle,
  type GraphicsQuality,
} from './components/FrontierViewport';
import { InspectionOverlay } from './components/InspectionOverlay';
import { MobileExplorationControls } from './components/MobileExplorationControls';
import { INSPECTION_VIEWPOINTS, type ViewpointPreset } from './world/worldConfig';

const QUALITY_STORAGE_KEY = 'blackwater_graphics_quality';

function readInitialQuality(): GraphicsQuality {
  try {
    const saved = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved === 'low' || saved === 'medium' || saved === 'high' || saved === 'ultra') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted iframes.
  }
  return 'high';
}

function detectTouchDevice(): boolean {
  try {
    return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  } catch {
    return false;
  }
}

export default function App() {
  const viewportRef = useRef<FrontierViewportHandle | null>(null);
  const [mode, setMode] = useState<ExplorationMode>('explore');
  const [speed, setSpeed] = useState(28);
  const [cameraDistance, setCameraDistance] = useState(5.6);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [touchControlsVisible, setTouchControlsVisible] = useState(detectTouchDevice);
  const [exporting, setExporting] = useState(false);
  const [activeViewpointId, setActiveViewpointId] = useState(INSPECTION_VIEWPOINTS[0].id);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(readInitialQuality);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleChangeQuality = useCallback((quality: GraphicsQuality) => {
    setGraphicsQuality(quality);
    try {
      window.localStorage.setItem(QUALITY_STORAGE_KEY, quality);
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const handleChangeMode = useCallback((nextMode: ExplorationMode) => {
    setMode(nextMode);
    setPointerLocked(false);
  }, []);

  const handleToggleTouchControls = useCallback(() => {
    setTouchControlsVisible((prev) => !prev);
  }, []);

  const handleSelectViewpoint = useCallback((preset: ViewpointPreset) => {
    setActiveViewpointId(preset.id);
    viewportRef.current?.flyToViewpoint(preset);
  }, []);

  const handleExportGlb = useCallback(async () => {
    if (!viewportRef.current || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await viewportRef.current.exportGlb();
    } catch {
      setExportError('GLB export failed. Try downloading the JSON backup instead.');
    } finally {
      setExporting(false);
    }
  }, [exporting]);

  const handleExportJson = useCallback(() => {
    setExportError(null);
    viewportRef.current?.exportManifest();
  }, []);

  const handleLockMouse = useCallback(() => {
    viewportRef.current?.requestPointerLock();
  }, []);

  const handleTouchMove = useCallback((x: number, y: number) => {
    viewportRef.current?.setTouchMove(x, y);
  }, []);

  const handleTouchRunChange = useCallback((running: boolean) => {
    viewportRef.current?.setTouchRun(running);
  }, []);

  const handleTouchJump = useCallback(() => {
    viewportRef.current?.triggerJump();
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    viewportRef.current?.applyTouchLook(dx, dy);
  }, []);

  const handleTouchZoom = useCallback((delta: number) => {
    viewportRef.current?.adjustCameraDistance(delta);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#1b1713]">
      <FrontierViewport
        ref={viewportRef}
        mode={mode}
        graphicsQuality={graphicsQuality}
        onSpeedChange={setSpeed}
        onPointerLockChange={setPointerLocked}
        onCameraDistanceChange={setCameraDistance}
      />
      {mode === 'explore' && touchControlsVisible && (
        <MobileExplorationControls
          onMove={handleTouchMove}
          onRunChange={handleTouchRunChange}
          onJump={handleTouchJump}
          onLook={handleTouchLook}
          onZoom={handleTouchZoom}
        />
      )}
      <InspectionOverlay
        mode={mode}
        onChangeMode={handleChangeMode}
        speed={speed}
        cameraDistance={cameraDistance}
        pointerLocked={pointerLocked}
        touchControlsVisible={touchControlsVisible}
        onToggleTouchControls={handleToggleTouchControls}
        exporting={exporting}
        activeViewpointId={activeViewpointId}
        graphicsQuality={graphicsQuality}
        onChangeGraphicsQuality={handleChangeQuality}
        onSelectViewpoint={handleSelectViewpoint}
        onExportGlb={handleExportGlb}
        onExportJson={handleExportJson}
        onLockMouse={handleLockMouse}
      />
      {exportError && (
        <div
          className="fixed top-5 right-5 z-30 px-3.5 py-2 rounded-md border border-[#c96a4b]/50 text-xs text-[#f6dfd5]"
          style={{ backgroundColor: 'rgba(38, 22, 16, 0.9)' }}
        >
          {exportError}
        </div>
      )}
    </main>
  );
}
