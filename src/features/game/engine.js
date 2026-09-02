// The game engine: rendering, first-person controls, room streaming,
// collision, book interaction and quest progression. React talks to it
// through a small callback interface; it never touches React state itself.

import * as THREE from 'three';
import {
  axialToWorld,
  worldToAxial,
  roomKey,
  dirBetween,
  ROOM_HEIGHT,
} from '../world/hex.js';
import { getRoomData } from '../world/room-data.js';
import { createQuestState, advanceQuest } from '../world/quest.js';
import { buildRoom, markedBookMat } from './room-builder.js';
import { updateRoomCats } from './library-cats.js';
import { updateFlowBeings } from './flow-beings.js';
import {
  CRIMSON_FOG_DENSITY,
  CRIMSON_TOTAL,
  cinematicOwnsAmbientLights,
  crimsonCameraSway,
  crimsonEmberIntensity,
  crimsonFogDensity,
  crimsonLightMultiplier,
  crimsonRevealT,
  crimsonRoomScale,
  crimsonFogBlend,
  crimsonRuneSpin,
  crimsonShouldPrebuild,
  crimsonShouldTransform,
  crimsonTransitionU,
  isLookFrozen,
} from './cinematic.js';
import { clampHexFloor, RAIL_RADIUS } from './floor-clamp.js';
import {
  WALK_SPEED,
  advanceStride,
  clampPitch,
  facingDirection,
  isTap,
  moveIntent,
  moveSpeed,
  stepDisplacement,
} from './movement.js';
import { sameHover, splitBuildWork, wantedRoomKeys } from './streaming.js';
import {
  EXPOSURE_FOLLOW,
  LIGHT_FOLLOW,
  NEIGHBOR_LIGHT,
  advanceLightBlend,
  follow,
  lampFlickerFactor,
  roomLightWeight,
} from './lighting.js';

const EYE_HEIGHT = 1.65;
const PLAYER_RADIUS = 0.32;
const INTERACT_RANGE = 3.4;
const TOUCH_LOOK_SENSITIVITY = 0.0052;
const CRIMSON_FOG = new THREE.Color(0x401820);
const BASE_FOG = new THREE.Color(0x0a0704);
/** Default look; pause-menu slider is 0.4–1.8 around this. */
export const DEFAULT_BRIGHTNESS = 1.52;
const BASE_EXPOSURE = 1.28;
const DEFAULT_EXPOSURE = BASE_EXPOSURE * DEFAULT_BRIGHTNESS;

export function createEngine(canvas, callbacks, { touchMode = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = DEFAULT_EXPOSURE;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0704);
  scene.fog = new THREE.FogExp2(0x0a0704, 0.04);
  scene.add(new THREE.AmbientLight(0x3a2c1c, 3.35));

  const camera = new THREE.PerspectiveCamera(
    72,
    window.innerWidth / window.innerHeight,
    0.05,
    80
  );

  // ------------------------------------------------------------- state
  const spawn = axialToWorld(0, 0);
  const player = new THREE.Vector3(spawn.x, EYE_HEIGHT, spawn.z + 2.2);
  let yaw = 0; // spawn south of center, looking toward the void
  let pitch = 0;
  const keys = new Set();
  let locked = false;
  let paused = true; // splash screen up
  let disposed = false;

  const rooms = new Map(); // key -> handle from buildRoom
  let currentKey = null;
  let crimsonKey = null;
  let crimsonTransition = null; // { key, elapsed, transformed }
  const visited = new Set();
  const quest = createQuestState(0, 0);
  let won = false;

  let hovered = null; // { room, index } | { crimson: true } | null
  let facingDir = -1;
  const touchMove = { x: 0, z: 0 }; // virtual joystick vector
  let stepAccum = 0;
  let bobPhase = 0;
  let bobAmount = 0;
  let wonAt = null; // elapsed time when the crimson book was taken
  let lightFromKey = null;
  let lightToKey = null;
  let lightBlend = 1;
  let exposureTarget = DEFAULT_EXPOSURE;
  let exposureNow = DEFAULT_EXPOSURE;

  function inputActive() {
    return !paused && !crimsonTransition && (locked || touchMode);
  }

  const raycaster = new THREE.Raycaster();
  raycaster.far = INTERACT_RANGE;
  const tmpColor = new THREE.Color();
  const forward = new THREE.Vector3();

  // ------------------------------------------------------------- rooms
  // Building or disposing a whole gallery in one frame causes a visible
  // hitch, so both are staggered: the room the player stands in builds
  // immediately, everything else drains one item per frame in animate().
  const buildQueue = []; // keys still to build (refreshed on every room change)
  const disposeQueue = []; // retired handles awaiting dispose()

  function buildRoomNow(key) {
    const [rq, rr] = key.split(',').map(Number);
    const handle = buildRoom(getRoomData(rq, rr), { crimson: key === crimsonKey });
    handle.light.intensity = handle.baseIntensity * (key === currentKey ? 1 : NEIGHBOR_LIGHT);
    scene.add(handle.group);
    rooms.set(key, handle);
  }

  function retireRoom(key, handle) {
    scene.remove(handle.group);
    disposeQueue.push(handle);
    rooms.delete(key);
  }

  function ensureRooms(q, r) {
    const wanted = wantedRoomKeys(q, r, crimsonKey || crimsonTransition?.key);
    for (const [key, handle] of rooms) {
      if (!wanted.has(key)) retireRoom(key, handle);
    }
    const work = splitBuildWork(wanted, rooms, roomKey(q, r));
    for (const key of work.now) buildRoomNow(key);
    buildQueue.length = 0;
    buildQueue.push(...work.later);
  }

  function rebuildAsCrimson(key) {
    crimsonKey = key;
    const old = rooms.get(key);
    if (old) retireRoom(key, old);
    let handle = crimsonTransition?.pending ?? null;
    if (handle) {
      crimsonTransition.pending = null;
    } else {
      const [rq, rr] = key.split(',').map(Number);
      handle = buildRoom(getRoomData(rq, rr), { crimson: true });
    }
    scene.add(handle.group);
    // The pending group was built detached; make its world matrices current
    // so the first revealed frame cannot cull or misplace anything.
    handle.group.updateMatrixWorld(true);
    rooms.set(key, handle);
  }

  function sealToSingleRoom(key) {
    buildQueue.length = 0;
    for (const [k, handle] of rooms) {
      if (k !== key) retireRoom(k, handle);
    }
  }

  function startCrimsonTransition(key) {
    // The neighbors are not sealed away yet: the lock phase first swells the
    // fog until the doorways are swallowed, then the swap removes them unseen.
    crimsonTransition = { key, elapsed: 0, transformed: false, prebuilt: false, pending: null };
    buildQueue.length = 0;
    callbacks.onCrimsonTransitionStart?.();
  }

  function updateCrimsonTransition(dt) {
    if (!crimsonTransition) return;
    crimsonTransition.elapsed += dt;
    const t = crimsonTransition.elapsed;
    const revealT = crimsonRevealT(t);

    tmpColor.copy(BASE_FOG).lerp(CRIMSON_FOG, crimsonFogBlend(t));
    scene.fog.color.copy(tmpColor);
    scene.background.copy(tmpColor);
    const targetDensity = crimsonFogDensity(t);
    scene.fog.density = follow(scene.fog.density, targetDensity, dt, 5);

    if (crimsonShouldPrebuild(t, crimsonTransition.prebuilt)) {
      // Build the crimson room off-screen mid-lock, while the gallery dims,
      // so the reveal swap is a cheap group exchange instead of a hitch.
      // Deliberately no renderer.compile() here: precompiling a detached
      // group against a transient light state left renderer state wrong for
      // the first revealed frames (upper geometry rendered black).
      crimsonTransition.prebuilt = true;
      const [rq, rr] = crimsonTransition.key.split(',').map(Number);
      crimsonTransition.pending = buildRoom(getRoomData(rq, rr), { crimson: true });
    }

    if (crimsonShouldTransform(t, crimsonTransition.transformed)) {
      crimsonTransition.transformed = true;
      sealToSingleRoom(crimsonTransition.key);
      rebuildAsCrimson(crimsonTransition.key);
      callbacks.onCrimsonReveal?.();
    }

    const handle = rooms.get(crimsonTransition.key);
    if (handle) {
      const lightTarget = handle.baseIntensity * crimsonLightMultiplier(t);
      handle.light.intensity = follow(handle.light.intensity, lightTarget, dt, 10);

      if (revealT > 0) {
        const scaleTarget = crimsonRoomScale(revealT);
        const scaleNow = handle.group.scale.x;
        const scaleNext = follow(scaleNow, scaleTarget, dt, 7);
        handle.group.scale.setScalar(scaleNext);

        const spin = crimsonRuneSpin(t, revealT);
        handle.runeRing.rotation.z += dt * spin.outer;
        handle.innerRing.rotation.z += dt * spin.inner;

        if (handle.ember) {
          const emberTarget = crimsonEmberIntensity(revealT);
          handle.ember.intensity = follow(handle.ember.intensity, emberTarget, dt, 8);
        }
      }
    }

    if (t >= CRIMSON_TOTAL) {
      if (handle) handle.group.scale.setScalar(1);
      crimsonTransition = null;
      callbacks.onCrimsonTransitionEnd?.();
    }
  }

  function enterRoom(q, r) {
    if (crimsonTransition) return;
    const key = roomKey(q, r);
    const prevKey = currentKey;
    currentKey = key;
    if (prevKey && prevKey !== key) {
      lightFromKey = prevKey;
      lightToKey = key;
      lightBlend = 0;
    } else {
      lightToKey = key;
      lightBlend = 1;
    }
    ensureRooms(q, r);
    visited.add(key);

    if (prevKey && !won) {
      const [pq, pr] = prevKey.split(',').map(Number);
      const moveDir = dirBetween(pq, pr, q, r);
      const event = advanceQuest(quest, moveDir, q, r);
      if (event.type === 'arrived') startCrimsonTransition(key);
      if (event.type !== 'none') {
        callbacks.onQuestEvent({ ...event, progress: quest.progress });
      }
    }
    callbacks.onRoomEnter({ key, roomsVisited: visited.size, crimson: key === crimsonKey });
  }

  // ------------------------------------------------------------- input
  function onMouseMove(e) {
    if (!locked || isLookFrozen(paused, crimsonTransition)) return;
    yaw -= e.movementX * 0.0021;
    pitch = clampPitch(pitch - e.movementY * 0.0021);
  }

  function onKeyDown(e) {
    keys.add(e.code);
    if (e.code === 'KeyE' && inputActive() && hovered) {
      callbacks.onOpenBook(hovered);
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onCanvasClick() {
    if (disposed || touchMode || isLookFrozen(paused, crimsonTransition)) return;
    if (!locked) {
      canvas.requestPointerLock();
    } else if (hovered) {
      callbacks.onOpenBook(hovered);
    }
  }

  // Touch: one finger dragging on the canvas looks around; a short tap
  // opens the book under the crosshair. The joystick lives in the DOM
  // above the canvas, so its touches never arrive here.
  let lookTouchId = null;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;

  function onTouchStart(e) {
    if (isLookFrozen(paused, crimsonTransition) || lookTouchId !== null) return;
    const t = e.changedTouches[0];
    lookTouchId = t.identifier;
    lastTouchX = touchStartX = t.clientX;
    lastTouchY = touchStartY = t.clientY;
    touchStartTime = performance.now();
    e.preventDefault();
  }

  function onTouchMove(e) {
    if (isLookFrozen(paused, crimsonTransition) || lookTouchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier !== lookTouchId) continue;
      yaw -= (t.clientX - lastTouchX) * TOUCH_LOOK_SENSITIVITY;
      pitch = clampPitch(pitch - (t.clientY - lastTouchY) * TOUCH_LOOK_SENSITIVITY);
      lastTouchX = t.clientX;
      lastTouchY = t.clientY;
    }
    e.preventDefault();
  }

  function onTouchEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier !== lookTouchId) continue;
      lookTouchId = null;
      const wasTap = isTap(
        performance.now() - touchStartTime,
        t.clientX - touchStartX,
        t.clientY - touchStartY
      );
      if (wasTap && !isLookFrozen(paused, crimsonTransition) && hovered) {
        callbacks.onOpenBook(hovered);
      }
    }
  }

  function onLockChange() {
    locked = document.pointerLockElement === canvas;
    keys.clear();
    callbacks.onLockChange(locked);
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('pointerlockchange', onLockChange);
  canvas.addEventListener('click', onCanvasClick);
  window.addEventListener('resize', onResize);
  if (touchMode) {
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);
  }

  // ------------------------------------------------------------- physics
  function collide(pos, roomQ, roomR) {
    const center = axialToWorld(roomQ, roomR);
    const relX = pos.x - center.x;
    const relZ = pos.z - center.z;
    const keyHere = roomKey(roomQ, roomR);
    const room = rooms.get(keyHere);
    const isCrimson = keyHere === crimsonKey;
    const sealed =
      isCrimson ||
      (crimsonTransition && keyHere === crimsonTransition.key);
    const doors = sealed ? [] : room ? room.data.doors : getRoomData(roomQ, roomR).doors;
    const clamped = clampHexFloor(relX, relZ, {
      doors,
      radius: PLAYER_RADIUS,
      coreRadius: isCrimson ? 0.75 : RAIL_RADIUS,
    });
    pos.x = center.x + clamped.x;
    pos.z = center.z + clamped.z;
  }

  function updateMovement(dt) {
    if (!inputActive()) return;
    const { mx, mz } = moveIntent(keys, touchMode, touchMove);
    if (mx === 0 && mz === 0) return;
    const speed = moveSpeed(keys);
    const prevX = player.x;
    const prevZ = player.z;
    const { dx, dz } = stepDisplacement(yaw, mx, mz, speed, dt);
    player.x += dx;
    player.z += dz;

    const axial = worldToAxial(player.x, player.z);
    collide(player, axial.q, axial.r);

    const moved = Math.hypot(player.x - prevX, player.z - prevZ);
    const stride = advanceStride(stepAccum, moved);
    stepAccum = stride.accum;
    if (stride.stepped) callbacks.onFootstep();
    // Gentle head bob while actually moving.
    if (moved > 0.0005) {
      bobPhase += dt * (speed > WALK_SPEED ? 9.5 : 7);
      bobAmount = Math.min(1, bobAmount + dt * 5);
    }
  }

  // ------------------------------------------------------------- hover
  const MARKED_BASE = new THREE.Color(0xfff4dc);

  function setHoverHighlight(target) {
    if (hovered && hovered.room && hovered.markedInstance !== undefined) {
      const h = rooms.get(hovered.room);
      if (h?.markedBooks) {
        const i = hovered.markedInstance;
        h.markedBooks.setColorAt(i, MARKED_BASE);
        h.markedBooks.instanceColor.needsUpdate = true;
      }
    }
    hovered = target;
    if (hovered && hovered.room && hovered.markedInstance !== undefined) {
      const h = rooms.get(hovered.room);
      if (h?.markedBooks) {
        const i = hovered.markedInstance;
        tmpColor.setRGB(1, 0.98, 0.88);
        h.markedBooks.setColorAt(i, tmpColor);
        h.markedBooks.instanceColor.needsUpdate = true;
      }
    }
    callbacks.onHover(hovered);
  }

  function updateHover() {
    if (!inputActive()) {
      if (hovered) setHoverHighlight(null);
      return;
    }
    camera.getWorldDirection(forward);
    raycaster.set(camera.position, forward);
    const targets = [];
    for (const h of rooms.values()) {
      if (h.markedBooks) targets.push(h.markedBooks);
      if (h.crimsonBook) targets.push(h.crimsonBook);
    }
    const hits = raycaster.intersectObjects(targets, false);
    let next = null;
    if (hits.length > 0) {
      const hit = hits[0];
      for (const [key, h] of rooms) {
        if (h.markedBooks === hit.object) {
          const index = h.markedIndexMap[hit.instanceId];
          next = {
            room: key,
            markedInstance: hit.instanceId,
            index,
            kind: h.data.coherent.get(index)?.kind,
          };
          break;
        }
        if (h.crimsonBook === hit.object) {
          next = { crimson: true };
          break;
        }
      }
    }
    if (!sameHover(next, hovered)) setHoverHighlight(next);
  }

  function updateFacing() {
    const best = facingDirection(yaw);
    if (best !== facingDir) {
      facingDir = best;
      callbacks.onFacing(best);
    }
  }

  // ------------------------------------------------------------- loop
  const timer = new THREE.Timer();
  timer.connect(document); // Page Visibility API: no giant dt after tab-away
  let elapsed = 0;

  function animate(frameTime) {
    if (disposed) return;
    requestAnimationFrame(animate);
    // Vsync-aligned rAF timestamp gives steadier deltas than performance.now()
    // sampled at callback execution (undefined on the first manual call is fine).
    timer.update(frameTime);
    const dt = Math.min(timer.getDelta(), 0.05);
    elapsed += dt;

    if (crimsonTransition) {
      updateCrimsonTransition(dt);
    } else {
      updateMovement(dt);
    }

    const axial = worldToAxial(player.x, player.z);
    const key = roomKey(axial.q, axial.r);
    if (!crimsonTransition && crimsonKey && key === crimsonKey) {
      scene.fog.density = follow(scene.fog.density, CRIMSON_FOG_DENSITY, dt, 3.5);
    } else if (!crimsonTransition && scene.fog.density !== 0.04) {
      scene.fog.density = follow(scene.fog.density, 0.04, dt, 3.5);
    }
    if (!crimsonTransition && key !== currentKey) enterRoom(axial.q, axial.r);

    camera.position.copy(player);
    if (crimsonTransition) {
      const sway = crimsonCameraSway(crimsonTransition.elapsed, crimsonTransitionU(crimsonTransition.elapsed));
      camera.position.x += sway.x;
      camera.position.z += sway.z;
    }
    bobAmount = Math.max(0, bobAmount - dt * 3);
    camera.position.y = player.y + Math.sin(bobPhase) * 0.035 * bobAmount;
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, yaw, 0);

    updateHover();
    updateFacing();

    // Drain one item of deferred room work per frame: a build (never during
    // the arrival cinematic, which owns the room set) or else a disposal.
    if (buildQueue.length && !crimsonTransition) {
      const pendingKey = buildQueue.shift();
      if (!rooms.has(pendingKey)) buildRoomNow(pendingKey);
    } else if (disposeQueue.length) {
      disposeQueue.shift().dispose();
    }

    lightBlend = advanceLightBlend(lightBlend, dt);
    exposureNow = follow(exposureNow, exposureTarget, dt, EXPOSURE_FOLLOW);
    renderer.toneMappingExposure = exposureNow;

    const cinematicLights = cinematicOwnsAmbientLights(crimsonTransition);
    for (const h of rooms.values()) {
      const f = h.data.seed % 97;
      const fs = h.data.flickerSpeed;
      // Lamp flicker, breathing at a per-room rate. Skip during arrival so
      // the cinematic pulse is not overwritten the same frame.
      if (!cinematicLights) {
        const keyHere = roomKey(h.data.q, h.data.r);
        const w = roomLightWeight(keyHere, lightToKey, lightFromKey, lightBlend);
        const target = h.baseIntensity * lampFlickerFactor(elapsed, f, fs) * w;
        h.light.intensity = follow(h.light.intensity, target, dt, LIGHT_FOLLOW);
      }
      // Dust drift.
      const pos = h.dust.points.geometry.attributes.position;
      const { base, phase } = h.dust;
      for (let i = 0; i < phase.length; i++) {
        pos.array[i * 3] = base[i * 3] + 0.22 * Math.sin(elapsed * 0.16 + phase[i] * 1.7);
        pos.array[i * 3 + 1] = base[i * 3 + 1] + 0.3 * Math.sin(elapsed * 0.23 + phase[i]);
        pos.array[i * 3 + 2] = base[i * 3 + 2] + 0.22 * Math.cos(elapsed * 0.19 + phase[i]);
      }
      pos.needsUpdate = true;

      // Warding circles revolve (floor and ceiling in opposition); the void
      // shaft breathes; the doorway seals pulse slowly. Floor rings are driven
      // by the arrival cinematic while it owns the lights.
      if (!cinematicLights) {
        h.runeRing.rotation.z = elapsed * h.runeSpin;
        h.innerRing.rotation.z = elapsed * h.innerSpin;
      }
      h.ceilRing.rotation.z = -elapsed * h.runeSpin * 1.4;
      h.shaft.material.opacity = 0.035 + 0.025 * (1 + Math.sin(elapsed * 0.45 + f));
      for (const sig of h.sigils) {
        sig.material.opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 0.6 + f));
        sig.rotation.z = Math.sin(elapsed * 0.35 + f) * 0.08;
      }

      // Column orbs breathe.
      for (const o of h.columnOrbs) {
        o.mesh.material.opacity = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(elapsed * 1.4 + o.phase));
        o.mesh.scale.setScalar(0.85 + 0.25 * Math.sin(elapsed * 1.1 + o.phase));
      }

      // Ceiling star-motes twinkle.
      const spos = h.stars.points.geometry.attributes.position;
      for (let i = 0; i < h.stars.phase.length; i++) {
        spos.array[i * 3 + 1] =
          h.stars.base[i * 3 + 1] + 0.05 * Math.sin(elapsed * 0.8 + h.stars.phase[i]);
      }
      spos.needsUpdate = true;
      h.stars.points.material.opacity = 0.28 + 0.18 * Math.sin(elapsed * 1.1 + f);

      // Sparkles orbit the marked volumes.
      if (h.sparkles && h.sparkleData.length > 0) {
        const sp = h.sparkles.geometry.attributes.position;
        for (let i = 0; i < h.sparkleData.length; i++) {
          const sd = h.sparkleData[i];
          const orbit = elapsed * 1.8 + sd.phase;
          sp.array[i * 3] = sd.bx + Math.cos(orbit) * sd.radius;
          sp.array[i * 3 + 1] = sd.by + 0.06 * Math.sin(elapsed * 2.2 + sd.phase);
          sp.array[i * 3 + 2] = sd.bz + Math.sin(orbit) * sd.radius;
        }
        sp.needsUpdate = true;
        h.sparkles.material.opacity = 0.45 + 0.35 * Math.sin(elapsed * 2.6 + f);
        h.sparkles.material.size = 0.1 + 0.04 * Math.sin(elapsed * 3.4 + f * 2);
      }

      // The wisp wanders a slow lissajous path around the gallery.
      const w = h.wispSeed;
      h.wisp.position.set(
        Math.sin(elapsed * 0.21 + w) * 3.4,
        2.1 + Math.sin(elapsed * 0.34 + w * 2) * 1.1,
        Math.sin(elapsed * 0.27 + w * 3) * 3.4
      );
      h.wisp.material.opacity = 0.45 + 0.25 * Math.sin(elapsed * 1.7 + w);

      // Moths flutter around the lamps.
      for (const m of h.moths) {
        const a = elapsed * m.speed + m.phase;
        const wobble = Math.sin(elapsed * 1.9 + m.phase * 3) * 0.25;
        m.group.position.set(
          m.anchor.x + Math.cos(a) * (m.radius + wobble),
          m.anchor.y + Math.sin(elapsed * 1.3 + m.phase) * 0.28,
          m.anchor.z + Math.sin(a) * (m.radius + wobble)
        );
        m.group.rotation.y = -a;
        const flap = 0.25 + Math.abs(Math.sin(elapsed * m.flap + m.phase)) * 0.85;
        m.left.rotation.z = flap;
        m.right.rotation.z = -flap;
      }

      // Glyph motes spiral up through the void.
      const gpos = h.glyphs.points.geometry.attributes.position;
      for (let i = 0; i < h.glyphs.data.length; i++) {
        const gd = h.glyphs.data[i];
        const y = (gd.y + elapsed * gd.speed) % 5.4;
        const a = gd.angle + elapsed * gd.spin;
        gpos.array[i * 3] = Math.cos(a) * gd.radius;
        gpos.array[i * 3 + 1] = y - 0.2;
        gpos.array[i * 3 + 2] = Math.sin(a) * gd.radius;
      }
      gpos.needsUpdate = true;

      // Lamp halos swell softly.
      for (let i = 0; i < h.halos.length; i++) {
        h.halos[i].scale.setScalar(1.4 + 0.18 * Math.sin(elapsed * 1.3 + f + i * 2.1));
      }

      // Marked volumes pulse with ember light; ribbons sway.
      if (h.markedBooks) {
        markedBookMat.emissiveIntensity = 0.9 + 0.55 * Math.sin(elapsed * 1.7 + f);
        if (h.markedRibbons) {
          h.markedRibbons.rotation.z = Math.sin(elapsed * 1.2 + f) * 0.04;
        }
      }

      // Library cats: walk, sit, meow on the gallery floor.
      if (h.cats?.length) {
        const roomKeyHere = roomKey(h.data.q, h.data.r);
        updateRoomCats(h.cats, dt, elapsed, h.data, (colorIdx) => {
          if (roomKeyHere === currentKey) callbacks.onCatMeow?.(colorIdx);
        });
      }

      if (h.flowBeings?.length) {
        updateFlowBeings(h.flowBeings, elapsed, h.data.doors);
      }

      // Owl: head turns, blinks via scale.
      if (h.owl) {
        h.owl.head.rotation.y = Math.sin(elapsed * 0.55 + f) * 0.5;
        const blink = Math.sin(elapsed * 0.35 + f * 2);
        h.owl.head.scale.y = blink > 0.92 ? 0.08 : 1;
      }

      // Beetle crawls the void railing.
      if (h.beetle) {
        const a = elapsed * h.beetle.speed + h.beetle.phase;
        h.beetle.group.position.set(
          Math.cos(a) * RAIL_RADIUS,
          0.58 + Math.sin(elapsed * 3 + f) * 0.02,
          Math.sin(a) * RAIL_RADIUS
        );
        h.beetle.group.rotation.y = -a + Math.PI / 2;
      }

      // Torn pages drift upward and spin.
      for (const p of h.pages) {
        p.mesh.position.y += p.drift * dt;
        if (p.mesh.position.y > ROOM_HEIGHT + 0.5) p.mesh.position.y = 0.6;
        p.mesh.rotation.y += p.spin * dt;
        p.mesh.rotation.x = Math.sin(elapsed * p.spin + p.phase) * 0.35;
        p.mesh.material.opacity = 0.22 + 0.18 * (0.5 + 0.5 * Math.sin(elapsed + p.phase));
      }

      // Embers spiral up through the sealed chamber.
      if (h.embers) {
        const epos = h.embers.points.geometry.attributes.position;
        for (let i = 0; i < h.embers.data.length; i++) {
          const ed = h.embers.data[i];
          const y = (ed.y + elapsed * ed.speed) % ROOM_HEIGHT;
          const a = ed.angle + elapsed * 0.15 + Math.sin(elapsed * ed.drift + ed.phase) * 0.3;
          epos.array[i * 3] = Math.cos(a) * ed.radius;
          epos.array[i * 3 + 1] = y + 0.12;
          epos.array[i * 3 + 2] = Math.sin(a) * ed.radius;
        }
        epos.needsUpdate = true;
        h.embers.points.material.opacity = 0.55 + 0.2 * Math.sin(elapsed * 2.1);
      }

      if (h.crimsonBook) {
        // The warding halo revolves with the book and rises with it once taken.
        if (h.bookRing) {
          // The upright halo turns about the book with a slight lean.
          h.bookRing.rotation.set(0.12 * Math.sin(elapsed * 0.5), elapsed * 0.7, 0);
          h.bookRing.position.y = h.crimsonBook.position.y;
        }
        if (wonAt !== null) {
          // The book ascends once taken.
          const t = Math.min(elapsed - wonAt, 2.2);
          h.crimsonBook.rotation.y = elapsed * (0.4 + t * 1.6);
          h.crimsonBook.position.y = 1.22 + t * 0.9 + 0.06 * Math.sin(elapsed * 1.1);
          const s = 1 + t * 0.25;
          h.crimsonBook.scale.setScalar(s);
          if (h.ember) h.ember.intensity = 14 + t * 30;
        } else {
          h.crimsonBook.rotation.y = elapsed * 0.4;
          h.crimsonBook.position.y = 1.22 + 0.06 * Math.sin(elapsed * 1.1);
        }
      }
    }

    renderer.render(scene, camera);
  }

  // ------------------------------------------------------------- api
  enterRoom(0, 0);
  animate();

  // Automation hook for testing; only exists with ?debug in the URL.
  if (new URLSearchParams(window.location.search).has('debug')) {
    window.__babel = {
      look(y, p) {
        yaw = y;
        pitch = p;
      },
      teleport(q, r, ox = 0, oz = 0) {
        const c = axialToWorld(q, r);
        player.x = c.x + ox;
        player.z = c.z + oz;
      },
      move(dx, dz) {
        player.x += dx;
        player.z += dz;
        const a = worldToAxial(player.x, player.z);
        collide(player, a.q, a.r);
        return [player.x, player.z];
      },
      state() {
        return {
          currentKey,
          progress: quest.progress,
          expectedDir: quest.expectedDir,
          crimsonKey,
          visited: visited.size,
          loadedRooms: rooms.size,
        };
      },
      openBook(index) {
        callbacks.onOpenBook({ room: currentKey, index });
      },
      coherentIndices() {
        const [q, r] = currentKey.split(',').map(Number);
        return [...getRoomData(q, r).coherent.entries()].map(([i, v]) => [i, v.kind]);
      },
      openCrimson() {
        callbacks.onOpenBook({ crimson: true });
      },
      rooms,
      scene,
      camera,
    };
  }

  return {
    requestLock() {
      if (!touchMode) canvas.requestPointerLock();
    },
    setPaused(value) {
      paused = value;
      if (paused) {
        keys.clear();
        touchMove.x = 0;
        touchMove.z = 0;
        lookTouchId = null;
      }
    },
    /** Brightness multiplier; 1 = authored mid, slider runs 0.4–1.8. */
    setBrightness(value) {
      const b = Math.max(0.4, Math.min(1.8, value));
      exposureTarget = BASE_EXPOSURE * b;
    },
    /** Virtual joystick input: x strafe, z forward, each in [-1, 1]. */
    setMoveInput(x, z) {
      touchMove.x = x;
      touchMove.z = z;
    },
    /** Open the book currently under the crosshair (mobile READ button). */
    interact() {
      if (!paused && hovered) callbacks.onOpenBook(hovered);
    },
    markWon() {
      won = true;
      wonAt = elapsed;
    },
    getQuestProgress() {
      return quest.progress;
    },
    dispose() {
      disposed = true;
      timer.dispose();
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerlockchange', onLockChange);
      canvas.removeEventListener('click', onCanvasClick);
      window.removeEventListener('resize', onResize);
      if (touchMode) {
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchmove', onTouchMove);
        canvas.removeEventListener('touchend', onTouchEnd);
        canvas.removeEventListener('touchcancel', onTouchEnd);
      }
      for (const h of rooms.values()) {
        scene.remove(h.group);
        h.dispose();
      }
      rooms.clear();
      while (disposeQueue.length) disposeQueue.pop().dispose();
      crimsonTransition?.pending?.dispose();
      renderer.dispose();
    },
  };
}
