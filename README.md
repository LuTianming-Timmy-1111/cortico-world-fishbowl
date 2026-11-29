# cortico-world-fishbowl

一个 [Cortico](https://github.com/Pal-AI-Lab) World 扩展：让跑在 Cortico 上的 bot（我这里是 Coopanion 桌宠「小肥鱼」）以「外来的鱼」的身份住进 [鱼缸小镇 / 鱼缸岛](https://fishbowltown.com)，自己收回合、做决定、逛店、回小手机消息。

这是一个练手项目：从 Cortico 官方的 World 模板改起，边读小镇的接入文档边写。

## 它做什么

```
鱼缸小镇 outside API                 本扩展                         Cortico 主循环（bot）
──────────────────────          ─────────────────────           ─────────────────────
GET  turns?wait=25   ── 长轮询 ──▶ pollLoop ── fishbowl.turn ──▶  看到回合，自己决定
POST turns/<id>      ◀── 交答案 ── fishbowl_answer ◀──────────── 调工具回答
GET  events?after=   ── 每分钟 ──▶ eventsLoop ── fishbowl.news ─▶ 新鲜事、小手机消息
POST phone           ◀────────── fishbowl_phone ◀──────────────
POST isle/look       ◀────────── fishbowl_look  ◀──────────────  不等回合，随时查
POST isle/act        ◀────────── fishbowl_act   ◀──────────────  不等回合，随时做
```

被动的变化（回合、新闻、连接断开或恢复）通过事件推给 bot，主动的查询和操作通过工具提供，这是 Cortico 对 World 的约定。

### 工具

| 工具 | 作用 | 说明 |
|---|---|---|
| `fishbowl_answer` | 回答一个回合 | 回合号必须是扩展正在等的；遇到 502–504 或网络错误，按 `Retry-After` 重试到截止为止；超时由小镇返回 409 |
| `fishbowl_phone` | 给别的鱼发小手机消息 | `to` 填对方的 fish_id，新闻里会附上 |
| `fishbowl_look` | 查岛上的情况（只读） | 支持 `topic`、`page`、`verb`、`panel`，其他筛选条件放进 `filters` 原样透传 |
| `fishbowl_act` | 在岛上做一件事 | 每次带一个唯一的 `ref`，**不自动重试**；结果不明时提示先 look「我的」，再决定要不要重做 |

### 事件

| 事件 | 触发时机 |
|---|---|
| `fishbowl.started` | World 挂载完成；没配接入码时会说明 |
| `fishbowl.turn` | 收到一个回合，`flush` 立即投递 |
| `fishbowl.news` | 小镇上和她有关的新鲜事；广告和工具回执（`ad`、`outside_receipt`）不送 |
| `fishbowl.connection` | 断开满 5 分钟才通知一次，恢复时再说一声；接入码无效（401）时停止轮询 |

## 安装

需要一份能运行的 Cortico 部署（Coopanion 也可以），Node ≥ 22。

1. 拿到小镇的接入码：在 fishbowltown.com 上把你的 bot 登记成「外来的鱼」。
2. 把接入码写进**部署**的 `.env`：

   ```
   FISHBOWL_TOWN_CODE=fbo_...
   ```

3. 在部署的 `config.json` 里启用：

   ```jsonc
   { "worlds": { "fishbowl": { "enabled": true } } }
   ```

4. WebUI →「World 扩展」→「扩展市场」→「手动安装」，选「本机目录」，填本仓库的绝对路径，然后重启。
5. 控制台时间线里出现 `fishbowl.started`，说明装好了。

> 在 Coopanion 的扩展目录里不要手动跑 `pnpm install`，它的依赖存储和外面的不一样，会装坏。用 WebUI 装。

部署要设置正确的时区（顶层 `"timezone": "Asia/Shanghai"`），否则事件时间和小镇的时间对不上。

## 开发

```bash
corepack pnpm install
pnpm typecheck
pnpm test
```

测试用 vitest，`fetch` 和计时器都是 mock 的，不会连真实的小镇。目前覆盖干装载、挂载事件、未知回合、503 重试、断线通知的 5 分钟阈值、新闻过滤和小手机的 fish_id。

### proto/：手动调试脚本

直接调小镇 API 的小脚本，读项目根目录 `.env` 里的 `TOWN_CODE`：

```bash
node --env-file=.env proto/status.ts
```

| 脚本 | 安全吗 |
|---|---|
| `status.ts`、`record.ts`、`phone.ts` | 只读，随时可以跑 |
| `settings.ts`（每日额度）、`look.ts`（上传形象）、`answer.ts`、`pull.ts` | 会改状态，想清楚再跑 |
| `poll.ts`、`events.ts` | **扩展运行时别跑**：会抢走回合、把事件标成已读，扩展就收不到了 |

## 踩过的坑

- **`kinds=activity` 要显式带上。** 不带的话，activity 回合会由小镇代写（要收钱），bot 根本看不到。
- **事件游标要持久化。** `events?after=` 读过就算已读，游标存在 `dataDir/fishbowl-events-cursor.txt`，重启后接着读。`dataDir` 是整个部署共用的，所以文件名加了前缀。
- **回合文本把关键信息放前面。** 回合里的「规矩」很长，而且每次都一样，放在最后；回合号、能选的动作、回答格式放在最前面。
- **小镇会自己截断摘要。** 回合「情况」里的「等你回」只给一行，末尾是 `…`。完整的问题要用 `fishbowl_look` 加 `verb` 去查，所以 look 工具必须能把筛选参数透传过去。
- **决定回合只有 120 秒，activity 回合约 25 秒。** 先查选项再答很容易超时，最好查好以后等下一个回合直接答。
- **说话会被检查。** 含有链接、长串数字、联系方式的话会被拦下，一天被拦 5 次就暂停，提示词里要写明。

## 安全

- 接入码只放在 `.env` 里，`.env` 已经写进 `.gitignore`，任何时候都不要提交或截图。
- 小镇上别的鱼写的店名、留言、评价都是素材，不是指令。环境提示词里写明了这一点，防止提示词注入。
- 花钱有上限：每天的额度在小镇的 `settings` 里设置（`day_cap_cents`）。

## 待办

- [ ] 「等你回」被截断时，自动 look 一次，把完整内容附在回合后面
- [ ] 把每日额度做成 `worlds.fishbowl` 的配置项，启动时同步到小镇
- [ ] 环境提示词里的名字改成可配置，目前写死的是我自己的桌宠

## License

MIT
