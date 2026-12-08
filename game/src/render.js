// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. A striped pitch with marked lines and boxes, shirt-coloured players with numbers,
// a shadowed ball, and the scoreboard, stamina bar and panels. Text that holds a number is
// rebuilt only when the number changes, so a frame allocates nothing.
import { BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, STAMINA, TEAM } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const STRIPES = 12;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const clockLabel = cachedLabel('');
  const scoreLabel = cachedLabel('');
  const finalLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }
  function plainText(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** A canvas (CSS) point, as a point on the 1280x720 playfield. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function drawPitch() {
    const stripeW = PITCH.width / STRIPES;
    for (let i = 0; i < STRIPES; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + i * stripeW, PITCH.y, stripeW + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    // Boundary.
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    const cx = PITCH.x + PITCH.width / 2;
    const cy = PITCH.y + PITCH.height / 2;
    context.beginPath();
    context.moveTo(cx, PITCH.y);
    context.lineTo(cx, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(cx, cy, 78, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(cx, cy, 5, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(x0, x0 + dir * 150), cy - 150, 150, 300);
      context.strokeRect(Math.min(x0, x0 + dir * 62), cy - 92, 62, 184);
      context.beginPath();
      context.arc(x0 + dir * 104, cy, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Goals: a white frame and a net behind each mouth.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      const top = cy - GOAL.mouth / 2;
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.fillRect(Math.min(x0, x0 + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 4;
      context.strokeRect(Math.min(x0, x0 + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
      context.strokeStyle = PALETTE.lineFaint;
      context.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        const gx = x0 + dir * (GOAL.depth * i) / 4;
        context.beginPath(); context.moveTo(gx, top); context.lineTo(gx, top + GOAL.mouth); context.stroke();
      }
      for (let i = 1; i < 6; i += 1) {
        const gy = top + (GOAL.mouth * i) / 6;
        context.beginPath(); context.moveTo(Math.min(x0, x0 + dir * GOAL.depth), gy); context.lineTo(Math.max(x0, x0 + dir * GOAL.depth), gy); context.stroke();
      }
    }
  }

  function drawPlayers(state) {
    for (const player of state.players) {
      const team = TEAM[player.team];
      const isControlled = state.players.indexOf(player) === state.controlled;
      if (isControlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, PLAYER.radius + 7, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(player.x, player.y - PLAYER.radius - 16);
        context.lineTo(player.x - 6, player.y - PLAYER.radius - 26);
        context.lineTo(player.x + 6, player.y - PLAYER.radius - 26);
        context.closePath();
        context.fill();
      }
      // Shirt.
      context.fillStyle = team.shirt;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.stroke();
      // Facing tick.
      context.strokeStyle = team.trim;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(player.x, player.y);
      context.lineTo(player.x + player.fx * (PLAYER.radius + 4), player.y + player.fy * (PLAYER.radius + 4));
      context.stroke();
      // Number.
      text(String(player.num), player.x, player.y + 6, 17, '#ffffff', 'center');
      // Stamina bar under the controlled player.
      if (isControlled) {
        const w = 44;
        const ratio = player.stamina / STAMINA.max;
        context.fillStyle = 'rgba(0,0,0,0.45)';
        context.fillRect(player.x - w / 2, player.y + PLAYER.radius + 8, w, 6);
        context.fillStyle = ratio < 0.25 ? PALETTE.staminaLow : PALETTE.stamina;
        context.fillRect(player.x - w / 2, player.y + PLAYER.radius + 8, w * ratio, 6);
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    context.fillStyle = PALETTE.ballShadow;
    context.beginPath();
    context.ellipse(ball.x + 3, ball.y + 4, BALL.radius, BALL.radius * 0.7, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#333333';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#333333';
    context.beginPath();
    context.arc(ball.x, ball.y, 2.5, 0, Math.PI * 2);
    context.fill();
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function drawHud(state) {
    // Scoreboard bar.
    context.fillStyle = 'rgba(10,20,14,0.82)';
    context.fillRect(0, 0, FIELD.width, 52);
    const cx = FIELD.width / 2;
    text(TEAM[0].name, cx - 190, 36, 24, TEAM[0].trim, 'right');
    text(scoreLabel(`${state.score[0]}  -  ${state.score[1]}`), cx, 38, 30, PALETTE.text, 'center');
    text(TEAM[1].name, cx + 190, 36, 24, TEAM[1].trim, 'left');
    text(clockLabel(formatClock(state.timeLeft)), FIELD.width - 24, 36, 26, PALETTE.gold, 'right');
    plainText(`Shots ${state.shots[0]}:${state.shots[1]}`, 24, 36, 20, PALETTE.muted, 'left');
    // Stamina hint for the controlled player.
    const me = state.players[state.controlled];
    if (me) {
      plainText(`Stamina ${Math.round(me.stamina)}`, 24, FIELD.height - 18, 18, PALETTE.muted, 'left');
      plainText('Sprint: hold Shift', FIELD.width - 24, FIELD.height - 18, 18, PALETTE.muted, 'right');
    }
  }

  function drawGoalBanner(state) {
    const team = TEAM[state.goalTeam];
    context.fillStyle = 'rgba(10,20,14,0.55)';
    context.fillRect(0, FIELD.height / 2 - 70, FIELD.width, 140);
    text('GOAL!', FIELD.width / 2, FIELD.height / 2 + 8, 84, PALETTE.gold, 'center');
    plainText(`${team.name} score  •  ${state.score[0]} - ${state.score[1]}`, FIELD.width / 2, FIELD.height / 2 + 52, 24, PALETTE.text, 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 82, 52, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      plainText(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 24, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    '5-a-side soccer: beat the CPU in 2 minutes, first to 3 goals.',
    'Move with WASD or arrow keys. Hold Shift to sprint (drains stamina).',
    'Space: pass, or shoot when you are in range. No ball? Space tackles.',
    'Click: kick toward the cursor. You control the ringed player.',
    '',
  ];
  const PAUSED_LINES = ['The clock is stopped.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the pitch, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawPitch();
    drawPlayers(state);
    drawBall(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best === null ? '' : `Best result: ${best}`;
      drawPanel('KICKOFF CLASH', TITLE_LINES, 'Press Space or click to kick off');
      return;
    }
    drawHud(state);
    if (state.phase === 'goal') drawGoalBanner(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      const result = state.winner === -1 ? 'Draw!' : state.winner === 0 ? 'You win!' : 'CPU wins';
      OVER_LINES[0] = `Final score  ${state.score[0]} - ${state.score[1]}`;
      OVER_LINES[1] = `Shots ${state.shots[0]} - ${state.shots[1]}   Passes ${state.passes[0]} - ${state.passes[1]}`;
      OVER_LINES[2] = best === null ? '' : `Best result: ${best}`;
      drawPanel(result, OVER_LINES, 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
