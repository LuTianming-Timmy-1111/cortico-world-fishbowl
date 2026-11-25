/** World 示例：挂载事件、echo 工具与环境模板。状态和回执仅描述 World 可确认的事实。 */
import { fileURLToPath } from 'node:url';
import type { ToolDef, World, WorldWebUiDecl, WorldHost } from 'cortico/core/types.ts';
import { nowIso } from 'cortico/core/util.ts';
import { FISHBOWL_CONFIG_GROUP, type FishbowlConfigSection } from './config.ts';
import { townRequest } from './town.ts';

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
}

/** 全部工具的声明;定义里的 describe 与 `tools()` 都取它。 */
export const FISHBOWL_TOOL_DECLS: ReadonlyArray<Omit<ToolDef, 'handler'>> = [
  {
    name: 'fishbowl_echo',
    description: 'Echo the given text back, prefixed with the configured greeting.',
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: 'Text to echo.' },
      },
      required: ['text'],
    },
  },
];

export class FishbowlWorld implements World {
  readonly id = 'fishbowl';
  private host?: WorldHost;
  private abort?: AbortController;

  constructor(private readonly opts: FishbowlWorldOptions) {}

  /** 只报值;前缀文本一律来自 ENV_PROMPT.md 模板。 */
  envPromptVars(): Record<string, string> {
    return { 'fishbowl.greeting': this.opts.cfg.greeting };
  }

  tools(): ToolDef[] {
    return [this.echoTool()];
  }

  webUi(): WorldWebUiDecl {
    return {
      config: [FISHBOWL_CONFIG_GROUP],
      promptDocs: [
        {
          key: 'worlds.fishbowl.envPrompt',
          title: 'Fishbowl · 环境提示词',
          description: '示例 World 进 system 前缀的那一段。',
          path: ENV_PROMPT_FILE,
          role: 'envPrompt',
          vars: [{ name: 'fishbowl.greeting', description: '配置里的回执开头,此刻的值。' }],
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
  }

  async stop(): Promise<void> {
    this.abort?.abort();
    this.abort = undefined;
  }

  private async pollLoop(signal: AbortSignal): Promise<void> {
    const log = this.host!.log;
    log.info('开始长轮询鱼缸小镇');
    while (!signal.aborted) {
      try {
        const r = await townRequest(this.opts.townCode, 'turns?wait=25', undefined, signal);
        if (r.status === 200) {
          const turns = r.data?.turns ?? [];
          log.info(`轮询返回 ${turns.length} 个回合`);
          for (const turn of turns) await this.deliverTurn(turn);
        } else if (r.status === 401) {
          log.error('接入码无效（401），停止轮询');
          return;
        } else if (r.status >= 502 && r.status <= 504) {
          const wait = r.retryAfter ?? 3;
          log.info(`小镇在重启（HTTP ${r.status}），${wait} 秒后再试`);
          await sleep(wait * 1000, signal);
        } else {
          log.warn(`轮询失败 HTTP ${r.status}`, r.data);
          await sleep(10_000, signal);
        }
      } catch (err) {
        if (signal.aborted) break;
        log.warn('轮询出错，5 秒后再试', err);
        await sleep(5_000, signal);
      }
    }
    log.info('长轮询已停止');
  }

  private async deliverTurn(turn: any): Promise<void> {
    const left = Math.round(turn.deadline - Date.now() / 1000);
    await this.host!.pushEvent(
      {
        type: 'fishbowl.turn',
        ts: nowIso(this.opts.timezone),
        source: this.id,
        origin: 'external',
        senderKey: this.id,
        text: `鱼缸小镇来了一个 ${turn.kind} 回合（${turn.turn_id}，还剩约 ${left} 秒）。扩展还在开发，这次先不用回答。`,
      },
      { trigger: 'debounce' },
    );
  }

  private echoTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS[0],
      handler: async (args) => `${this.opts.cfg.greeting} ${String(args.text ?? '')}`,
    };
  }
}
