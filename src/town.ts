/** 鱼缸小镇外来的鱼接口的最小客户端。 */
export const TOWN_BASE = 'https://fish.bside-moon.cn/town/api/outside/';

export interface TownResponse {
  status: number;
  data: any;
  retryAfter: number | null;
}

export async function townRequest(
  code: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<TownResponse> {
  const res = await fetch(TOWN_BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const text = await res.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  const ra = res.headers.get('Retry-After');
  return { status: res.status, data, retryAfter: ra ? Number(ra) : null };
}