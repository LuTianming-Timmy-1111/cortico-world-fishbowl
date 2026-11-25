/** World 示例：挂载事件、echo 工具与环境模板。状态和回执仅描述 World 可确认的事实。 */
import { fileURLToPath } from 'node:url';
import type { ToolDef, World, WorldWebUiDecl, WorldHost } from 'cortico/core/types.ts';
import { nowIso } from 'cortico/core/util.ts';
import { FISHBOWL_CONFIG_GROUP, type FishbowlConfigSection } from './config.ts';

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
  }

  async stop(): Promise<void> {}

  private echoTool(): ToolDef {
    return {
      ...FISHBOWL_TOOL_DECLS[0],
      handler: async (args) => `${this.opts.cfg.greeting} ${String(args.text ?? '')}`,
    };
  }
}
