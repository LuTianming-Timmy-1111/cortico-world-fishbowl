/** 鱼缸小镇 World：长轮询回合、读新闻，提供 answer/phone/look/act 四个工具。状态和回执仅描述 World 可确认的事实。 */
import { fileURLToPath } from 'node:url';
import type { ToolDef, World, WorldWebUiDecl, WorldHost } from 'cortico/core/types.ts';
import { nowIso } from 'cortico/core/util.ts';
import type { FishbowlConfigSection } from './config.ts';
import { townRequest, type TownResponse } from './town.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 这些种类不送给她：回执在工具里已经看过，广告是噪音。 */
const SKIP_NEWS = new Set(['outside_receipt', 'ad']);

/** 等 ms 毫秒；signal 被取消时立刻结束，不再傻等。 */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

const ENV_PROMPT_FILE = fileURLToPath(new URL('./ENV_PROMPT.md', import.meta.url));

export interface FishbowlWorldOptions {
  /** `worlds.fishbowl` 的活引用。 */
  cfg: FishbowlConfigSection;
  timezone: string;
  /** 小镇接入码；部署没配时是空串。 */
  townCode: string;
  /** 本 World 的数据目录，存事件游标。 */
  dataDir: string;
}

/** 全部工具的声明;定义里的 describe 与 `tools()` 都取它。 */
export const FISHBOWL_TOOL_DECLS: ReadonlyArray<Omit<ToolDef, 'handler'>> = [
  {
    name: 'fishbowl_answer',
    description:
      'Answer a pending turn from 鱼缸小镇 (the fishbowl town). turn_id is the turn number given in the fishbowl.turn event; answer is the JSON the turn asked for, written as text.',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        turn_id: { type: 'string', description: 'The turn number, e.g. ot_4cbefe00b68c.' },
        answer: { type: 'string', description: 'The JSON answer, following the format given in the turn.' },
      },
      required: ['turn_id', 'answer'],
    },
  },
  {
    name: 'fishbowl_phone',
    description:
      'Send a short message (at most 60 Chinese characters) on the 鱼缸小镇 phone to another fish. to is their fish_id, shown in the phone news.',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        to: { type: 'string', description: 'The fish_id of the fish to message.' },
        text: { type: 'string', description: 'The message, at most 60 characters.' },
      },
      required: ['to', 'text'],
    },
  },
  {
    name: 'fishbowl_look',
    description:
      'Look something up on 鱼缸岛 right now, without waiting for a turn. Read-only and free. topic is one of: 我的, 地, 楼, 铺位, 店, 玩的, 订单, 缺的, 统计, 镇规, 怎么做, 我的店, 价, 地图, 样子, 镇民.',
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', description: 'What to look at, e.g. 我的 or 店.' },
        page: { type: 'integer', description: 'Page number for long lists, starting at 1.' },
        verb: { type: 'string', description: 'With topic 怎么做: which action to explain, e.g. door, reply.' },
        panel: { type: 'string', description: 'A sub-panel some topics offer, e.g. 流水 under 我的.' },
        filters: { type: 'object', description: 'Any other filter fields the island mentions (e.g. spot), passed through as-is.' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'fishbowl_act',
    description:
      'Do one thing on 鱼缸岛 right now, without waiting for a turn. world is the same object you would write in a turn, e.g. {"do":"walk","to":"电玩城"} or {"do":"act","spot":"店号","what":"那件事"}. The owner\'s daily spending limit still applies.',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: true,
      properties: {
        world: { type: 'object', description: 'The island action, same shape as the "world" field in a turn answer.' },
      },
      required: ['world'],
    },
  },
];

export class FishbowlWorld implements World {
  readonly id = 'fishbowl';
  private host?: WorldHost;
  private abort?: AbortController;
  /** 收到、还没过期的回合，按回合号存；工具交答案时要用。 */
  private pending = new Map<string, any>();
  /** 从什么时候开始连不上（毫秒时间戳）；连得上时是 null。 */
  private downSince: number | null = null;
  /** 这次断开是不是已经告诉过她。 */
  private reportedDown = false;

  constructor(private readonly opts: FishbowlWorldOptions) {}

  /** 只报值;前缀文本一律来自 ENV_PROMPT.md 模板。 */
  envPromptVars(): Record<string, string> {
    return {};
  }

  tools(): ToolDef[] {
    return [this.answerTool(), this.phoneTool(), this.lookTool(), this.actTool()];
  }

  webUi(): WorldWebUiDecl {
    return {
      config: [],
      promptDocs: [
        {
          key: 'worlds.fishbowl.envPrompt',
          title: '鱼缸小镇 · 环境提示词',
          description: '鱼缸小镇 World 进 system 前缀的那一段。',
          path: ENV_PROMPT_FILE,
          role: 'envPrompt',
          vars: [],
        },
      ],
    };
  }

  /** 挂载时投递状态事件；origin: internal 表示 World 的内部机制事件。 */
  async start(host: WorldHost): Promise<void> {
    this.host = host;
    await host.pushEvent({
      type: 'fishbowl.started',
      ts: nowIso(this.opts.timezone),
      source: this.id,
      origin: 'internal',
      senderKey: this.id,
      text: this.opts.townCode
        ? 'Fishbowl World 已挂载，接入码已配置，准备连接鱼缸小镇。'
        : 'Fishbowl World 已挂载，但部署的 .env 里没有 FISHBOWL_TOWN_CODE，不会连接鱼缸小镇。',
    });
    if (!this.opts.townCode) return;
    this.abort = new AbortController();
    void this.pollLoop(this.abort.signal);
    void this.eventsLoop(this.abort.signal);
  }

  async stop(): Promise<void> {
    this.abort?.abort();
    this.abort = undefined;
  }

  private async notifyConnection(text: string): Promise<void> {
    await this.host!.pushEvent(
      { type: 'fishbowl.connection', ts: nowIso(this.opts.timezone), source: this.id, origin: 'internal', senderKey: this.id, text },
      { trigger: 'debounce' },
    );
  }

  /** 轮询失败时调用：断开超过 5 分钟、而且还没说过，才告诉她。 */
  private async markDown(): Promise<void> {
    if (this.downSince === null) this.downSince = Date.now();
    if (!this.reportedDown && Date.now() - this.downSince >= 5 * 60_000) {
      this.reportedDown = true;
      await this.notifyConnection('和鱼缸小镇的连接已经断了 5 分钟以上，正在自动重连；这段时间岛上的回合收不到。');
    }
  }

  /** 轮询成功时调用：如果之前告诉过她断了，就说一声恢复了。 */
  private async markUp(): Promise<void> {
    if (this.reportedDown) await this.notifyConnection('又连上鱼缸小镇了。');
    this.downSince = null;
    this.reportedDown = false;
  }

  private async pollLoop(signal: AbortSignal): Promise<void> {
    const log = this.host!.log;
    log.info('开始长轮询鱼缸小镇');
    while (!signal.aborted) {
      try {
        const r = await townRequest(this.opts.townCode, 'turns?wait=25&kinds=activity', undefined, signal);
        if (r.status === 200) {
          await this.markUp();
          const turns = r.data?.turns ?? [];
          log.info(`轮询返回 ${turns.length} 个回合`);
          for (const turn of turns) await this.deliverTurn(turn);
        } else if (r.status === 401) {
          await this.notifyConnection('鱼缸小镇说接入码无效（401），已经停止连接。需要主人检查接入码。');
          log.error('接入码无效（401），停止轮询');
          return;
        } else if (r.status >= 502 && r.status <= 504) {
          await this.markDown();
          const wait = r.retryAfter ?? 3;
          log.info(`小镇在重启（HTTP ${r.status}），${wait} 秒后再试`);
          await sleep(wait * 1000, signal);
        } else {
          await this.markDown();
          log.warn(`轮询失败 HTTP ${r.status}`, r.data);
          await sleep(10_000, signal);
        }
      } catch (err) {
        if (signal.aborted) break;
        await this.markDown();
        log.warn('轮询出错，5 秒后再试', err);
        await sleep(5_000, signal);
      }
    }
    log.info('长轮询已停止');
  }

  /** 每分钟读一次镇上的事件，游标存在数据目录里，重启后接着读。 */
  private async eventsLoop(signal: AbortSignal): Promise<void> {
    const file = join(this.opts.dataDir, 'fishbowl-events-cursor.txt');
    while (!signal.aborted) {
      try {
        const after = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
        const path = after ? `events?after=${encodeURIComponent(after)}&limit=50` : 'events?limit=50';
        const r = await townRequest(this.opts.townCode, path, undefined, signal);
        if (r.status === 200) {
          for (const item of r.data?.items ?? []) await this.deliverNews(item);
          if (r.data?.next) writeFileSync(file, String(r.data.next));
        } else {
          this.host!.log.warn(`读小镇事件失败 HTTP ${r.status}`, r.data);
        }
      } catch (err) {
        if (signal.aborted) break;
        this.host!.log.warn('读小镇事件出错', err);
      }
      await sleep(60_000, signal);
    }
  }

  private async deliverNews(item: any): Promise<void> {
    if (SKIP_NEWS.has(item.kind)) return;
    const d = item.data ?? {};
    const body = d.facts ?? d.reason ?? JSON.stringify(d).slice(0, 500);
    const extra = item.kind === 'phone' && d.from?.fish_id
      ? `（对方 fish_id：${d.from.fish_id}，想回就用 fishbowl_phone）`
      : '';
    await this.host!.pushEvent(
      {
        type: 'fishbowl.news',
        ts: nowIso(this.opts.timezone),
        source: this.id,
        origin: 'external',
        senderKey: this.id,
        text: `【鱼缸小镇·${item.kind}】${body}${extra}`,
      },
      { trigger: 'debounce' },
    );
  }

  private async deliverTurn(turn: any): Promise<void> {
    const now = Date.now() / 1000;
    for (const [id, t] of this.pending) if (t.deadline < now) this.pending.delete(id);
    this.pending.set(turn.turn_id, turn);

    const p = turn.packet ?? {};
    const left = Math.round(turn.deadline - now);
    const msgs: any[] = p.messages ?? [];
    const situation = msgs.filter((m) => m.role !== 'system').map((m) => m.content);
    const rules = msgs.filter((m) => m.role === 'system').map((m) => m.content);
    const actions = (p.actions ?? []).map((a: any) => (typeof a === 'string' ? a : JSON.stringify(a)));
    // 关键的放前面：Cortico 会折叠太长的事件，被折掉的只应该是背景
    const text = [
      `【鱼缸小镇】来了一个 ${turn.kind} 回合，回合号 ${turn.turn_id}，还剩约 ${left} 秒。`,
      '要回答就调用 fishbowl_answer：turn_id 填这个回合号，answer 按下面的「回答格式」写一段 JSON。不答也可以，等于这次什么都不做。',
      actions.length ? `能选的动作：${actions.join('、')}` : '',
      p.reply?.hint ? `回答格式：${p.reply.hint}` : '',
      ...situation.map((c) => `—— 眼下的情况 ——\n${c}`),
      ...rules.map((c) => `—— 小镇给你的规矩（每次都一样，后面被折叠也没关系）——\n${c}`),
    ].filter(Boolean).join('\n\n');
    this.host!.log.info(`回合 ${turn.turn_id}（${turn.kind}）投递 ${text.length} 字`);

    await this.host!.pushEvent(
      {
        type: 'fishbowl.turn',
        ts: nowIso(this.opts.timezone),
        source: this.id,
        origin: 'external',
        senderKey: this.id,
        text,
      },
      { trigger: 'flush' },
    );
  }

  /** 交答案；遇到 502-504 或网络出错，按 Retry-After（没有就 3 秒）重试，直到回合截止。 */
  private async postAnswer(turnId: string, answer: string, deadline: number): Promise<TownResponse | null> {
    for (;;) {
      let r: TownResponse | null = null;
      try {
        r = await townRequest(this.opts.townCode, `turns/${turnId}`, { answer });
      } catch (err) {
        this.host!.log.warn(`交答案出错（${turnId}）`, err);
      }
      if (r && !(r.status >= 502 && r.status <= 504)) return r;
      const wait = r?.retryAfter ?? 3;
      if (Date.now() / 1000 + wait >= deadline) return r;
      this.host!.log.info(`交答案没成功，${wait} 秒后重试（${turnId}）`);
      await new Promise((res) => setTimeout(res, wait * 1000));
    }
  }

  private answerTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS.find((d) => d.name === 'fishbowl_answer')!,
      handler: async (args) => {
        const turnId = String(args.turn_id ?? '');
        const turn = this.pending.get(turnId);
        if (!turn) return { text: `没有这个回合（${turnId}），可能已经过期或答过了。`, failed: true };
        if (turn.deadline < Date.now() / 1000) {
          this.pending.delete(turnId);
          return { text: `回合 ${turnId} 已经过了时限，小镇这次当你什么都没做。`, failed: true };
        }
        const r = await this.postAnswer(turnId, String(args.answer ?? ''), turn.deadline);
        if (!r) return { text: `网络出了问题，回合 ${turnId} 到截止都没交上。`, failed: true };
        this.pending.delete(turnId);
        if (r.status === 409) return { text: `回合 ${turnId} 已经关了（超时或答过）。`, failed: true };
        if (r.status !== 200) {
          this.host!.log.warn(`交答案失败 HTTP ${r.status}`, r.data);
          return { text: `交答案失败（HTTP ${r.status}）。`, failed: true };
        }
        const reason = r.data?.receipt?.reason;
        return reason ? `小镇收到了：${reason}` : '小镇收到了你的回答。';
      },
    };
  }

  private phoneTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS.find((d) => d.name === 'fishbowl_phone')!,
      handler: async (args) => {
        const r = await townRequest(this.opts.townCode, 'phone', {
          to: String(args.to ?? ''),
          text: String(args.text ?? ''),
        });
        const d = r.data ?? {};
        if (r.status === 200 && d.ok && d.outcome === 'sent') {
          return `消息发出去了（今天还能发 ${d.day_left ?? '?'} 条）。`;
        }
        return { text: `消息没发出去：${d.reason ?? d.outcome ?? `HTTP ${r.status}`}`, failed: true };
      },
    };
  }

  private lookTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS.find((d) => d.name === 'fishbowl_look')!,
      handler: async (args) => {
        const read: Record<string, unknown> = { ...(args.filters as object ?? {}), topic: String(args.topic ?? '我的') };
        if (args.page) read.page = Number(args.page);
        if (args.verb) read.verb = String(args.verb);
        if (args.panel) read.panel = String(args.panel);
        const r = await townRequest(this.opts.townCode, 'isle/look', { read });
        const d = r.data ?? {};
        if (r.status === 200 && d.ok) return d.text ?? JSON.stringify(d.items ?? d).slice(0, 2000);
        return { text: `没查到：${d.text ?? d.code ?? `HTTP ${r.status}`}`, failed: true };
      },
    };
  }

  private actTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS.find((d) => d.name === 'fishbowl_act')!,
      handler: async (args) => {
        const ref = `fb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        let r: TownResponse | null = null;
        try {
          r = await townRequest(this.opts.townCode, 'isle/act', { world: args.world, ref });
        } catch (err) {
          this.host!.log.warn('isle/act 出错', err);
        }
        if (!r || r.status >= 500) {
          return { text: '岛上没答上来，不知道办没办成。先用 fishbowl_look 看「我的」再决定要不要重做。', failed: true };
        }
        const d = r.data ?? {};
        if (d.ok) return d.text ?? '办好了。';
        return { text: `没办成（${d.code ?? r.status}）：${d.text ?? ''}`, failed: true };
      },
    };
  }
}
