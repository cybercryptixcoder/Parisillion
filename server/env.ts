import type { JudgeEnv } from './judge';

export interface Env extends JudgeEnv {
  SEAL_KEY: string;
  DB?: D1Database;
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function visitorOf(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'local';
}

export async function readJson(request: Request, maxBytes = 8_000): Promise<any | null> {
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > max) return null;
  return s;
}
