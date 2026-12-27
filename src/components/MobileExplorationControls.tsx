import { useRef, useState } from 'react';
import { Footprints, ArrowUp, ZoomIn, ZoomOut } from 'lucide-react';

interface MobileExplorationControlsProps {
  onMove: (x: number, y: number) => void;
  onRunChange: (running: boolean) => void;
  onJump: () => void;
  onLook: (dx: number, dy: number) => void;
  onZoom: (delta: number) => void;
}

/**
 * Ergonomic responsive touch controls for Third-Person Exploration mode:
 * - Bottom-left virtual joystick (simultaneous multi-touch safe)
 * - Full right-half touch-drag look pad
 * - Bottom-right Run toggle, Jump, and Camera Distance buttons
 * Zero backdrop-blur over WebGL for smooth mobile & integrated GPU rendering.
 */
export function MobileExplorationControls({
  onMove,
  onRunChange,
  onJump,
  onLook,
  onZoom,
}: MobileExplorationControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [running, setRunning] = useState(false);

  const MAX_RADIUS = 38;

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / MAX_RADIUS, dy / MAX_RADIUS);
  };

  const handleJoyDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent) => {
    if (joyPointerId.current !== e.pointerId) return;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleLookDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    lookPointerId.current = e.pointerId;
    lastLook.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastLook.current.x;
    const dy = e.clientY - lastLook.current.y;
    lastLook.current = { x: e.clientX, y: e.clientY };
    onLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const toggleRun = () => {
    setRunning((prev) => {
      const next = !prev;
      onRunChange(next);
      return next;
    });
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Right-half touch camera rotation pad (landscape & portrait comfortable) */}
      <div
        className="pointer-events-auto absolute top-0 right-0 bottom-24 w-[52%] touch-none"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        aria-label="Touch camera look area"
      />

      {/* Bottom-left virtual joystick */}
      <div
        ref={baseRef}
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        className="pointer-events-auto absolute bottom-24 left-5 sm:left-7 w-24 h-24 rounded-full border border-[#e7d8bc]/35 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
        style={{ backgroundColor: 'rgba(22, 18, 13, 0.62)' }}
        aria-label="Virtual movement joystick"
      >
        <div
          className="w-11 h-11 rounded-full border border-[#e7d8bc]/60 shadow-lg"
          style={{
            backgroundColor: 'rgba(196, 155, 79, 0.85)',
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Bottom-right action buttons: Run toggle, Jump, Zoom In/Out */}
      <div className="pointer-events-auto absolute bottom-24 right-5 sm:right-7 flex items-end gap-2.5 touch-none">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onZoom(-1.4)}
            className="w-11 h-11 rounded-full border border-[#e7d8bc]/30 flex items-center justify-center text-[#efe3cc] active:scale-95 transition-transform cursor-pointer"
            style={{ backgroundColor: 'rgba(22, 18, 13, 0.72)' }}
            aria-label="Zoom camera closer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onZoom(1.4)}
            className="w-11 h-11 rounded-full border border-[#e7d8bc]/30 flex items-center justify-center text-[#efe3cc] active:scale-95 transition-transform cursor-pointer"
            style={{ backgroundColor: 'rgba(22, 18, 13, 0.72)' }}
            aria-label="Zoom camera farther"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={toggleRun}
          className={`w-14 h-14 rounded-full border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium active:scale-95 transition-transform cursor-pointer ${
            running
              ? 'border-[#f4cf7a] text-[#1a1510]'
              : 'border-[#e7d8bc]/30 text-[#efe3cc]'
          }`}
          style={{ backgroundColor: running ? 'rgba(196, 155, 79, 0.92)' : 'rgba(22, 18, 13, 0.72)' }}
          aria-label="Toggle run"
        >
          <Footprints className="w-4 h-4" />
          <span>{running ? 'Run' : 'Walk'}</span>
        </button>
        <button
          type="button"
          onClick={onJump}
          className="w-14 h-14 rounded-full border border-[#e7d8bc]/30 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#efe3cc] active:scale-95 transition-transform cursor-pointer"
          style={{ backgroundColor: 'rgba(22, 18, 13, 0.72)' }}
          aria-label="Jump"
        >
          <ArrowUp className="w-4 h-4" />
          <span>Jump</span>
        </button>
      </div>
    </div>
  );
}
