import { answer, live } from '../../lib/server';
export function GET(req) { const q = (new URL(req.url).searchParams.get('q') || '').slice(0, 60); return answer(async () => q ? live.search(q) : []); }
