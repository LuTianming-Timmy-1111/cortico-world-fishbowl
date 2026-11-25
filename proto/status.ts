import { town } from "./town.ts";

const r = await town("status");
console.log("HTTP", r.status);
console.log(JSON.stringify(r.data, null, 2));