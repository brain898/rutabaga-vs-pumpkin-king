// 故事文本（大改造第一期）。游戏内文字全部英文。
// 主角 Swede：最后一盏芜菁甘蓝灯笼。每章救出一位被南瓜王关起来的老灯笼，救齐了才看得到真结局。
// portrait 是素材 key（第二期起伙伴有自己的立绘，tint 为 null）；tint 给借来的图换颜色顶替。
// scale：站在营地和笼子里时相对主角的身高（立绘都按画布撑满，矮个子要在这里缩回去）。

export const CAST = {
  swede: { name: 'Swede', portrait: 'hero', tint: null },
  neep: { name: 'Old Neep', portrait: 'neep', tint: null },
  mangel: { name: 'Mangel', portrait: 'mangel', tint: null },
  wick: { name: 'Little Wick', portrait: 'wick', tint: null, scale: 0.72 },
  warden: { name: 'The Harvest Warden', portrait: 'warden', tint: null },
  hexmother: { name: 'The Hexmother', portrait: 'hexmother', tint: null },
  waxmiller: { name: 'The Wax Miller', portrait: 'waxmiller', tint: null },
  king: { name: 'The Pumpkin King', portrait: 'boss_phase1', tint: null },
};

/** 章节开场字卡：每关第一间房之前放。image 是章节底图（第二期批次 3 的 chapter_1～4；Manor 用 chapter_4，chapter_3 留给第 4 章方案里插入的 The Candle Mill） */
export const CHAPTERS = [
  {
    numeral: 'I', title: 'The Rutabaga Field', image: 'chapter_1',
    lines: [
      'This is where the first lanterns grew.',
      "The Pumpkin King's harvesters still walk the rows,\nmaking sure nothing here ever glows again.",
    ],
  },
  {
    numeral: 'II', title: 'The Pumpkin Patch', image: 'chapter_2',
    lines: [
      'The pumpkins here grow fat on stolen light.',
      'Somewhere under the vines, a friend is still burning.',
    ],
  },
  {
    numeral: 'III', title: 'The Candle Mill', image: 'chapter_3',
    lines: [
      'Here the stolen light is boiled down into wax.',
      'Every candle on these racks was somebody, once.',
    ],
  },
  {
    numeral: 'IV', title: "The Pumpkin King's Manor", image: 'chapter_4',
    lines: [
      'Every candle in the manor once belonged to someone else.',
      'At the top of the stairs, the King is waiting.',
    ],
  },
];

/**
 * 救援房：每关一位。friend 是 CAST 的 key；passive 是救出后每局都生效的被动（存档），desc 显示在营地。
 * talk：打开笼子后的对话，[说话人, 台词]。
 */
export const RESCUES = [
  {
    friend: 'neep', passive: { hp: 10 }, desc: '+10 Max HP every night',
    talk: [
      ['neep', 'A rutabaga? Lit? I thought we were all ash and memory by now.'],
      ['swede', "Not yet. I'm taking the night back."],
      ['neep', "Hah! Then I'll keep a fire going in the cellar. Come home when you can."],
    ],
  },
  {
    friend: 'mangel', passive: { roomPumpkins: 1 }, desc: '+1 pumpkin per room cleared',
    talk: [
      ['mangel', "Oh! Oh! I was carved for the harvest festival and they just LEFT me here!"],
      ['swede', 'Come on. The cellar has room for one more light.'],
      ['mangel', "I'll trade with the pumpkins on the way. They never check their pockets."],
    ],
  },
  {
    friend: 'wick', passive: { lantern: 25 }, desc: 'Lantern charges 25% faster',
    talk: [
      ['wick', "I wasn't scared. I was just... waiting very bravely."],
      ['swede', 'You kept your flame alive in here. That is brave.'],
      ['wick', "Then take some of it! Go get the King for all of us!"],
    ],
  },
];

/** 守门 / Boss 登场对白。key = 关卡号 */
export const BOSS_TALK = {
  1: [
    ['warden', 'TURNIP. YOU ARE OUT OF YOUR ROW.'],
    ['swede', "Rutabaga. And this row was mine first."],
  ],
  2: [
    ['hexmother', 'Such a small flame, my dear. I could pinch it out with two fingers.'],
    ['swede', "You've had a hundred years of other people's light. Give it back."],
  ],
  3: [
    ['waxmiller', 'Hold still, little light. You will melt down into a lovely taper.'],
    ['swede', 'Every candle on those racks had a name. I came to read them out.'],
  ],
  4: [
    ['king', 'Well, well. A rutabaga. I thought I had swept the last of you into the compost.'],
    ['swede', "You took Halloween. I'm here for it."],
    ['king', 'Took it? They CHOSE me. Bigger. Brighter. Better. ...Or they did, once.'],
  ],
};

/** Boss 二阶段（南瓜王半血翻脸）时的一句话 */
export const KING_PHASE2 = [
  ['king', "No... NO. I will not be the one they forget!"],
];

/**
 * 刻字石：战斗房清完后，有时在角落出现一块发光的石头，按 E 读。每关按顺序出，一局读过的不再出。
 * 都是很久以前的灯笼刻下的话，拼起来是南瓜王的来历。
 */
export const LORE = [
  // 第 1 关
  'Carved in a child\'s hand: "Our lantern scared the bad spirits away. It was ugly and we loved it."',
  'Carved deep: "The new orange ones are easier to carve. Everyone is switching. Even Grandmother."',
  'Scratched over and over: "Nobody lit us this year."',
  // 第 2 关
  'Written in pumpkin seeds: "The first pumpkin lantern was afraid of the dark too."',
  'Burned into the wood: "He got the biggest candle. Then he wanted all the candles."',
  'A note pinned with a thorn: "Every year he checks the fields for anything brighter than him."',
  // 第 3 关（The Candle Mill，第二期批次 4 插入）
  'Stamped on a wax seal: "One lantern, rendered. One candle, delivered to His Majesty."',
  'Scratched inside a mould: "The wick remembers the flame it came from."',
  'Written on a delivery ledger: "The King asked for more again. The fields are almost dark."',
  // 第 4 关
  'A portrait, face scratched out: "His Majesty, the First Jack, in his first autumn."',
  'In gold leaf, cracked: "A king is only a lantern that is afraid of going out."',
  'Tiny letters, nearly gone: "If you are reading this, someone still remembers us."',
];

/** 结局字幕：rescued 救出几位。true 结局要三位都救出来 */
export const ENDINGS = {
  normal: {
    title: 'THE NIGHT IS YOURS',
    lines: [
      'The Pumpkin King falls, and his stolen candles scatter like fireflies.',
      'But many rutabaga lanterns are still dark, somewhere out in the fields.',
      'Maybe next Halloween, you will bring them all home.',
    ],
  },
  true: {
    title: 'TWO KINDS OF LIGHT',
    lines: [
      'The King does not shatter. He just sits down, very small, very tired.',
      '"I only wanted them to keep lighting me," he says.',
      'Old Neep, Mangel and Little Wick set their flames beside his.',
      'That Halloween, the windows of the village glowed orange and pale gold together.',
    ],
  },
};
