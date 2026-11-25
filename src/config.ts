import type { ConfigGroup } from 'cortico/core/types.ts';

/** config.json 的 worlds.fishbowl 段，默认禁用；bot 或部署可启用。 */
export interface FishbowlConfigSection {
  enabled: boolean;
  /** `fishbowl_echo` 回执的开头一句;热改。 */
  greeting: string;
}

export const FISHBOWL_DEFAULTS: FishbowlConfigSection = {
  enabled: false,
  greeting: 'Fishbowl says:',
};

/** 本 World 需要的密钥的环境变量名，值写在部署的 .env 里。 */
export const FISHBOWL_SECRETS = { townCode: 'FISHBOWL_TOWN_CODE' } as const;

/** World 配置的 JSON Schema 声明。 */
export const FISHBOWL_CONFIG_GROUP: ConfigGroup = {
  id: 'world:fishbowl',
  owner: 'world:fishbowl',
  schema: {
    type: 'object',
    title: 'Fishbowl',
    properties: {
      'worlds.fishbowl.greeting': {
        type: 'string',
        title: '回执开头',
        description: 'fishbowl_echo 回执的第一句。',
        'x-hot': true,
      },
    },
  },
};
