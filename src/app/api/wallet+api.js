import { answer, live } from '../../lib/server';
export async function POST(req) { const b = await req.json().catch(() => ({})); return answer(() => live.wallet(String(b.address || '').trim().slice(0, 120))); }
