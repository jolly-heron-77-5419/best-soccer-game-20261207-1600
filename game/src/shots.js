// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, with the autopilot driving the human's
// player, so the frame is what a short game really looks like and the same seed always gives
// the same frame.
import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 17;
const END_LIMIT_SECONDS = 200;

const AUTO = { autopilot: true };

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'end') {
    world.reset(0);
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, AUTO);
    return { screen: SCREEN_TITLE, best: 'You 2 - 1 CPU' };
  }
  if (name === 'play') {
    world.reset(0);
    for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) {
      if (world.step(STEP, AUTO) & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: null };
  }
  // End: a late match, 2-1 with seconds left, played out until the whistle.
  world.reset(0);
  world.state.score[0] = 2;
  world.state.score[1] = 1;
  world.state.timeLeft = 4;
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, AUTO) & EVENT_OVER) break;
  }
  return { screen: SCREEN_OVER, best: 'You 2 - 1 CPU' };
}
