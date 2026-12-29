import { card, userName } from '../view.js';

/**
 * Aksi ke seseorang: kata kerja, emoji, gerakan sendiri, dan nama aksi berdua di katalog IMVU.
 * Aksi berdua dipakai kalau tersedia: kedua avatar bergerak bersama dan IMVU yang mendekatkannya.
 * Kalau tidak, bot pindah ke sebelah orangnya lalu memakai gerakan sendiri.
 */
const ACTIONS = {
  hug: ['memeluk', '🤗', 'smile', ['Hug']],
  pat: ['mengelus kepala', '🫳', 'nod'],
  kiss: ['memberi ciuman jauh ke', '😘', 'smile', ['Blow Kiss', 'Cheek Kiss']],
  highfive: ['tos sama', '🙌', 'clap', ['Hi-5']],
  poke: ['mencolek', '👉', 'nod'],
  slap: ['menabok', '👋', 'kick', ['Slap']],
  bonk: ['menggetok kepala', '🔨', 'kick', ['Punch']],
};

/** Cari user dari username, nama tampilan, atau ID. Yang sedang di room didahulukan. */
export async function findUser(ctx, typed, { anywhere = false } = {}) {
  const wanted = typed.trim().replace(/^@/, '').trim().toLowerCase();
  if (!wanted) return null;
  for (const [id, participant] of ctx.source.participants) {
    const user = participant.user ?? (await participant.fetchUser().catch(() => null));
    const names = [String(id), user?.username, user?.displayName];
    if (names.some((name) => name?.trim().toLowerCase() === wanted)) return { id: String(id), name: user ? userName(user) : String(id) };
  }
  if (!anywhere || /\s/.test(wanted)) return null;
  try {
    const id = await ctx.bot.client.utils.id(wanted, true);
    const user = await ctx.bot.client.users.fetch(id);
    return user && { id: String(id), name: userName(user) };
  } catch {
    return null;
  }
}

export function registerSocial(bot, { roles, seats, motion, coop }) {
  const p = bot.prefix;

  bot.command(
    'here',
    { description: 'Bot takes your seat after you leave it', sources: ['room'], permission: 'owner', cooldown: 2000 },
    async (ctx) => {
      const result = await seats.takeOver(ctx.source, ctx.author.id);
      if (result === 'no-seat') return ctx.reply('📍 Posisi lu belum kebaca. Duduk dulu, terus ketik lagi');
      if (result === 'waiting') return ctx.reply('📍 Oke, bot nunggu tempat lu kosong. Begitu lu pindah, bot duduk di situ');
    }
  );

  for (const [name, [verb, emoji, move, pair = []]] of Object.entries(ACTIONS)) {
    bot.command(name, { description: `The bot does "${name}" to someone`, usage: '[username]', sources: ['room'], cooldown: 4000 }, async (ctx) => {
      // Tanpa nama berarti ke yang mengetik.
      const target = await findUser(ctx, ctx.argText.trim() || String(ctx.author.id));
      if (!target) return ctx.reply(`❌ ${ctx.argText.trim().slice(0, 40)} tidak ada di room`);
      const by = target.id === String(ctx.author.id) ? '' : ` (dari ${userName(ctx.author)})`;
      const line = `/me ${verb} @${target.name} ${emoji}${by}`;
      const together = target.id === String(ctx.bot.client.rest.cid) ? null : coop.find(pair);
      if (together) {
        motion.hold(ctx.source); // jangan sampai gerakan obrolan memotong pelukannya
        await coop.perform(ctx.source, target.id, together);
        return ctx.source.say(line);
      }
      await ctx.source.say(line);
      await motion.perform(ctx.source, null, move);
    });
  }

  bot.command(
    'gerak',
    { description: 'Play an avatar action in place', usage: 'action', sources: ['room'], permission: 'moderator', cooldown: 3000 },
    async (ctx) => {
      const word = ctx.argText.trim().toLowerCase();
      if (!word) return ctx.reply(`🕺 Usage: ${p}gerak nod. Coba: clap, nod, yay, smile, nope, breakdance, kick, sleep`);
      if (!(await motion.perform(ctx.source, null, word, { force: true }))) return ctx.reply('❌ Gerakan harus satu kata, atau pesannya gagal terkirim');
    }
  );

  bot.command(
    'setrole',
    { description: 'Set how the bot treats someone in chat', usage: 'username role', sources: ['room'], permission: 'moderator' },
    async (ctx) => {
      const [name = ''] = ctx.args;
      const role = ctx.argText.trim().slice(name.length).trim();
      if (!name || !role) return ctx.reply(`🏷 Usage: ${p}setrole username role`);
      const user = await findUser(ctx, name, { anywhere: true });
      if (!user) return ctx.reply(`❌ User ${name.slice(0, 40)} tidak ketemu. Pakai username IMVU, bukan nama tampilan`);
      if (!roles.set(user.id, user.name, role)) return ctx.reply('❌ Daftar role penuh');
      return ctx.reply(`🏷 ${user.name} sekarang: ${roles.get(user.id)}`);
    }
  );

  bot.command(
    'delrole',
    { description: 'Remove the role of a user', usage: 'username', sources: ['room'], permission: 'moderator' },
    async (ctx) => {
      if (!ctx.argText.trim()) return ctx.reply(`🏷 Usage: ${p}delrole username`);
      const user = await findUser(ctx, ctx.argText, { anywhere: true });
      return ctx.reply(user && roles.remove(user.id) ? `🗑 Role ${user.name} dihapus` : '❌ User itu tidak punya role');
    }
  );

  bot.command('roles', { description: 'Show who has a role', sources: ['room'], cooldown: 2000 }, (ctx) => {
    const list = roles.list();
    if (list.length === 0) return ctx.reply(`🏷 Belum ada role. Moderator: ${p}setrole username role`);
    const more = list.length > 10 ? `...dan ${list.length - 10} lagi` : '';
    return ctx.reply(card('🏷 ROLES', list.slice(0, 10).map(({ name, role }) => `• ${name}: ${role}`), more));
  });
}
