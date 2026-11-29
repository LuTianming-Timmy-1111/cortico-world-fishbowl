import { town } from "./town.ts";

const r = await town("settings", { day_cap_cents: 200, social_day_cents: 0 });
console.log("HTTP", r.status);
console.log(JSON.stringify(r.data, null, 2));