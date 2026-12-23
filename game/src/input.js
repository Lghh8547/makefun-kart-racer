// input.js — keyboard and mouse, one place: keys are read by name, clicks are
// read as canvas coordinates, and the game never asks the DOM for state.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.canvas = canvas;
    this.clicks = []; // {x, y} in canvas pixels, consumed by the game loop
    this.pressed = new Set(); // keys pressed since last poll (edge-triggered)

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) * (canvas.width / r.width);
      const y = (e.clientY - r.top) * (canvas.height / r.height);
      this.clicks.push({ x, y });
    });
  }

  down(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  /** True once for the frame the key went down. */
  wasPressed(...codes) {
    return codes.some((c) => this.pressed.has(c));
  }

  /** Drain the click queue for this frame. */
  takeClicks() {
    const c = this.clicks;
    this.clicks = [];
    return c;
  }

  /** Clear edge-triggered presses after the frame. */
  endFrame() {
    this.pressed.clear();
  }
}
