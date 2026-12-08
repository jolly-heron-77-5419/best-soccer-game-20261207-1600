// Keyboard and pointer input. Held keys give a movement vector; one-shot presses (start,
// restart, pause, pass/shoot) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. A mouse click is queued the same
// way, with the click's position in canvas pixels.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_KICK = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Enter']);
const KICK = new Set(['Space']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);

export function createInput(canvas) {
  const keys = { up: false, down: false, left: false, right: false, sprint: false };
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) keys.up = true;
    else if (DOWN.has(event.code)) keys.down = true;
    else if (LEFT.has(event.code)) keys.left = true;
    else if (RIGHT.has(event.code)) keys.right = true;
    else if (SPRINT.has(event.code)) keys.sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (KICK.has(event.code)) {
      // Space both starts the game (title and game-over screens) and kicks the ball.
      if (!event.repeat) actions |= ACTION_KICK | ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) keys.up = false;
    else if (DOWN.has(event.code)) keys.down = false;
    else if (LEFT.has(event.code)) keys.left = false;
    else if (RIGHT.has(event.code)) keys.right = false;
    else if (SPRINT.has(event.code)) keys.sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = keys.sprint = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    // A click both starts the game (on the title and game-over screens) and kicks the ball.
    actions |= ACTION_CONFIRM | ACTION_KICK;
  });

  return {
    /** Normalised movement vector {x, y}, and whether sprint is held. */
    move() {
      const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const y = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      const length = Math.hypot(x, y);
      return {
        x: length === 0 ? 0 : x / length,
        y: length === 0 ? 0 : y / length,
        sprint: keys.sprint,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click's canvas position, or null; consumed by reading it. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
