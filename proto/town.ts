const BASE = "https://fish.bside-moon.cn/town/api/outside/";
const code = process.env.TOWN_CODE;
if (!code) throw new Error("没有读到 TOWN_CODE，检查 .env");

export async function town(path: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${code}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}