import { town } from "./town.ts";
const r = await town("phone");
console.log(JSON.stringify(r.data, null, 2).slice(0, 1500));
