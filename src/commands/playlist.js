import { MAX_PLAYLIST } from '../music/playlist.js';
import { fetchYouTubePlaylist, youtubePlaylistId } from '../music/youtube.js';
import { playlistCard, shortTitle, userName } from '../view.js';
import { findSongs } from './shared.js';

const songs = (count) => `${count} song${count === 1 ? '' : 's'}`;

async function add(ctx, controller, input) {
  if (!input) return ctx.reply('➕ Usage: !playlist add song title, YouTube link or YouTube playlist link');
  const { playlist } = controller;
  if (playlist.size >= MAX_PLAYLIST) return ctx.reply(`❌ The playlist is full (${MAX_PLAYLIST} songs).`);

  const listId = youtubePlaylistId(input);
  let tracks;
  if (listId) {
    await ctx.reply('⏳ Reading the YouTube playlist...');
    tracks = await fetchYouTubePlaylist(listId, MAX_PLAYLIST);
    if (tracks.length === 0) return ctx.reply('❌ No songs found. The YouTube playlist must be public or unlisted.');
  } else {
    tracks = await findSongs(ctx, input, 1);
    if (!tracks) return;
  }

  const added = playlist.add(tracks, userName(ctx.author));
  controller.wakePlaylist();
  if (added === 0) return ctx.reply('ℹ Already in the playlist.');
  const what = added === 1 ? shortTitle(tracks[0].title) : songs(added);
  return ctx.reply(`✅ Added to playlist: ${what} • ${songs(playlist.size)} total`);
}

export function registerPlaylist(bot, getController) {
  bot.command(
    'playlist',
    {
      description: 'Songs that play when nobody requests one. Moderators: add, remove, shuffle, clear, on, off',
      usage: 'add song title',
      aliases: ['pl'],
      sources: ['room'],
      cooldown: 1000,
    },
    (ctx) => {
      const controller = getController(ctx.source);
      const { playlist } = controller;
      const [action = ''] = ctx.args;
      const rest = ctx.argText.trim().slice(action.length).trim();
      if (action === '' || /^\d+$/.test(action) || action.toLowerCase() === 'list') {
        return ctx.reply(playlistCard(playlist, /^\d+$/.test(action) ? action : rest));
      }
      if (ctx.role === 'everyone') return ctx.reply('❌ Only moderators can change the playlist.');

      switch (action.toLowerCase()) {
        case 'add':
          return add(ctx, controller, rest);
        case 'remove': {
          const removed = playlist.remove(Number.parseInt(rest, 10));
          return ctx.reply(removed ? `🗑 Removed from playlist: ${shortTitle(removed.title)}` : '👉 Usage: !playlist remove 1');
        }
        case 'clear':
          return ctx.reply(`🗑 Playlist cleared (${songs(playlist.clear())}).`);
        case 'shuffle':
          playlist.shuffle();
          return ctx.reply('🔀 Playlist shuffled.');
        case 'on':
          playlist.setEnabled(true);
          controller.held = false;
          controller.wakePlaylist();
          return ctx.reply('📻 Playlist ON. It plays when nobody requests a song.');
        case 'off':
          playlist.setEnabled(false);
          return ctx.reply('📻 Playlist OFF. A playlist song that is playing will finish first.');
        default:
          return ctx.reply('📻 Use: !playlist add, remove, shuffle, clear, on or off');
      }
    }
  );
}
