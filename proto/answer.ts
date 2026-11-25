import { town } from "./town.ts";

const a = await town("agency", {});
console.log("请求决定回合：HTTP", a.status, JSON.stringify(a.data));

for (let i = 1; i <= 4; i++) {
  const r = await town("turns?wait=25");
  const turns = r.data.turns ?? [];
  console.log(new Date().toLocaleTimeString(), `第 ${i} 次轮询：${turns.length} 个回合`);

  let answered = false;
  for (const turn of turns) {
    console.log("收到", turn.kind, turn.turn_id);
    if (turn.kind !== "agency") continue;

    const answer = { action: "none", note: "原型测试", next_wake: 480 };
    const res = await town(`turns/${turn.turn_id}`, { answer });
    console.log("交答案：HTTP", res.status);
    console.log(JSON.stringify(res.data, null, 2));
    answered = true;
  }
  if (answered) break;
}