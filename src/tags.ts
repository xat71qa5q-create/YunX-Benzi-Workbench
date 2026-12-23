export interface TagTone {
  bg: string;
  fg: string;
}

/** Pastel colours inspired by printed label stickers. */
export const TAG_TONES: TagTone[] = [
  { bg: '#f6b3d4', fg: '#58203c' },
  { bg: '#f4da82', fg: '#4d3a0b' },
  { bg: '#bfc7f4', fg: '#283462' },
  { bg: '#c5b4ee', fg: '#37265f' },
  { bg: '#a8ddea', fg: '#16434d' },
  { bg: '#bce6b7', fg: '#234821' },
  { bg: '#f3c6a5', fg: '#5a3418' },
  { bg: '#f3adb6', fg: '#5d2029' },
  { bg: '#d5d1ce', fg: '#44413e' },
  { bg: '#c5dfb3', fg: '#2c4718' },
  { bg: '#acd6f5', fg: '#173d5a' },
  { bg: '#e8c8f4', fg: '#4d2358' },
  { bg: '#f2e8a5', fg: '#53460f' },
  { bg: '#c6e5d3', fg: '#1f4b39' },
];

export function tagTone(tag: string): TagTone {
  if (tag === '无') return TAG_TONES[8];
  let hash = 0;
  for (let i = 0; i < tag.length; i += 1) hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  return TAG_TONES[hash % TAG_TONES.length];
}

/**
 * Built-in library: exactly the tags visible across the four reference
 * screenshots (127 unique values, in reading order). Anything else is a
 * custom tag added by the user.
 */
export const DEFAULT_TAGS: string[] = Array.from(new Set([
  '女性主导', '萝莉', '雌小鬼', '乱伦',
  '巨乳', '中出', '强奸', '贫乳', '触手', '束缚',
  '口交', '单女主', '乱交', '单男主', '系列作品', '超长发',
  '长筒袜', '兽耳', '女生制服', '魔法少女', '纯爱', '堕落',
  '蔚蓝档案', '乳头刺激', '性玩具', '透视', '项圈', '双马尾',
  '催眠', '魔物娘', '阿黑颜', '连续高潮', 'NTR',
  '口交颜', '伪娘', '迷药', '和服', '油', '股间性交', '舔肛',
  '病娇', '熟女', '隐蔽性交', '出汗', '爆肛', '排尿', '晒痕',
  '逆推', '美甲', '避孕套', '角', '人格排泄', '猎奇',
  '缩小', '流泪', '吊袜带', '坐脸', '体操服', '昆虫', '男同',
  '露出', '束缚伪装', '无', '性观念崩坏', '大叔',
  '洗脑', '遮眼布', '腹部变形', '颜射', '尾巴', '舔阴',
  '假小子', '出轨', '卖淫', '摄像', '要挟', '睡觉', '雌小鬼',
  '口塞', '超乳', '搞笑', '漏尿', '尿道插入', '穿孔',
  '腹部膨胀', '辣妹', '凌辱', 'SM', '乳头内陷', '正太',
  '女忍装', '足交', '后宫', '紧身衣裤', '乳头穿孔', '轮奸',
  '调教', '全彩', '阴蒂刺激', '受孕', '眼镜', '性转换', '自慰',
  '百合', '指法', '女性主导', '姐妹', '泳装', '破处',
  '故事线', '女仆装', '潮吹', '精灵', '肛交', '母乳', '连裤袜',
  '纯女性', '屈辱', '高潮禁止', '无插入', '淫纹', '全年龄',
  '露阴癖', '乳交', '黑皮', '光环', '怀孕', '巫女装', '扶她',
]));
