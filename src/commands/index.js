import { registerPlay } from './play.js';
import { registerSearch } from './search.js';
import { registerPick } from './pick.js';
import { registerPause } from './pause.js';
import { registerResume } from './resume.js';
import { registerSkip } from './skip.js';
import { registerPrevious } from './previous.js';
import { registerStop } from './stop.js';
import { registerNowPlaying } from './nowplaying.js';
import { registerQueue } from './queue.js';
import { registerRemove } from './remove.js';
import { registerClear } from './clear.js';
import { registerShuffle } from './shuffle.js';
import { registerStations } from './stations.js';
import { registerStream } from './stream.js';

export function registerCommands(bot, getController) {
  registerPlay(bot, getController);
  registerSearch(bot, getController);
  registerPick(bot, getController);
  registerPause(bot, getController);
  registerResume(bot, getController);
  registerSkip(bot, getController);
  registerPrevious(bot, getController);
  registerStop(bot, getController);
  registerNowPlaying(bot, getController);
  registerQueue(bot, getController);
  registerRemove(bot, getController);
  registerClear(bot, getController);
  registerShuffle(bot, getController);
  registerStations(bot);
  registerStream(bot);
}
