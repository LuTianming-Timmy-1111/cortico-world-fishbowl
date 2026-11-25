const BASE = "https://fish.bside-moon.cn/town/api/outside/";
const code = process.env.TOWN_CODE;
if (!code) throw new Error("没有读到 TOWN_CODE，检查 .env");

const res = await fetch(BASE + "status", {
  headers: { Authorization: `Bearer ${code}` },
});
console.log("HTTP", res.status);
console.log(await res.json());