// 蜡烛蛾（第 4 章 The Candle Mill）：贴身撕咬沿用吸血鬼，数值见 config/monsters.js 的 moth（血少、更快），成群出现。
import { Vampire } from './vampire.js';

export class CandleMoth extends Vampire {
  constructor(scene, x, y, opts) { super(scene, x, y, opts, 'moth'); }
}

export default {
  id: 'moth',
  create: (scene, x, y, opts) => new CandleMoth(scene, x, y, opts),
};
