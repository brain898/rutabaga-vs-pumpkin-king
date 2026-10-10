// 还没拍板的规则（v2 第十节），按 10/10 主开发给的默认值先写，全部做成开关。
export const RULES = {
  startPumpkins: 0,        // 正式开局给几个南瓜（测试机重置给 10，那是测试用）
  startWeapon: 'sword',    // 开局固定长剑【定】
  maxWeaponSlots: 2,       // 最多带两把【定】
  settleTrigger: 'door',   // 清场后怎么打开结算：'door' 走进门触发 / 'auto' 清场后自动打开
  fullSlotsPolicy: 'ask',  // 两个武器栏都满时拿到新武器：'ask' 弹出「替换哪一把或放弃」
  axeThrowButton: 'right', // 斧头投掷键：'right' 鼠标右键
  rewardAfterBoss: false,  // Boss 房清完不选卡【B】
  exitRequiresClear: true, // 门只在清场后打开
};
