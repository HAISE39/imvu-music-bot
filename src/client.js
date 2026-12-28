import { Client } from '@imvu/client';

/**
 * Buat client IMVU baru.
 * Sesi login disimpan di ./cookies.json dan dipakai ulang saat bot restart,
 * jadi bot tidak perlu login berkali-kali (IMVU membatasi frekuensi login).
 */
export function createClient() {
  return new Client();
}

export async function loginClient({ username, password, twoFactorCode }) {
  const client = createClient();
  const options = twoFactorCode ? { twoFactorCode } : undefined;
  await client.login(username, password, options);
  return client;
}
