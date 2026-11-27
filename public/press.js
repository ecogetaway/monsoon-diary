// Tremor-safe buttons ("steady press").
//
// A touch or mouse press counts only if the finger stays on the button for
// `holdMs`, and it acts when the finger lifts (WCAG 2.2, 2.5.2 Pointer
// Cancellation): sliding off the button cancels. Repeat presses within
// `cooldownMs` are ignored, so a shaking hand does not trigger an action twice.
//
// Keyboard (Enter / Space) and screen readers (TalkBack, VoiceOver) activate
// at once, because they do not produce shaky taps.

export const settings = { holdMs: 400, cooldownMs: 1000 };

export function steadyPress(el, onActivate) {
  let downAt = 0;
  let pointerId = null;
  let lastFired = 0;

  const fire = () => {
    const now = Date.now();
    if (now - lastFired < settings.cooldownMs) return;
    lastFired = now;
    onActivate();
  };

  const reset = () => {
    downAt = 0;
    pointerId = null;
    el.classList.remove('holding', 'held');
  };

  el.style.setProperty('--hold-ms', settings.holdMs + 'ms');

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || el.disabled) return;
    downAt = Date.now();
    pointerId = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('holding');
    clearTimeout(el._heldTimer);
    el._heldTimer = setTimeout(() => { if (downAt) el.classList.add('held'); }, settings.holdMs);
  });

  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointerId || !downAt) return reset();
    const held = Date.now() - downAt >= settings.holdMs;
    const r = el.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    reset();
    if (held && inside) fire();
  });

  el.addEventListener('pointercancel', reset);
  el.addEventListener('lostpointercapture', () => { if (downAt) reset(); });
  el.addEventListener('contextmenu', (e) => e.preventDefault()); // long press must not open a menu

  // Clicks from a pointer are handled above. A click with detail === 0 comes from
  // the keyboard or a screen reader, so act on it straight away.
  el.addEventListener('click', (e) => {
    e.preventDefault();
    if (e.detail === 0) fire();
  });
}
