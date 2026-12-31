import { clamp } from './util.js';

// Phone layout: left half = move stick, right half = aim at the finger and fire.
export function initTouch(game) {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (!coarse) return;

  const ui = document.getElementById('touchUI');
  if (!ui) return;
  ui.classList.remove('hidden');
  document.documentElement.classList.add('touch-ui');
  game.canvas.classList.add('touch');
  document.getElementById('missionPanel').classList.add('collapsed');

  const state = {
    mx: 0, my: 0, aim: 0, hasAim: false, crouch: false,
    stickFire: false, btnFire: false, stickAim: false,
    moveId: null, aimId: null, moveOrigin: null, aimPoint: null,
    sticks: [], tap: null, tapFireUntil: 0,
    get firing() { return this.stickFire || this.btnFire || performance.now() < this.tapFireUntil; },
    get aimActive() { return this.stickAim || performance.now() < this.tapFireUntil; },
  };
  game.touch = state;

  const half = () => window.innerWidth / 2;
  const maxDrag = 54;

  function aimAt(x, y) {
    const p = game.player;
    if (!p) return;
    const z = game.renderer.zoom || 1;
    const px = (p.x - game.cam.x) * z;
    const py = (p.y - game.cam.y) * z;
    const dx = x - px;
    const dy = y - py;
    if (Math.hypot(dx, dy) > 14) state.aim = Math.atan2(dy, dx);
    state.hasAim = true;
    state.aimPoint = { x, y };
  }

  game.canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    if (!state.tap) state.tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (e.clientX < half() && state.moveId === null) {
      state.moveId = e.pointerId;
      state.moveOrigin = { x: e.clientX, y: e.clientY };
    } else if (e.clientX >= half() && state.aimId === null) {
      state.aimId = e.pointerId;
      aimAt(e.clientX, e.clientY);
      state.stickAim = true;
      state.stickFire = true;
    }
    updateSticks();
  }, { passive: false });

  window.addEventListener('pointermove', (e) => {
    if (state.tap && e.pointerId === state.tap.id) {
      if (Math.hypot(e.clientX - state.tap.x, e.clientY - state.tap.y) > 12) state.tap.moved = true;
    }
    if (e.pointerId === state.moveId && state.moveOrigin) {
      let dx = e.clientX - state.moveOrigin.x;
      let dy = e.clientY - state.moveOrigin.y;
      const d = Math.hypot(dx, dy);
      if (d > maxDrag) {
        state.moveOrigin.x += dx * (1 - maxDrag / d);
        state.moveOrigin.y += dy * (1 - maxDrag / d);
        dx = e.clientX - state.moveOrigin.x;
        dy = e.clientY - state.moveOrigin.y;
      }
      state.mx = clamp(dx / maxDrag, -1, 1);
      state.my = clamp(dy / maxDrag, -1, 1);
      if (Math.hypot(state.mx, state.my) < 0.12) { state.mx = 0; state.my = 0; }
    } else if (e.pointerId === state.aimId) {
      aimAt(e.clientX, e.clientY);
    }
    updateSticks();
  }, { passive: true });

  const release = (e) => {
    if (state.tap && e.pointerId === state.tap.id) {
      if (!state.tap.moved && performance.now() - state.tap.t < 350) {
        aimAt(e.clientX, e.clientY);
        state.tapFireUntil = performance.now() + 160;
      }
      state.tap = null;
    }
    if (e.pointerId === state.moveId) {
      state.moveId = null; state.moveOrigin = null; state.mx = 0; state.my = 0;
    }
    if (e.pointerId === state.aimId) {
      state.aimId = null; state.aimPoint = null; state.stickAim = false; state.stickFire = false;
    }
    updateSticks();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  function updateSticks() {
    state.sticks = [];
    if (state.moveOrigin) state.sticks.push({ x: state.moveOrigin.x, y: state.moveOrigin.y, dx: state.mx * 40, dy: state.my * 40, color: '125,255,178' });
    if (state.aimPoint) state.sticks.push({ x: state.aimPoint.x, y: state.aimPoint.y, cross: true, color: '255,190,92' });
  }

  const press = (el, down, up) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      down();
      const fin = (ev) => {
        ev.preventDefault();
        up && up();
        el.removeEventListener('pointerup', fin);
        el.removeEventListener('pointercancel', fin);
      };
      el.addEventListener('pointerup', fin);
      el.addEventListener('pointercancel', fin);
    });
  };

  press(document.getElementById('tFire'), () => { state.btnFire = true; }, () => { state.btnFire = false; });
  press(document.getElementById('tPause'), () => game.togglePause());
  press(document.getElementById('tInteract'), () => game.keys.add('KeyE'), () => game.keys.delete('KeyE'));
  press(document.getElementById('tReload'), () => { game._wantReload = true; });
  press(document.getElementById('tCrouch'), () => {
    state.crouch = !state.crouch;
    document.getElementById('tCrouch').classList.toggle('on', state.crouch);
  });
  press(document.getElementById('tWeapon'), () => {
    if (game.player) game._wantWeapon = (game.player.wi + 1) % game.player.weapons.length;
  });
}
