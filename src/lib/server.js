// Shared by the web version's API routes. Public data only: no keys and nothing about the person is kept here.
import createLive from '../core/live';
export const live = createLive({ env: { BLOCKSCOUT_KEY: process.env.BLOCKSCOUT_KEY, SOLANA_RPC: process.env.SOLANA_RPC } });
export async function answer(f) {
  try { return Response.json(await f(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (e) { const known = e instanceof live.Say; if (!known) console.error(e); return Response.json({ error: known ? e.message : 'Something went wrong on the server.' }, { status: known ? 502 : 500 }); }
}
