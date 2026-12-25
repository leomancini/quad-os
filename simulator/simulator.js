// Quad OS 3D simulator: the enclosure STLs with the real OS running on the panel.
// The OS is a live iframe placed in 3D with CSS; a see-through patch in the WebGL
// scene lets it show, so the enclosure still hides it from the side and back.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';
import { CSS3DRenderer, CSS3DObject } from './vendor/CSS3DRenderer.js';
import { toCreasedNormals } from './vendor/BufferGeometryUtils.js';

const SCREEN_PX = 720;      // Quad OS is a 720 px square
const SCREEN_MM = 71.92;    // active area of the 4" panel in the CAD model
const SCREEN_Z = 1.285;     // just above the panel glass, below the bezel lip (mm)
const HALF_MM = 51;         // half the enclosure's 102 mm width

const stage = document.getElementById('stage');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 10, 4000);

const css = new CSS3DRenderer();
stage.appendChild(css.domElement);

const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
gl.setClearColor(0x000000, 0);
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(gl.domElement);

// The CAD model has the screen facing +Z: stand it on its edge, screen to the camera.
const device = new THREE.Group();
device.position.y = HALF_MM;
scene.add(device);

const plastic = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.62, metalness: 0 });
const glass = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.25, metalness: 0.1 });
const parts = { shell: plastic, tub: plastic, deck: plastic, cover: plastic, lcd: glass };
const loader = new STLLoader();
// Each part, in hand or given up on: the scene is only shown once all of them are (below).
const models = Object.entries(parts).map(([name, material]) => new Promise((done) => {
  loader.load(`models/${name}.stl`, (geometry) => {
    const mesh = new THREE.Mesh(toCreasedNormals(geometry, Math.PI / 5), material);
    mesh.castShadow = mesh.receiveShadow = true;
    device.add(mesh);
    done();
  }, undefined, done);
}));

// Four M3 x 50 socket-head screws, driven from the back. Their heads sit in the tub's
// counterbores (seat 3.2 mm below the back face at Z = -55.7).
const steel = new THREE.MeshStandardMaterial({ color: 0xd4d6da, roughness: 0.28, metalness: 0.55 });
const socket = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.6, metalness: 0.4 });
const HEAD_R = 2.75, HEAD_H = 3.0, SEAT_Z = -52.5;
for (const [x, y] of [[45.8, 30], [45.8, -30], [-45.8, -30], [-36, 45.8]]) {
  const head = new THREE.Mesh(new THREE.CylinderGeometry(HEAD_R, HEAD_R - 0.25, HEAD_H, 40), steel);
  head.rotation.x = Math.PI / 2;   // cylinder axis onto Z, narrow (chamfered) end outward
  head.position.set(x, y, SEAT_Z - HEAD_H / 2);
  head.castShadow = head.receiveShadow = true;
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.05, 6), socket);
  hex.rotation.x = Math.PI / 2;
  hex.position.set(x, y, SEAT_Z - HEAD_H - 0.02);
  device.add(head, hex);
}

// The live screen.
const frame = document.createElement('iframe');
frame.src = '../';
frame.title = 'Quad OS';
frame.style.width = frame.style.height = SCREEN_PX + 'px';
frame.style.backfaceVisibility = 'hidden';
// The OS is loaded when its page is, with its type in (so nothing is seen changing face), and
// the home screen's tiles have their pictures and their videos' first frames: asked a few
// times a second until two looks running find nothing still on its way.
const os = new Promise((done) => {
  frame.addEventListener('load', async () => {
    try {
      const doc = frame.contentDocument;
      await doc.fonts.ready;
      const settled = () => doc.querySelector('.tile')
        && [...doc.images].every((img) => img.complete)
        && [...doc.querySelectorAll('video')].every((v) => !v.currentSrc || v.readyState >= 2 || v.error);
      for (let calm = 0; calm < 2;) {
        await new Promise((next) => setTimeout(next, 150));
        calm = settled() ? calm + 1 : 0;
      }
    } catch { /* not ours to ask: shown as it is */ }
    done();
  }, { once: true });
});

const screen = new CSS3DObject(frame);
screen.position.z = SCREEN_Z;
screen.scale.setScalar(SCREEN_MM / SCREEN_PX);
device.add(screen);

// Over the screen the pointer is a finger and never anything else: a white circle, fuller
// while it is pressed. The browser will not draw a cursor picture this big near the edge of a
// frame (there it falls back to another, or to none), so the OS's page is told to show no
// cursor at all and the circle is an element of this page (#finger in index.html), put where
// the pointer is: a point on the screen, through the camera, to a point in the window. A real
// finger needs no circle. Everywhere else it is the move cursor: a drag there turns the device.
const finger = document.getElementById('finger');
const spot = new THREE.Vector3();
function fingerAt(event) {
  if (event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents) return;
  spot.set(event.clientX - SCREEN_PX / 2, SCREEN_PX / 2 - event.clientY, 0);
  screen.localToWorld(spot).project(camera);
  const box = stage.getBoundingClientRect();
  finger.style.translate = `${box.left + (spot.x + 1) / 2 * box.width}px ${box.top + (1 - spot.y) / 2 * box.height}px`;
  finger.classList.add('on');
}
const fingerOff = () => finger.classList.remove('on', 'down');
frame.addEventListener('load', () => {
  try {
    const doc = frame.contentDocument;
    doc.documentElement.classList.add('simulator');   // Settings leaves out what is only for the panel
    const style = doc.createElement('style');
    style.textContent = 'html, html * { cursor: none !important; }';
    doc.head.append(style);
    doc.addEventListener('pointermove', fingerAt, true);
    // With its screen turned off the OS keeps every pointer event to itself (os/power.js);
    // the mouse's own still get here, so the circle goes on following over the dark screen.
    doc.addEventListener('mousemove', fingerAt, true);
    doc.addEventListener('pointerdown', (e) => { fingerAt(e); if (e.pointerType !== 'touch') finger.classList.add('down'); }, true);
    for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, () => finger.classList.remove('down'), true);
    doc.documentElement.addEventListener('pointerleave', fingerOff);
  } catch { /* not ours to style */ }
});
// The pointer is over this page, so not over the screen.
addEventListener('pointermove', fingerOff);

// A patch that writes "transparent" into the canvas where the screen is.
const patch = new THREE.Mesh(
  new THREE.PlaneGeometry(SCREEN_MM, SCREEN_MM),
  new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending }),
);
patch.position.z = SCREEN_Z;
device.add(patch);

// Light and a soft shadow on the table.
scene.add(new THREE.HemisphereLight(0xffffff, 0x6b6257, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(140, 320, 260);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 6;
sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 50, far: 800 });
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.5);
fill.position.set(-200, 120, -220);
scene.add(fill);
// A light from below, so the underside is not black when the view goes under the table.
const under = new THREE.DirectionalLight(0xffffff, 1.3);
under.position.set(60, -300, 140);
scene.add(under);
const table = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShadowMaterial({ opacity: 0.5 }));
table.rotation.x = -Math.PI / 2;
table.receiveShadow = true;
scene.add(table);

// Orbit with the layer under the canvas, so the iframe keeps its own touches.
const controls = new OrbitControls(camera, css.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 130;
controls.maxDistance = 900;
// No polar limit: the view can go under the table to look at the bottom of the enclosure.
camera.position.set(0, HALF_MM, 340);
controls.target.set(0, HALF_MM, -27);
controls.update();

// Double-click (or double-tap) anywhere off the screen to swing back to the starting view.
const home = { target: controls.target.clone(), orbit: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)) };
let swing = null;
function swingTo(to) {
  const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  // Take the short way round.
  orbit.theta = to.theta + Math.atan2(Math.sin(orbit.theta - to.theta), Math.cos(orbit.theta - to.theta));
  swing = { start: performance.now(), orbit, to, target: controls.target.clone() };
  controls.enabled = false;
}
css.domElement.addEventListener('dblclick', () => swingTo(home.orbit));

// The keys 1 to 5 swing to a view each: the front (the starting view), from the right, from
// the left, from above, and the back. They are heard over the screen too (the OS has no use
// for them), but not with a modifier held, which is the browser's.
const VIEWS = [[0, Math.PI / 2], [0.42, 1.45], [-0.62, 1.5], [0.75, 0.95], [2.6, 1.3]]   // turn, tilt from above
  .map(([theta, phi]) => new THREE.Spherical(home.orbit.radius, phi, theta));
function viewKey(event) {
  const to = VIEWS[Number(event.key) - 1];
  if (!to || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
  event.preventDefault();
  swingTo(to);
}
addEventListener('keydown', viewKey);
const SWING_MS = 700;
const scratch = new THREE.Spherical();
function stepSwing(now) {
  const t = Math.min((now - swing.start) / SWING_MS, 1);
  const k = 1 - Math.pow(1 - t, 3);   // ease out
  scratch.set(
    THREE.MathUtils.lerp(swing.orbit.radius, swing.to.radius, k),
    THREE.MathUtils.lerp(swing.orbit.phi, swing.to.phi, k),
    THREE.MathUtils.lerp(swing.orbit.theta, swing.to.theta, k),
  );
  controls.target.lerpVectors(swing.target, home.target, k);
  camera.position.setFromSpherical(scratch).add(controls.target);
  camera.lookAt(controls.target);
  if (t === 1) {
    swing = null;
    controls.enabled = true;
    controls.enableDamping = false;   // drop any leftover spin from before the reset
    controls.update();
    controls.enableDamping = true;
  }
}

// Scrolling over the live screen zooms too: the wheel lands inside the iframe, so pass
// it on to the orbit controls. (Touches stay with the OS.)
frame.addEventListener('load', () => {
  frame.contentWindow.addEventListener('keydown', viewKey);
  frame.contentWindow.addEventListener('wheel', (event) => {
    event.preventDefault();
    css.domElement.dispatchEvent(new WheelEvent('wheel', {
      deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode,
      ctrlKey: event.ctrlKey, cancelable: true,
    }));
  }, { passive: false, capture: true });
});

// While dragging the view, keep the pointer from falling into the iframe.
controls.addEventListener('start', () => { frame.style.pointerEvents = 'none'; });
controls.addEventListener('end', () => { frame.style.pointerEvents = 'auto'; });

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  camera.aspect = w / h;
  camera.fov = w < h ? 44 : 32;   // pull back a little on portrait phones
  camera.updateProjectionMatrix();
  gl.setSize(w, h);
  css.setSize(w, h);
}
addEventListener('resize', resize);
resize();

gl.setAnimationLoop((now) => {
  if (swing) stepSwing(now); else controls.update();
  gl.render(scene, camera);
  css.render(scene, camera);
});

// Nothing is seen until the enclosure and the OS are both loaded and have been drawn; then the
// ring that was turning fades out and the whole scene fades in (index.html, on body.ready). If
// something never arrives, it is shown as it is after a while all the same.
const SHOW_BY_MS = 10000;
Promise.race([Promise.all([...models, os]), new Promise((done) => setTimeout(done, SHOW_BY_MS))])
  .then(() => requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('ready'))));
