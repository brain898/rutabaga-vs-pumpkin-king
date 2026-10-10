// 武器注册。负责人：子 agent A。新增武器：在本文件夹写一个文件（参考 sword.js），然后在这里 import 并注册。
// 没注册的武器（bow / axe / hammer / staff）会自动用长剑的行为代替，手上显示它自己的图。
import { registerWeapon } from '../core/registry.js';
import sword from './sword.js';

registerWeapon(sword);
