/** config.json 的 worlds.fishbowl 段，默认禁用；部署里启用。 */
export interface FishbowlConfigSection {
  enabled: boolean;
}

export const FISHBOWL_DEFAULTS: FishbowlConfigSection = {
  enabled: false,
};

/** 本 World 需要的密钥的环境变量名，值写在部署的 .env 里。 */
export const FISHBOWL_SECRETS = { townCode: 'FISHBOWL_TOWN_CODE' } as const;