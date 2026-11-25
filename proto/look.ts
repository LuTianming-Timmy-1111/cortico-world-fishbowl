import { readFileSync } from "node:fs";
import { town } from "./town.ts";

const buf = readFileSync("D:/fsdownload/blue-fat-fish/look.png");
console.log("图片大小", Math.round(buf.length / 1024), "KB");
if (buf.length > 600 * 1024) throw new Error("超过 600KB，换一张小一点的");

const r = await town("look", {
  image_b64: buf.toString("base64"),
  look_note: "Q 版蓝发少女，长发从深蓝渐变到浅蓝，头两侧有白蓝色的鱼鳍，戴白色女仆头饰，穿黑白女仆装和白围裙，蓝色大眼睛，日系动漫画风",
});
console.log("HTTP", r.status);
console.log(JSON.stringify(r.data, null, 2));