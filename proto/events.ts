import { town } from "./town.ts";

const r = await town("events?limit=50");
console.log("HTTP", r.status, "条数", r.data.items?.length, "next", r.data.next);
for (const it of r.data.items ?? []) {
  console.log("-----", it.kind, it.ts);
  console.log(JSON.stringify(it.data, null, 2).slice(0, 600));
}