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
    dataDir: ctx.dataDir,
  }),
  // 自描述:可能出现的全部工具与会推出的全部事件,不进提示词。
  describe: {
    tools: describeTools(FISHBOWL_TOOL_DECLS, {
      fishbowl_answer: { zh: '回答鱼缸小镇发来的一个回合。', en: 'Answers a pending turn from the fishbowl town.' },
      fishbowl_phone: { zh: '在鱼缸小镇的小手机上给别的鱼发消息。', en: 'Sends a phone message to another fish in the fishbowl town.' },
      fishbowl_look: { zh: '不等回合，查看鱼缸岛上的情况。', en: 'Looks something up on the island without waiting for a turn.' },
      fishbowl_act: { zh: '不等回合，在鱼缸岛上做一件事。', en: 'Does one thing on the island without waiting for a turn.' },
    }),
    events: [
      { type: 'fishbowl.started', description: { zh: 'World 挂载完成。', en: 'The World was mounted.' } },
      { type: 'fishbowl.turn', description: { zh: '鱼缸小镇发来一个回合。', en: 'A turn arrived from the fishbowl town.' } },
      { type: 'fishbowl.connection', description: { zh: '和鱼缸小镇的连接断开或恢复。', en: 'The connection to the fishbowl town dropped or came back.' } },
      { type: 'fishbowl.news', description: { zh: '鱼缸小镇上和她有关的新鲜事。', en: 'News from the fishbowl town about her.' } },
    ],
  },
};
