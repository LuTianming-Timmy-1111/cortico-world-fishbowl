const BASE = "https://fish.bside-moon.cn/town/api/outside/";
const code = process.env.TOWN_CODE;
if (!code) throw new Error("没有读到 TOWN_CODE，检查 .env");

const res = await fetch(BASE + "settings", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${code}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ day_cap_cents: 100, social_day_cents: 0 }),
});
console.log("HTTP", res.status);
console.log(JSON.stringify(await res.json(), null, 2));