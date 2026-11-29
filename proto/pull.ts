import { town } from "./town.ts";

const r = await town("agency", {});
console.log("HTTP", r.status, JSON.stringify(r.data));