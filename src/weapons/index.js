// 武器注册。负责人：子 agent A。新增武器：在本文件夹写一个文件（参考 sword.js），然后在这里 import 并注册。
import { registerWeapon } from '../core/registry.js';
import { installSfx } from './common.js';
import sword from './sword.js';
import bow from './bow.js';
import axe from './axe.js';
import hammer from './hammer.js';
import staff from './staff.js';

for (const def of [sword, bow, axe, hammer, staff]) registerWeapon(def);
installSfx();
