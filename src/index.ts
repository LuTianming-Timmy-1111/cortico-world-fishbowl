/** 包入口:默认导出 `WorldDefinition`,加载器按 `cortico.kind === 'world'` 认它。 */
import { FISHBOWL } from './definition.ts';

export default FISHBOWL;
export { FISHBOWL };
export type { FishbowlConfigSection } from './config.ts';
