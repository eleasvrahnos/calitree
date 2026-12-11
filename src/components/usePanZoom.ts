import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const MAX_ZOOM = 2;
/** Zooming out stops here, or wherever the whole canvas fits if that's further out. */
const MIN_ZOOM = 0.5;
/** Where the zoom buttons stop. */
const LEVELS = [0.25, 1 / 3, 0.5, 2 / 3, 0.8, 1, 1.25, 1.5, 2];
/** How far a press can move and still count as a tap, in px. */
const SLOP_MOUSE = 4;
const SLOP_TOUCH = 8;
/** How long a flick keeps gliding, in ms (the time constant of its slowdown). */
const GLIDE = 325;

interface Size {
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

/** Safari's pinch events (trackpad and touch). */
type GestureEvent = Event & { scale: number; clientX: number; clientY: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Drag to pan and pinch (or Ctrl + scroll) to zoom a canvas inside a scroll area. The canvas (`canvasRef`) is sized
 * `size` × zoom by the caller and its content scaled by zoom; plain scrolling stays native.
 */
export function usePanZoom(
  scrollRef: RefObject<HTMLElement | null>,
  canvasRef: RefObject<HTMLElement | null>,
  size: Size | null,
  initialZoom: number,
) {
  const [wanted, setWanted] = useState(() => (Number.isFinite(initialZoom) && initialZoom > 0 ? initialZoom : 1));
  const [view, setView] = useState<Size | null>(null);

  const fit = size && view && size.w > 0 && size.h > 0 && view.w > 0 && view.h > 0 ? Math.min(view.w / size.w, view.h / size.h) : Infinity;
  const min = clamp(fit, 0.01, MIN_ZOOM);
  const zoom = clamp(wanted, min, MAX_ZOOM);

  const live = useRef({ zoom, min, frame: 0, target: 0 });
  useLayoutEffect(() => {
    live.current.zoom = zoom;
    live.current.min = min;
  });

  // The room for the canvas, without scroll bars, so showing them doesn't change how far out you can zoom.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const s = getComputedStyle(el);
      const w = el.offsetWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
      const h = el.offsetHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) - parseFloat(s.borderTopWidth) - parseFloat(s.borderBottomWidth);
      setView((v) => (v && v.w === w && v.h === h ? v : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el, { box: 'border-box' });
    return () => ro.disconnect();
  }, [scrollRef]);

  /** Stops a glide or zoom animation. Returns whether one was running. */
  const stop = useCallback(() => {
    const running = live.current.frame !== 0;
    cancelAnimationFrame(live.current.frame);
    live.current.frame = 0;
    live.current.target = 0;
    return running;
  }, []);

  /** The canvas point, in unzoomed px, under a screen point. */
  const pointAt = useCallback(
    (cx: number, cy: number): Point | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      return { x: (cx - r.left) / live.current.zoom, y: (cy - r.top) / live.current.zoom };
    },
    [canvasRef],
  );

  /** Zooms to `z` and scrolls so canvas point `at` lands on screen point (cx, cy), as far as the edges allow. */
  const place = useCallback(
    (z: number, at: Point, cx: number, cy: number) => {
      const el = scrollRef.current;
      const canvas = canvasRef.current;
      if (!el || !canvas) return;
      // Render now, so the canvas has its new size before scrolling.
      flushSync(() => setWanted(clamp(z, live.current.min, MAX_ZOOM)));
      const r = canvas.getBoundingClientRect();
      el.scrollLeft += r.left + at.x * live.current.zoom - cx;
      el.scrollTop += r.top + at.y * live.current.zoom - cy;
    },
    [scrollRef, canvasRef],
  );

  const zoomAt = useCallback(
    (z: number, cx: number, cy: number) => {
      const at = pointAt(cx, cy);
      if (at) place(z, at, cx, cy);
    },
    [pointAt, place],
  );

  const center = useCallback((): Point => {
    const r = scrollRef.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 };
  }, [scrollRef]);

  /** Zooms around the middle of the view, eased unless you prefer less motion. */
  const zoomTo = useCallback(
    (target: number) => {
      stop();
      const c = center();
      const at = pointAt(c.x, c.y);
      const from = live.current.zoom;
      const to = clamp(target, live.current.min, MAX_ZOOM);
      if (!at || to === from) return;
      if (reducedMotion()) return place(to, at, c.x, c.y);
      const start = performance.now();
      live.current.target = to;
      const frame = (t: number) => {
        const k = Math.min(1, (t - start) / 200);
        place(from * (to / from) ** (1 - (1 - k) ** 3), at, c.x, c.y);
        live.current.frame = k < 1 ? requestAnimationFrame(frame) : 0;
        if (k >= 1) live.current.target = 0;
      };
      live.current.frame = requestAnimationFrame(frame);
    },
    [stop, center, pointAt, place],
  );

  /** One button step in or out, counted from where a running zoom is heading so quick presses add up. */
  const zoomStep = useCallback(
    (dir: 1 | -1) => {
      const from = live.current.target || live.current.zoom;
      const next = dir > 0 ? (LEVELS.find((l) => l > from * 1.001) ?? MAX_ZOOM) : (LEVELS.findLast((l) => l < from / 1.001) ?? 0);
      zoomTo(next);
    },
    [zoomTo],
  );

  /** Zooms at once around the middle of the view. */
  const jump = useCallback(
    (to: (current: number) => number) => {
      stop();
      const c = center();
      zoomAt(to(live.current.zoom), c.x, c.y);
    },
    [stop, center, zoomAt],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const pointers = new Map<number, Point>();
    let pan: { id: number; start: Point; left: number; top: number; slop: number; active: boolean } | null = null;
    let pinch: { dist: number; zoom: number; at: Point } | null = null;
    let samples: { t: number; x: number; y: number }[] = [];
    // Whether this press dragged, pinched or stopped a glide, so it isn't also a tap.
    let moved = false;
    let quietUntil = 0;
    let gestureZoom = 0;

    const pair = () => {
      const [a, b] = pointers.values();
      return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    };

    const startPan = (id: number, p: Point, slop: number) => {
      pan = { id, start: { ...p }, left: el.scrollLeft, top: el.scrollTop, slop, active: false };
      samples = [];
    };

    const startPinch = () => {
      const { mid, dist } = pair();
      const at = pointAt(mid.x, mid.y);
      pinch = at && dist > 0 ? { dist, zoom: live.current.zoom, at } : null;
      pan = null;
    };

    /** Keeps the canvas moving after a flick, slowing down smoothly. `vx`/`vy` are in px per ms. */
    const glide = (vx: number, vy: number) => {
      let x = el.scrollLeft;
      let y = el.scrollTop;
      let last = performance.now();
      const frame = (t: number) => {
        const dt = Math.max(0, t - last);
        last = t;
        const decay = Math.exp(-dt / GLIDE);
        const maxX = el.scrollWidth - el.clientWidth;
        const maxY = el.scrollHeight - el.clientHeight;
        x = clamp(x - vx * GLIDE * (1 - decay), 0, maxX);
        y = clamp(y - vy * GLIDE * (1 - decay), 0, maxY);
        vx = x === 0 || x === maxX ? 0 : vx * decay;
        vy = y === 0 || y === maxY ? 0 : vy * decay;
        el.scrollLeft = x;
        el.scrollTop = y;
        live.current.frame = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(frame) : 0;
      };
      live.current.frame = requestAnimationFrame(frame);
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // Leave the scroll bars to the browser.
      if (e.target === el && (e.offsetX >= el.clientWidth || e.offsetY >= el.clientHeight)) return;
      if (pointers.size === 0) {
        moved = stop();
        quietUntil = 0;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) startPan(e.pointerId, { x: e.clientX, y: e.clientY }, e.pointerType === 'mouse' ? SLOP_MOUSE : SLOP_TOUCH);
      else if (pointers.size === 2) {
        moved = true;
        startPinch();
      }
    };

    const onMove = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      // Released outside the window.
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return onUp(e);
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch) {
        const { mid, dist } = pair();
        place(pinch.zoom * (dist / pinch.dist), pinch.at, mid.x, mid.y);
        return;
      }
      if (!pan || pan.id !== e.pointerId) return;
      const dx = p.x - pan.start.x;
      const dy = p.y - pan.start.y;
      if (!pan.active) {
        if (Math.hypot(dx, dy) < pan.slop) return;
        pan.active = true;
        moved = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* the pointer is already gone */
        }
        el.classList.add('panning');
      }
      el.scrollLeft = pan.left - dx;
      el.scrollTop = pan.top - dy;
      // The event's own time: moves can be handled in batches, a frame after they happened.
      const t = e.timeStamp;
      samples.push({ t, x: p.x, y: p.y });
      while (samples.length > 2 && t - samples[0].t > 100) samples.shift();
    };

    const onUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size >= 2) return startPinch();
      pinch = null;
      if (pointers.size === 1) {
        // Lifting one finger of a pinch carries on as a drag with the other.
        const [[id, p]] = pointers;
        return startPan(id, p, 0);
      }
      el.classList.remove('panning');
      if (moved) quietUntil = performance.now() + 400;
      const ended = pan;
      pan = null;
      if (!ended?.active || e.type !== 'pointerup' || reducedMotion()) return;
      const now = e.timeStamp;
      const first = samples.find((s) => now - s.t < 100);
      const last = samples[samples.length - 1];
      // No glide if you held still before letting go.
      if (!first || !last || first === last || now - last.t > 50) return;
      const dt = last.t - first.t;
      const vx = (last.x - first.x) / dt;
      const vy = (last.y - first.y) / dt;
      if (Math.hypot(vx, vy) > 0.15) glide(vx, vy);
    };

    // A drag that ends on a skill shouldn't open it. Keyboard clicks (detail 0) always go through.
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0 && performance.now() < quietUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    // Trackpad pinches arrive as Ctrl + scroll in Chrome, Edge and Firefox.
    const onWheel = (e: WheelEvent) => {
      stop();
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      // A mouse wheel notch is ~100px: cap each event at ~20% so wheels step while pinches stay smooth.
      zoomAt(live.current.zoom * Math.exp(-clamp(px / 100, -0.2, 0.2)), e.clientX, e.clientY);
    };

    // Safari pinches. On touch screens the pointer handlers zoom instead; this only stops the page zooming.
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureZoom = live.current.zoom;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as GestureEvent;
      if (pointers.size === 0 && gestureZoom) zoomAt(gestureZoom * g.scale, g.clientX, g.clientY);
    };

    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('click', onClick, true);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('gesturechange', onGestureChange);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.classList.remove('panning');
      stop();
    };
  }, [scrollRef, stop, pointAt, place, zoomAt]);

  const fitZoom = Math.min(1, fit);
  return {
    zoom,
    /** The zoom you asked for, before it's limited to what fits this screen and branch. */
    wanted,
    canZoomIn: zoom < MAX_ZOOM,
    canZoomOut: zoom > min,
    /** The zoom that shows the whole canvas, or 100% if it already fits. */
    fitZoom,
    fits: Math.abs(zoom - fitZoom) < 0.001,
    zoomIn: () => zoomStep(1),
    zoomOut: () => zoomStep(-1),
    zoomTo,
    jump,
  };
}
