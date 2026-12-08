// The game's rules and state, with no drawing and no browser in it: two 5-a-side teams, the
// ball, passing, shooting, pressing, stamina, the 2-minute clock and the first-to-3 finish.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens or sound.

import { BALL, FIELD, GOAL, GOAL_CELEBRATION, MATCH_SECONDS, PITCH, PLAYER, STAMINA, WIN_GOALS } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;

const HOME = 0;
const AWAY = 1;
const TEAM_SIZE = 5;

/** Formation spots, as fractions of the pitch from the team's own goal line. */
const FORMATION = [
  { role: 'gk', fx: 0.04, fy: 0.5 },
  { role: 'df', fx: 0.26, fy: 0.26 },
  { role: 'df', fx: 0.26, fy: 0.74 },
  { role: 'mf', fx: 0.5, fy: 0.38 },
  { role: 'fw', fx: 0.62, fy: 0.62 },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a team's goal is: home defends the left line, away the right one. */
function goalX(team) {
  return team === HOME ? PITCH.x : PITCH.x + PITCH.width;
}

function goalCentreY() {
  return PITCH.y + PITCH.height / 2;
}

/** The spot a player stands at when the team is set: formation, mirrored for the away team. */
function formationSpot(team, index) {
  const spot = FORMATION[index];
  const fx = team === HOME ? spot.fx : 1 - spot.fx;
  return { x: PITCH.x + fx * PITCH.width, y: PITCH.y + spot.fy * PITCH.height };
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < TEAM_SIZE; index += 1) {
      const spot = formationSpot(team, index);
      players.push({
        team, role: FORMATION[index].role, num: index + 1,
        x: spot.x, y: spot.y, vx: 0, vy: 0, hx: spot.x, hy: spot.y,
        fx: team === HOME ? 1 : -1, fy: 0,
        stamina: STAMINA.max, sprinting: false, kickCd: 0,
        lunge: 0, lungeX: 0, lungeY: 0, tackleCd: 0,
      });
    }
  }
  const ball = { x: 0, y: 0, vx: 0, vy: 0, owner: null, guard: 0, ownerGuard: 0 };
  const state = {
    players, ball,
    score: [0, 0],
    timeLeft: MATCH_SECONDS,
    elapsed: 0,
    phase: 'play',
    goalTimer: 0,
    goalTeam: -1,
    winner: -1,
    kickoffTeam: HOME,
    controlled: 4,
    shots: [0, 0],
    passes: [0, 0],
  };

  /** Put everyone back on their spots and give the ball to the kicking-off team. */
  function reset(kickoffTeam) {
    state.kickoffTeam = kickoffTeam;
    for (const player of players) {
      const spot = formationSpot(player.team, player.num - 1);
      player.x = spot.x; player.y = spot.y; player.vx = 0; player.vy = 0;
      player.hx = spot.x; player.hy = spot.y;
      player.fx = player.team === HOME ? 1 : -1; player.fy = 0;
      player.stamina = STAMINA.max; player.sprinting = false; player.kickCd = 0;
      player.lunge = 0; player.tackleCd = 0; player.humanTackle = false;
    }
    ball.x = PITCH.x + PITCH.width / 2;
    ball.y = goalCentreY();
    ball.vx = 0; ball.vy = 0;
    ball.owner = players[kickoffTeam * TEAM_SIZE + 4];
    ball.guard = 0.6;
    ball.ownerGuard = 0.6;
    state.phase = 'play';
    state.goalTimer = 0;
    state.goalTeam = -1;
    state.controlled = kickoffTeam === HOME ? kickoffTeam * TEAM_SIZE + 4
      : nearestHomeOutfielder();
  }

  function nearestHomeOutfielder() {
    let best = HOME * TEAM_SIZE + 1;
    let bestDist = Infinity;
    for (let index = 1; index < TEAM_SIZE; index += 1) {
      const player = players[HOME * TEAM_SIZE + index];
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestDist) { bestDist = d; best = HOME * TEAM_SIZE + index; }
    }
    return best;
  }

  function ownGoalX(player) {
    return goalX(player.team);
  }

  function attackGoalX(player) {
    return goalX(1 - player.team);
  }

  /** Move a player toward a target at up to `speed`, with acceleration and stamina. */
  function movePlayer(player, dt, tx, ty, wantSprint) {
    // A lunge overrides steering: a straight burst at the ball carrier.
    if (player.lunge > 0) {
      const speed = PLAYER.sprint * 1.35;
      player.vx = player.lungeX * speed;
      player.vy = player.lungeY * speed;
      player.fx = player.lungeX;
      player.fy = player.lungeY;
      player.x = clamp(player.x + player.vx * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
      player.y = clamp(player.y + player.vy * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
      player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
      if (player.kickCd > 0) player.kickCd -= dt;
      if (player.tackleCd > 0) player.tackleCd -= dt;
      player.lunge -= dt;
      return;
    }
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    const sprinting = wantSprint && player.stamina > STAMINA.minSprint && d > 4;
    const speed = sprinting ? PLAYER.sprint : PLAYER.walk;
    if (d > 4) {
      const wantVx = (dx / d) * speed;
      const wantVy = (dy / d) * speed;
      player.vx += clamp(wantVx - player.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
      player.vy += clamp(wantVy - player.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
      player.fx = dx / d;
      player.fy = dy / d;
    } else {
      player.vx *= Math.max(0, 1 - 8 * dt);
      player.vy *= Math.max(0, 1 - 8 * dt);
    }
    player.x = clamp(player.x + player.vx * dt, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
    player.y = clamp(player.y + player.vy * dt, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
    player.sprinting = sprinting;
    if (sprinting) player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
    else player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.recover * dt);
    if (player.kickCd > 0) player.kickCd -= dt;
    if (player.tackleCd > 0) player.tackleCd -= dt;
    if (player.lunge > 0) player.lunge -= dt;
  }

  /** A lunge at the ball carrier: a burst of speed that knocks the ball loose on contact. */
  function tackle(player, human) {
    if (player.tackleCd > 0 || ball.owner === player || ball.owner === null) return;
    const d = Math.max(1, dist(player.x, player.y, ball.x, ball.y));
    if (d > 130) return;
    player.lunge = 0.22;
    player.lungeX = (ball.x - player.x) / d;
    player.lungeY = (ball.y - player.y) / d;
    player.tackleCd = PLAYER.tackleCooldown;
    player.humanTackle = human;
  }

  /** While lunging, a tackler close to the ball knocks it loose. */
  function resolveLunges() {
    for (const player of players) {
      if (player.lunge <= 0 || ball.owner === null || ball.owner.team === player.team) continue;
      if (ball.ownerGuard > 0) continue;
      if (dist(player.x, player.y, ball.x, ball.y) < PLAYER.tackleRadius) {
        // A human tackle always connects; an AI one connects a little over half the time.
        if (player.humanTackle || random() < 0.6) {
          // The ball squirts away from the scrum, and the next owner gets a moment
          // to play it before anyone can tackle them again.
          ball.vx = player.lungeX * 380;
          ball.vy = player.lungeY * 380;
          ball.owner = null;
          ball.guard = 0.8;
        }
        player.lunge = 0;
      }
    }
  }

  /** The goal the player attacks, and how far the ball is from its centre. */
  function shotRange(player) {
    return dist(ball.x, ball.y, attackGoalX(player), goalCentreY());
  }

  /** A pass to the teammate the passer should pick: forward, open, and reachable. */
  function bestPassTarget(passer) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== passer.team || mate === passer || mate.role === 'gk') continue;
      const forward = (mate.x - passer.x) * (passer.team === HOME ? 1 : -1);
      let nearestFoe = Infinity;
      for (const foe of players) {
        if (foe.team === passer.team) continue;
        nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
      }
      const d = dist(passer.x, passer.y, mate.x, mate.y);
      const score = forward * 1.4 + Math.min(nearestFoe, 220) - d * 0.9;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    return best;
  }

  function kickPass(passer) {
    const target = bestPassTarget(passer);
    if (target === null) return false;
    const lead = 0.35;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const d = Math.max(1, dist(ball.x, ball.y, tx, ty));
    ball.vx = ((tx - ball.x) / d) * BALL.passSpeed;
    ball.vy = ((ty - ball.y) / d) * BALL.passSpeed;
    ball.owner = null;
    ball.guard = 0.25;
    passer.kickCd = 0.35;
    state.passes[passer.team] += 1;
    return true;
  }

  /** A shot at the goal the player attacks, aimed at `aimY` on the goal line. */
  function kickShoot(shooter, aimY) {
    const gx = attackGoalX(shooter);
    const gy = clamp(aimY, goalCentreY() - GOAL.mouth / 2 + 12, goalCentreY() + GOAL.mouth / 2 - 12);
    const d = Math.max(1, dist(ball.x, ball.y, gx, gy));
    const wobble = (random() - 0.5) * 26;
    ball.vx = ((gx - ball.x) / d) * BALL.shootSpeed;
    ball.vy = ((gy + wobble - ball.y) / d) * BALL.shootSpeed;
    ball.owner = null;
    ball.guard = 0.3;
    shooter.kickCd = 0.5;
    state.shots[shooter.team] += 1;
    return true;
  }

  /** Space (or a click) with the ball: shoot when in range, pass otherwise. */
  function kickContext(player, click) {
    if (player.kickCd > 0 || ball.owner !== player) return;
    if (click) {
      // Click toward the cursor: pass if a teammate is on that line, else shoot there.
      let mate = null;
      let mateDist = Infinity;
      for (const other of players) {
        if (other.team !== player.team || other === player || other.role === 'gk') continue;
        const along = (other.x - ball.x) * (click.x - ball.x) + (other.y - ball.y) * (click.y - ball.y);
        const clickDist = Math.max(1, dist(ball.x, ball.y, click.x, click.y));
        const perp = Math.abs((other.x - ball.x) * (click.y - ball.y) - (other.y - ball.y) * (click.x - ball.x)) / clickDist;
        if (along > 0 && perp < 70 && along / clickDist < 460 && along / clickDist < mateDist) {
          mate = other; mateDist = along / clickDist;
        }
      }
      if (mate !== null) {
        const d = Math.max(1, dist(ball.x, ball.y, mate.x, mate.y));
        ball.vx = ((mate.x - ball.x) / d) * BALL.passSpeed;
        ball.vy = ((mate.y - ball.y) / d) * BALL.passSpeed;
        ball.owner = null; ball.guard = 0.25; player.kickCd = 0.35;
        state.passes[player.team] += 1;
        return;
      }
      const d = Math.max(1, dist(ball.x, ball.y, click.x, click.y));
      const speed = BALL.shootSpeed * (shotRange(player) < 340 ? BALL.shootBoost : 1);
      ball.vx = ((click.x - ball.x) / d) * speed;
      ball.vy = ((click.y - ball.y) / d) * speed;
      ball.owner = null; ball.guard = 0.3; player.kickCd = 0.5;
      state.shots[player.team] += 1;
      return;
    }
    if (shotRange(player) < 340) kickShoot(player, goalCentreY() + (random() - 0.5) * GOAL.mouth * 0.5);
    else kickPass(player);
  }

  /** The nearest opponent to the ball, and how far away they are. */
  function nearestFoe(player) {
    let best = Infinity;
    for (const foe of players) {
      if (foe.team === player.team) continue;
      best = Math.min(best, dist(foe.x, foe.y, ball.x, ball.y));
    }
    return best;
  }

  /** One AI brain for a player the human is not controlling. */
  function aiMove(player, dt) {
    const gx = attackGoalX(player);
    const gy = goalCentreY();
    const hasBall = ball.owner === player;
    const myTeamHasBall = ball.owner !== null && ball.owner.team === player.team;

    if (player.role === 'gk') {
      // Track the ball along the goal line; rush out when it is close and coming in.
      const ballClose = dist(ball.x, ball.y, ownGoalX(player), ball.y) < 170;
      const tx = ballClose ? ball.x : ownGoalX(player) + (player.team === HOME ? 34 : -34);
      const ty = clamp(ball.y, goalCentreY() - GOAL.mouth / 2, goalCentreY() + GOAL.mouth / 2);
      movePlayer(player, dt, tx, ty, false);
      // A catch is followed by a quick distribution upfield, not a stroll.
      if (hasBall && ball.ownerGuard <= 0 && player.kickCd <= 0) kickPass(player);
      return;
    }

    if (hasBall) {
      // Dribble at the goal; shoot in range, pass when pressed.
      if (shotRange(player) < 320 && player.kickCd <= 0) {
        kickShoot(player, gy + (random() - 0.5) * GOAL.mouth * 0.6);
        movePlayer(player, dt, player.x + player.fx * 10, player.y + player.fy * 10, false);
        return;
      }
      if (nearestFoe(player) < 64 && player.kickCd <= 0) {
        kickPass(player);
        movePlayer(player, dt, player.x + player.fx * 10, player.y + player.fy * 10, false);
        return;
      }
      const wobble = Math.sin(state.elapsed * 1.7 + player.num * 2.1) * 46;
      movePlayer(player, dt, gx, clamp(gy + wobble, PITCH.y + 40, PITCH.y + PITCH.height - 40), true);
      return;
    }

    if (myTeamHasBall) {
      // Support: hold a spot upfield of the carrier, spread from teammates.
      const carrier = ball.owner;
      const dir = player.team === HOME ? 1 : -1;
      const tx = clamp(carrier.x + dir * 150 + (player.num - 2.5) * 60, PITCH.x + 60, PITCH.x + PITCH.width - 60);
      const ty = clamp(carrier.y + (player.num % 2 === 0 ? -130 : 130), PITCH.y + 50, PITCH.y + PITCH.height - 50);
      movePlayer(player, dt, tx, ty, false);
      return;
    }

    // Defending or chasing a loose ball: the nearest outfielder presses, the rest fall back.
    let nearest = null;
    let nearestD = Infinity;
    for (const mate of players) {
      if (mate.team !== player.team || mate.role === 'gk') continue;
      const d = dist(mate.x, mate.y, ball.x, ball.y);
      if (d < nearestD) { nearestD = d; nearest = mate; }
    }
    if (nearest === player) {
      // Close enough to the carrier: lunge in for the tackle.
      if (ball.owner !== null && dist(player.x, player.y, ball.x, ball.y) < 60) tackle(player, false);
      movePlayer(player, dt, ball.x, ball.y, true);
      return;
    }
    const shift = clamp((ball.x - (PITCH.x + PITCH.width / 2)) * 0.3, -140, 140);
    const tx = clamp(player.hx + shift, PITCH.x + 50, PITCH.x + PITCH.width - 50);
    const ty = clamp(player.hy + (ball.y - (PITCH.y + PITCH.height / 2)) * 0.25, PITCH.y + 40, PITCH.y + PITCH.height - 40);
    movePlayer(player, dt, tx, ty, false);
  }

  /** The autopilot that drives the human's player in demos and screenshot scenes. */
  function autopilot() {
    const me = players[state.controlled];
    const move = { x: 0, y: 0, sprint: false };
    let kick = null;
    if (ball.owner === me) {
      const gx = attackGoalX(me);
      const gy = goalCentreY();
      const d = dist(me.x, me.y, gx, gy);
      move.x = (gx - me.x) / Math.max(1, d);
      move.y = (gy - me.y) / Math.max(1, d);
      move.sprint = d > 200;
      if (d < 300) kick = 'action';
      else if (nearestFoe(me) < 58) kick = 'action';
    } else {
      const d = Math.max(1, dist(me.x, me.y, ball.x, ball.y));
      move.x = (ball.x - me.x) / d;
      move.y = (ball.y - me.y) / d;
      move.sprint = d > 120;
      if (ball.owner !== null && ball.owner.team !== me.team && d < 60) kick = 'action';
    }
    return { move, kick, click: null };
  }

  /** Keep players from standing on top of each other. */
  function separate() {
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
  }

  function endMatch() {
    state.phase = 'over';
    state.winner = state.score[HOME] === state.score[AWAY] ? -1
      : state.score[HOME] > state.score[AWAY] ? HOME : AWAY;
    return EVENT_OVER;
  }

  /**
   * One fixed step. `control` is { move: {x, y, sprint}, kick: 'action' | null,
   * click: {x, y} | null, autopilot: boolean }: the human's input, or the autopilot
   * when the title screen or a screenshot scene is running.
   */
  function step(dt, control) {
    let events = 0;
    state.elapsed += dt;
    if (ball.guard > 0) ball.guard -= dt;
    if (ball.ownerGuard > 0) ball.ownerGuard -= dt;

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      // The ball rolls on while the crowd cheers, but stays inside the net.
      ball.vx *= Math.max(0, 1 - BALL.friction * 2.5 * dt);
      ball.vy *= Math.max(0, 1 - BALL.friction * 2.5 * dt);
      ball.x = clamp(ball.x + ball.vx * dt, PITCH.x - GOAL.depth - BALL.radius, PITCH.x + PITCH.width + GOAL.depth + BALL.radius);
      ball.y = clamp(ball.y + ball.vy * dt, PITCH.y + BALL.radius, PITCH.y + PITCH.height - BALL.radius);
      for (const player of players) movePlayer(player, dt, player.hx, player.hy, false);
      if (state.goalTimer <= 0) {
        if (state.score[HOME] >= WIN_GOALS || state.score[AWAY] >= WIN_GOALS || state.timeLeft <= 0) {
          events |= endMatch();
        } else {
          reset(1 - state.goalTeam);
        }
      }
      return events;
    }
    if (state.phase === 'over') return events;

    // The clock runs only while the ball is live.
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      if (ball.owner === null) return endMatch();
      // Let a shot already in the air finish: the whistle waits for the ball to stop.
      if (Math.hypot(ball.vx, ball.vy) < 40) return endMatch();
    }

    const input = control.autopilot ? autopilot() : control;
    const me = players[state.controlled];

    // The human's player: Space with the ball kicks it; without the ball it tackles.
    if (input.kick === 'action') {
      if (ball.owner === me) kickContext(me, null);
      else tackle(me, true);
    } else if (ball.owner === me && input.click) {
      kickContext(me, input.click);
    }
    const speed = input.move.sprint ? PLAYER.sprint : PLAYER.walk;
    const tx = me.x + input.move.x * speed * 0.4;
    const ty = me.y + input.move.y * speed * 0.4;
    movePlayer(me, dt, tx, ty, input.move.sprint);
    for (const player of players) {
      if (player === me) continue;
      aiMove(player, dt);
    }
    separate();

    // The ball: dribbled while owned, free physics otherwise.
    if (ball.owner !== null) {
      const owner = ball.owner;
      const ox = owner.x + owner.fx * (PLAYER.radius + BALL.radius + 3);
      const oy = owner.y + owner.fy * (PLAYER.radius + BALL.radius + 3);
      ball.x = ox;
      ball.y = oy;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      resolveLunges();
    } else {
      ball.vx *= Math.max(0, 1 - BALL.friction * dt);
      ball.vy *= Math.max(0, 1 - BALL.friction * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const top = PITCH.y + BALL.radius;
      const bottom = PITCH.y + PITCH.height - BALL.radius;
      const left = PITCH.x + BALL.radius;
      const right = PITCH.x + PITCH.width - BALL.radius;
      const inMouth = ball.y > goalCentreY() - GOAL.mouth / 2 && ball.y < goalCentreY() + GOAL.mouth / 2;
      if (ball.y < top) { ball.y = top; ball.vy = Math.abs(ball.vy) * BALL.wallBounce; }
      if (ball.y > bottom) { ball.y = bottom; ball.vy = -Math.abs(ball.vy) * BALL.wallBounce; }
      if (ball.x < left) {
        if (inMouth) return goalScored(AWAY);
        ball.x = left; ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
      }
      if (ball.x > right) {
        if (inMouth) return goalScored(HOME);
        ball.x = right; ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
      }
      // A slow loose ball is trapped by the nearest player; a goalkeeper smothers
      // even a hard shot, and an outfielder can intercept a pass.
      if (ball.guard <= 0) {
        let best = null;
        let bestD = Infinity;
        const speed = Math.hypot(ball.vx, ball.vy);
        for (const player of players) {
          const d = dist(player.x, player.y, ball.x, ball.y);
          const reach = player.role === 'gk' ? PLAYER.radius + BALL.radius + 9 : PLAYER.controlRadius;
          if (d < reach && (speed < BALL.trapSpeed || player.role === 'gk') && d < bestD) {
            bestD = d; best = player;
          }
        }
        if (best !== null) {
          ball.owner = best;
          ball.guard = 0.4;
          // A fresh owner gets a moment to pass or dribble before a tackle can land.
          ball.ownerGuard = 0.9;
        }
      }
    }

    // Who the human controls: the ball carrier, or the nearest outfielder to the ball.
    if (ball.owner !== null && ball.owner.team === HOME && ball.owner.role !== 'gk') {
      state.controlled = players.indexOf(ball.owner);
    } else if (ball.owner === null || ball.owner.team === AWAY) {
      state.controlled = nearestHomeOutfielder();
    }
    return events;
  }

  function goalScored(team) {
    state.score[team] += 1;
    state.phase = 'goal';
    state.goalTimer = GOAL_CELEBRATION;
    state.goalTeam = team;
    ball.owner = null;
    return EVENT_GOAL;
  }

  /** A fresh match: the score, the stats and the clock start over, then kick off. */
  function newMatch() {
    state.score = [0, 0];
    state.shots = [0, 0];
    state.passes = [0, 0];
    state.timeLeft = MATCH_SECONDS;
    state.elapsed = 0;
    state.winner = -1;
    reset(HOME);
  }

  reset(HOME);
  return { state, reset, newMatch, step, autopilot, kickContext };
}
