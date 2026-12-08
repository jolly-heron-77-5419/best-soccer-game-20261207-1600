// Every tuning number and colour in one place. The pitch is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// Kickoff Clash is a 5-a-side game: 4 outfield players plus a goalkeeper per team.
// Home (blue, "YOU") attacks to the right; away (red, "CPU") attacks to the left.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle, in logical pixels. Goals sit on its left and right edges. */
export const PITCH = { x: 70, y: 90, width: 1140, height: 540 };
/** Height of the goal mouth, centred on the pitch. */
export const GOAL = { mouth: 180, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A match lasts this long; the first team to WIN_GOALS ends it early. */
export const MATCH_SECONDS = 120;
export const WIN_GOALS = 3;
/** Seconds the GOAL! banner holds the game after a goal. */
export const GOAL_CELEBRATION = 2.4;

export const PLAYER = {
  radius: 16,
  walk: 235,
  sprint: 345,
  accel: 2600,
  /** How close a player must be to a slow ball to take control of it. */
  controlRadius: 27,
  /** How close a lunging tackler must be to the ball to knock it loose. */
  tackleRadius: 40,
  /** Seconds between tackles, per player. */
  tackleCooldown: 1.1,
};

export const BALL = {
  radius: 9,
  /** Ball speed below which a player can trap a loose ball. */
  trapSpeed: 420,
  /** Rolling friction: velocity falls by this fraction every second. */
  friction: 0.55,
  /** Hard walls bounce the ball back with this much of its speed kept. */
  wallBounce: 0.55,
  passSpeed: 520,
  shootSpeed: 780,
  /** A shot is this much faster than a pass when the kicker is close to goal. */
  shootBoost: 1.25,
};

export const STAMINA = {
  max: 100,
  sprintDrain: 26,
  recover: 13,
  /** Below this, sprinting is locked out until stamina recovers past it. */
  minSprint: 12,
};

/** Team colours and names. */
export const TEAM = [
  { name: 'BLUES', short: 'YOU', shirt: '#2f7de1', trim: '#bcd8ff', dark: '#1c4f92' },
  { name: 'REDS', short: 'CPU', shirt: '#e14b3c', trim: '#ffc4bd', dark: '#8f2a20' },
];

export const PALETTE = {
  backdrop: '#0d1a12',
  grassA: '#2f9e4f',
  grassB: '#2a8f47',
  line: 'rgba(255,255,255,0.92)',
  lineFaint: 'rgba(255,255,255,0.45)',
  ball: '#f5f5f0',
  ballShadow: 'rgba(0,0,0,0.30)',
  panel: '#101c15',
  panelEdge: '#2c4636',
  text: '#f2f7f2',
  muted: '#a8c2ae',
  gold: '#f2c94c',
  stamina: '#7ee787',
  staminaLow: '#f08080',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'kickoff-clash.best';
