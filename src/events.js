export function registerEvents(bot, { welcomeMessage = '', welcomeDelayMs = 3000 } = {}) {
  bot.on('roomJoin', (room) => {
    console.log(`Joined room "${room.name}" (${room.id}) - ${room.participants.size} present.`);
  });

  bot.on('roomRejoin', (room) => {
    console.log(`Rejoined room "${room.name}" (${room.id}).`);
  });

  bot.on('roomLeave', (room, reason) => {
    console.log(`Left room "${room.name}" (${room.id}): ${reason}.`);
  });

  bot.on('booted', (room, by) => {
    console.log(`Booted from "${room.name}" by ${by}.`);
  });

  bot.on('participantJoin', (participant, room) => {
    const id = participant.userId;
    const known = participant.user?.displayName || participant.user?.username;
    console.log(`+ ${known || id} joined ${room.name}`);
    if (!welcomeMessage) return;
    // Ditunda: user yang baru masuk belum menerima chat kalau sambutan dikirim saat itu juga.
    setTimeout(async () => {
      if (!room.participant(id)) return; // sudah keluar lagi
      try {
        const name = known || (await bot.client.users.fetch(id).catch(() => null))?.displayName || String(id);
        await room.say(welcomeMessage.replaceAll('{name}', name));
      } catch (error) {
        console.error('Welcome message failed:', error.message);
      }
    }, welcomeDelayMs);
  });

  bot.on('participantLeave', (event, room) => {
    console.log(`- ${event.userId} left ${room.name}`);
  });

  bot.on('denied', (ctx) => {
    console.log(`${ctx.author.username} may not run !${ctx.command} in ${ctx.source.name}.`);
  });

  bot.on('commandError', (error, ctx) => {
    console.error(`Command !${ctx.command} failed:`, error.message);
  });

  bot.on('error', (error, source) => {
    console.error(`Bot error${source ? ` in ${source.name}` : ''}:`, error.message);
  });
}
