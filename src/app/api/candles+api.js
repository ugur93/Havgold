import { answer, live } from '../../lib/server';
export function GET(req) {
  const p = new URL(req.url).searchParams, sym = p.get('sym') || '';
  if (!/^[\w.\-=^&]{1,24}$/.test(sym)) return Response.json({ error: 'Bad symbol.' }, { status: 400 });
  return answer(() => live.candles(p.get('kind'), sym, Math.min(15, +p.get('years') || 5)));
}
