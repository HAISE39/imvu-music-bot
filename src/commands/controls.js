import { shortTitle } from '../view.js';

/** Kontrol pemutaran untuk moderator. */
export function registerControls(bot, getController) {
  const control = (name, options, handler) =>
    bot.command(name, { permission: 'moderator', sources: ['room'], cooldown: 1000, ...options }, (ctx) =>
      ctx.reply(handler(getController(ctx.source), ctx))
    );

  control('pause', { description: 'Pause the music' }, (c) =>
    c.pause() ? '⏸ Paused. Use !resume to continue.' : 'ℹ Nothing is playing.'
  );
  control('resume', { description: 'Continue the paused song' }, (c) =>
    c.resume() ? `▶ Resumed: ${shortTitle(c.current.title)}` : 'ℹ Nothing is paused.'
  );
  control('skip', { description: 'Skip to the next song', aliases: ['s', 'next'], cooldown: 2000 }, (c) => {
    if (!c.current) return 'ℹ Nothing is playing.';
    const next = c.skip();
    return next ? `⏭ Skipped. Loading: ${shortTitle(next.title)}` : '⏭ Skipped. The queue is empty.';
  });
  control('previous', { description: 'Play the previous song again', aliases: ['prev'], cooldown: 2000 }, (c) => {
    const track = c.previous();
    return track ? `⏮ Loading: ${shortTitle(track.title)}` : 'ℹ No previous song.';
  });
  control('stop', { description: 'Stop the music and clear the queue', cooldown: 2000 }, (c) => {
    c.stop();
    return '⏹ Stopped and queue cleared. !play or !playlist on starts the music again.';
  });
  control('remove', { description: 'Remove a song from the queue', usage: 'queue number' }, (c, ctx) => {
    const position = Number.parseInt(ctx.argText.trim(), 10);
    const removed = c.queue.remove(position);
    return removed ? `🗑 Removed #${position}: ${shortTitle(removed.title)}` : '👉 Usage: !remove 1 (see !queue for the numbers)';
  });
  control('clear', { description: 'Clear the queue; the current song keeps playing' }, (c) => {
    const count = c.queue.clear();
    return count ? `🗑 Queue cleared (${count} song${count === 1 ? '' : 's'}).` : 'ℹ The queue is already empty.';
  });
  control('shuffle', { description: 'Shuffle the queue', aliases: ['shufflequeue'] }, (c) => {
    if (c.queue.size < 2) return 'ℹ Need at least 2 songs in the queue.';
    c.queue.shuffle();
    return '🔀 Queue shuffled.';
  });
}
