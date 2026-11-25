import { town } from "./town.ts";

console.log(new Date().toLocaleTimeString(), "开始轮询……");
const r = await town("turns?wait=25");
console.log(new Date().toLocaleTimeString(), "HTTP", r.status);
console.log(JSON.stringify(r.data, null, 2));