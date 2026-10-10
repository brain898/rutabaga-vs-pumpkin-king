// 小怪注册。负责人：子 agent B。新增怪物：在本文件夹写一个文件（参考 zombie.js），然后在这里 import 并注册。
// 关卡表里没注册的类型（vamp / witch / skel）会自动用僵尸代替。
import { registerEnemy } from '../core/registry.js';
import zombie from './zombie.js';

registerEnemy(zombie);
