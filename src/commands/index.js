import { registerControls } from './controls.js';
import { registerInfo } from './info.js';
import { registerPick } from './pick.js';
import { registerPlay } from './play.js';
import { registerPlaylist } from './playlist.js';
import { registerSearch } from './search.js';
import { registerSocial } from './social.js';
import { registerStream } from './stream.js';

export function registerCommands(bot, getController, { roles, seats, motion, coop }) {
  registerInfo(bot, getController); // pertama: !help mencatat command yang didaftarkan sesudahnya
  registerPlay(bot, getController);
  registerSearch(bot);
  registerPick(bot, getController);
  registerPlaylist(bot, getController);
  registerControls(bot, getController);
  registerStream(bot);
  registerSocial(bot, { roles, seats, motion, coop });
}
