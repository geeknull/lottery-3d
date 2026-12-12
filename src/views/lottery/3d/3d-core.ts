import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import type { Object3D } from 'three';

// 3D 三大组件：init 系列函数会在使用前完成赋值
export let camera!: PerspectiveCamera;
export let scene!: Scene;
export let renderer!: CSS3DRenderer;
export let controls!: TrackballControls;

// 3d需要的数据
export const objects: CSS3DObject[] = []; // 3d卡片的对象
export const targets: Record<'table' | 'sphere' | 'helix' | 'grid', Object3D[]> = {
  table: [], sphere: [], helix: [], grid: []
}; // 四个不同状态的位置数据
export const sphereRadius = 800;
// 卡片尺寸
export const cardSize = {
  width: 140,
  height: 180,
  padding: 20,
}

// 相机
const initCamera = function() {
  camera = new PerspectiveCamera( 40, getContainerWidth() / getContainerHeight(), 1, 10000 ); // 透视相机
  camera.position.z = 3000; // Z轴
}

// 场景
const initScene = function() {
  scene = new Scene();
}

// 渲染器
const initRenderer = function() {
  renderStats = { requests: 0, renders: 0, frames: 0 };
  renderer = new CSS3DRenderer();
  renderer.setSize( getContainerWidth(), getContainerHeight() );
  document.getElementById( 'container' )!.appendChild( renderer.domElement );
}

// 控制器
const initControls = function(target = new Vector3(), distance = 3000) {
  // reset() 不会清除 TrackballControls 的旋转/平移/缩放惯性。
  // 通过公开的生命周期 API 重建，避免复位后被上一轮手势再次带偏。
  controls?.removeEventListener('change', render);
  controls?.dispose();
  controls = new TrackballControls( camera, renderer.domElement );
  controls.target.copy(target);
  controls.minDistance = Math.min(500, distance / 2);
  controls.maxDistance = Math.max(6000, distance * 3);
  controls.keys = ['', '', ''];
  controls.update();
  controls.addEventListener( 'change', render );
}

// All animation and control callbacks only invalidate. The frame loop draws once
// after every update has settled, so N concurrent tweens never produce N draws.
let dirty = false;
let renderStats = { requests: 0, renders: 0, frames: 0 };
function render() {
  dirty = true;
  renderStats.requests++;
}

export function flushRender() {
  renderStats.frames++;
  if (!dirty || !renderer) return;
  dirty = false;
  renderer.render(scene, camera);
  renderStats.renders++;
}

export function getRenderStats() { return { ...renderStats }; }

export function disposeCore() {
  controls?.removeEventListener('change', render);
  controls?.dispose();
  scene?.clear();
  renderer?.domElement.remove();
  objects.length = 0;
  Object.values(targets).forEach(list => { list.length = 0; });
  dirty = false;
}

function getContainerWidth() {
  return document.getElementById( 'container' )!.getBoundingClientRect().width;
}

function getContainerHeight() {
  return document.getElementById( 'container' )!.getBoundingClientRect().height;
}

export {
  initCamera, initRenderer, initScene, initControls,
  render,
  getContainerWidth, getContainerHeight
}
