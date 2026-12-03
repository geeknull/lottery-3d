import { Vector3 } from 'three';
import { camera, controls, render } from './3d-core';
import { prefersReducedMotion } from './stage-motion';

let surface: HTMLElement | null = null;
let motionQuery: MediaQueryList | null = null;
let activeLayout: string | null = null;
let allowed = false;
let interrupted = false;
let tableSwayEnabled = true;
let previousTime: number | null = null;
const offset = new Vector3();
const axis = new Vector3(0, 1, 0);

function isReducedMotion() {
  return motionQuery?.matches ?? prefersReducedMotion();
}

// 平铺待机微晃通过容器上的 data-table-sway 驱动纯 GPU CSS 动画，
// 不修改 camera 坐标也不触发 renderer.render，确保视角复位与大名单性能零回退。
function syncTableSway() {
  if (!surface) return;
  const shouldSway = activeLayout === 'table'
    && allowed
    && !interrupted
    && tableSwayEnabled
    && !isReducedMotion()
    && !surface.classList.contains('is-large-roster');
  if (shouldSway) surface.dataset.tableSway = 'active';
  else delete surface.dataset.tableSway;
}

export function setTableSwayEnabled(value: boolean) {
  tableSwayEnabled = value;
  syncTableSway();
}

export function pauseIdleOrbit() {
  interrupted = true;
  previousTime = null;
  syncTableSway();
}

export function setIdleAllowed(value: boolean) {
  allowed = value;
  previousTime = null;
  syncTableSway();
}

// Only completing a new layout re-arms motion after a manual gesture or
// explicit reset. Returning to idle after reset must leave the camera stable.
export function setIdleLayout(type: string | null) {
  activeLayout = type;
  interrupted = false;
  previousTime = null;
  syncTableSway();
}

export function updateIdleOrbit(time: number) {
  syncTableSway();
  if (activeLayout !== 'sphere' || !allowed || interrupted || !controls.enabled || isReducedMotion()) {
    previousTime = null;
    return;
  }
  if (previousTime !== null) {
    // One turn per three minutes; cap elapsed time after background-tab pauses.
    const elapsed = Math.min(100, Math.max(0, time - previousTime));
    offset.copy(camera.position).sub(controls.target).applyAxisAngle(axis, elapsed / 180000 * Math.PI * 2);
    camera.position.copy(controls.target).add(offset);
    camera.lookAt(controls.target);
    render();
  }
  previousTime = time;
}

export function initIdleOrbit(container: HTMLElement) {
  disposeIdleOrbit();
  surface = container;
  motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  // Capture pauses before TrackballControls handles the same gesture.
  surface.addEventListener('pointerdown', pauseIdleOrbit, true);
  surface.addEventListener('wheel', pauseIdleOrbit, { capture: true, passive: true });
  syncTableSway();
}

export function disposeIdleOrbit() {
  surface?.removeEventListener('pointerdown', pauseIdleOrbit, true);
  surface?.removeEventListener('wheel', pauseIdleOrbit, true);
  if (surface) delete surface.dataset.tableSway;
  surface = null;
  motionQuery = null;
  activeLayout = null;
  allowed = false;
  interrupted = false;
  previousTime = null;
}
