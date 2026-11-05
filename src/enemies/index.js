// 小怪注册。负责人：子 agent B。新增怪物：在本文件夹写一个文件（参考 zombie.js），然后在这里 import 并注册。
import { registerEnemy } from '../core/registry.js';
import zombie from './zombie.js';
import vampire from './vampire.js';
import witch from './witch.js';
import skeleton from './skeleton.js';
import waxDrip from './wax-drip.js';
import candleMoth from './candle-moth.js';
import waxMiller from './wax-miller.js';

registerEnemy(zombie);
registerEnemy(vampire);
registerEnemy(witch);
registerEnemy(skeleton);
registerEnemy(waxDrip);
registerEnemy(candleMoth);
registerEnemy(waxMiller);
