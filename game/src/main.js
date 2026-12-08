// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the kick-off pattern. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_GOAL, EVENT_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_KICK, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
// Exposed for play-testing and debugging in the browser console; the game never reads it.
window.__world = world;
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.newMatch();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Blues versus Reds, two minutes, first to three.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = world.state.winner === -1 ? 'Draw'
      : world.state.winner === 0 ? 'You win' : 'CPU wins';
    const summary = `${result} ${world.state.score[0]} - ${world.state.score[1]}`;
    if (world.state.winner === 0) saveBest(summary);
    best = readBest();
    announce(`Full time. ${summary}.`);
  }

  function step(control) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { autopilot: true });
      return;
    }
    const events = world.step(STEP, control);
    if (events & EVENT_GOAL) {
      const team = world.state.goalTeam === 0 ? 'Blues' : 'Reds';
      announce(`Goal! ${team} score. ${world.state.score[0]} - ${world.state.score[1]}.`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    // One read of the one-shot presses per frame, shared by the screen logic and the kick.
    const actions = input.takeActions();
    let justStarted = false;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      justStarted = true;
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }

    const click = input.takeClick();
    const control = {
      move: input.move(),
      // A click aims the kick at the cursor; Space kicks in context (pass, or shoot in range).
      // A press that started the game does not also kick the ball.
      kick: justStarted ? null : (actions & ACTION_KICK && click === null ? 'action' : null),
      click: click === null ? null : renderer.toField(click.x, click.y),
      autopilot: false,
    };

    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        // The kick is a single press: only the first fixed step of the frame may use it.
        if (!first) { control.kick = null; control.click = null; }
        step(control);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kickoff Clash. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
