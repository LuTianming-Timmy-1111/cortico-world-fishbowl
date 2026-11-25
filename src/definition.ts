import { describeTools, type WorldDefinition } from 'cortico/world.ts';
import { FISHBOWL_DEFAULTS, FISHBOWL_SECRETS, type FishbowlConfigSection } from './config.ts';
import { FISHBOWL_TOOL_DECLS, FishbowlWorld } from './world.ts';

export const FISHBOWL: WorldDefinition<FishbowlConfigSection> = {
  id: 'fishbowl',
  label: 'Fishbowl',
  defaults: () => ({ ...FISHBOWL_DEFAULTS }),
  // `ctx.cfg` 是 `worlds.fishbowl` 的活引用:热改的键现读即生效。
  create: (ctx) => new FishbowlWorld({
    cfg: ctx.cfg,
    timezone: ctx.timezone,
    townCode: ctx.secret(FISHBOWL_SECRETS.townCode),
  }),
  // 自描述:可能出现的全部工具与会推出的全部事件,不进提示词。
  describe: {
    tools: describeTools(FISHBOWL_TOOL_DECLS, {
      fishbowl_echo: { zh: '把一段文字加上配置的开头一句原样返回。', en: 'Returns the given text prefixed with the configured greeting.' },
      fishbowl_answer: { zh: '回答鱼缸小镇发来的一个回合。', en: 'Answers a pending turn from the fishbowl town.' },
    }),
    events: [
      { type: 'fishbowl.started', description: { zh: 'World 挂载完成。', en: 'The World was mounted.' } },
      { type: 'fishbowl.turn', description: { zh: '鱼缸小镇发来一个回合。', en: 'A turn arrived from the fishbowl town.' } },
    ],
  },
};
