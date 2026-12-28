import { registerPlay } from './play.js';
import { registerPick } from './pick.js';
import { registerPause } from './pause.js';
import { registerResume } from './resume.js';
import { registerSkip } from './skip.js';
import { registerStop } from './stop.js';
import { registerQueue } from './queue.js';
import { registerStations } from './stations.js';

export function registerCommands(bot, getController) {
  registerPlay(bot, getController);
  registerPick(bot, getController);
  registerPause(bot, getController);
  registerResume(bot, getController);
  registerSkip(bot, getController);
  registerStop(bot, getController);
  registerQueue(bot, getController);
  registerStations(bot);
}
