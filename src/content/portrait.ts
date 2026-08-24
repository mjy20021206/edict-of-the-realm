// Character asset manifest.
// UI code consumes stable officer IDs; display names are only a lookup alias.

import { assetUrl } from '@/lib/assetUrl';

export const PORTRAIT_BASE = 'https://cdn.jsdelivr.net/gh/mjy20021206/tavern_resource/portraits/';

export interface CharacterAsset {
  assetId: string;
  name: string;
  portraitUrl: string;
  avatarUrl: string;
  portraitPosition: string;
  avatarPosition: string;
  /** Backward-compatible alias used by older portrait consumers. */
  focalPoint: string;
}

type AssetDefinition = {
  id: string;
  name: string;
  hasAvatar?: boolean;
  portraitPosition?: string;
  avatarPosition?: string;
};

const CHARACTER_ASSET_DEFINITIONS: readonly AssetDefinition[] = [
  { id: 'officer.bu-lian-shi', name: '步练师' },
  { id: 'officer.cao-cao', name: '曹操' },
  { id: 'officer.cao-chong', name: '曹冲' },
  { id: 'officer.cao-xiu', name: '曹休' },
  { id: 'officer.cao-zhen', name: '曹真' },
  { id: 'officer.chen-gong', name: '陈宫' },
  { id: 'officer.cheng-pu', name: '程普' },
  { id: 'officer.da-qiao', name: '大乔' },
  { id: 'officer.deng-ai', name: '邓艾' },
  { id: 'officer.diao-chan', name: '貂蝉' },
  { id: 'officer.ding-yuan', name: '丁原', hasAvatar: true, portraitPosition: '50% 16%', avatarPosition: '50% 18%' },
  { id: 'officer.dong-zhuo', name: '董卓', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.fa-zheng', name: '法正' },
  { id: 'officer.gan-ning', name: '甘宁' },
  { id: 'officer.gongsun-yuan', name: '公孙渊' },
  { id: 'officer.gongsun-zan', name: '公孙瓒', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.guan-yu', name: '关羽' },
  { id: 'officer.guojia', name: '郭嘉' },
  { id: 'officer.he-jin', name: '何进', hasAvatar: true, portraitPosition: '50% 16%', avatarPosition: '50% 18%' },
  { id: 'officer.huang-gai', name: '黄盖' },
  { id: 'officer.huang-zhong', name: '黄忠' },
  { id: 'officer.jia-xu', name: '贾诩' },
  { id: 'officer.jiang-wei', name: '姜维' },
  { id: 'officer.kan-ze', name: '阚泽' },
  { id: 'officer.le-jin', name: '乐进' },
  { id: 'officer.li-ru', name: '李儒' },
  { id: 'officer.liu-bei', name: '刘备' },
  { id: 'officer.liu-shan', name: '刘禅' },
  { id: 'officer.liu-yan', name: '刘焉', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.lu-su', name: '鲁肃' },
  { id: 'officer.lu-xun', name: '陆逊' },
  { id: 'officer.lu-bu', name: '吕布' },
  { id: 'officer.lu-meng', name: '吕蒙' },
  { id: 'officer.ma-chao', name: '马超' },
  { id: 'officer.ma-teng', name: '马腾', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.pang-de', name: '庞德' },
  { id: 'officer.shen-pei', name: '审配' },
  { id: 'officer.shi-xie', name: '士燮', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.si-ma-yi', name: '司马懿' },
  { id: 'officer.sun-ce', name: '孙策' },
  { id: 'officer.sun-jian', name: '孙坚', hasAvatar: true, avatarPosition: '50% 18%' },
  { id: 'officer.sun-quan', name: '孙权' },
  { id: 'officer.sun-shang-xiang', name: '孙尚香' },
  { id: 'officer.tai-shi-ci', name: '太史慈' },
  { id: 'officer.wang-yuan-ji', name: '王元姬' },
  { id: 'officer.wei-yan', name: '魏延' },
  { id: 'officer.wen-chou', name: '文丑' },
  { id: 'officer.wen-yang', name: '文鸯' },
  { id: 'officer.xia-hou-dun', name: '夏侯惇' },
  { id: 'officer.xia-hou-yuan', name: '夏侯渊' },
  { id: 'officer.xiao-qiao', name: '小乔' },
  { id: 'officer.xu-huang', name: '徐晃' },
  { id: 'officer.xu-shu', name: '徐庶' },
  { id: 'officer.xu-chu', name: '许褚' },
  { id: 'officer.xun-yu', name: '荀彧' },
  { id: 'officer.yan-liang', name: '颜良' },
  { id: 'officer.yuan-shao', name: '袁绍' },
  { id: 'officer.yuan-shu', name: '袁术' },
  { id: 'officer.zhang-bao', name: '张宝' },
  { id: 'officer.zhang-fei', name: '张飞' },
  { id: 'officer.zhang-he', name: '张郃' },
  { id: 'officer.zhang-hong', name: '张纮' },
  { id: 'officer.zhang-jiao', name: '张角', hasAvatar: true, portraitPosition: '50% 14%', avatarPosition: '50% 18%' },
  { id: 'officer.zhang-liao', name: '张辽' },
  { id: 'officer.zhang-zhao', name: '张昭' },
  { id: 'officer.zhao-yun', name: '赵云' },
  { id: 'officer.zhou-cang', name: '周仓' },
  { id: 'officer.zhou-tai', name: '周泰' },
  { id: 'officer.zhou-yu', name: '周瑜' },
  { id: 'officer.zhu-ge-ke', name: '诸葛恪' },
  { id: 'officer.zhu-ge-liang', name: '诸葛亮' },
  { id: 'officer.zhu-rong', name: '祝融' },
];

function createLocalAsset(definition: AssetDefinition): CharacterAsset {
  const portraitPosition = definition.portraitPosition ?? '50% 12%';
  const avatarPosition = definition.avatarPosition ?? (definition.hasAvatar ? '50% 18%' : portraitPosition);
  const root = assetUrl(`characters/${definition.id}`);
  return {
    assetId: definition.id,
    name: definition.name,
    portraitUrl: `${root}/portrait.png`,
    avatarUrl: definition.hasAvatar ? `${root}/avatar.png` : `${root}/portrait.png`,
    portraitPosition,
    avatarPosition,
    focalPoint: portraitPosition,
  };
}

const CHARACTER_ASSETS_BY_ID: Record<string, CharacterAsset> = Object.fromEntries(
  CHARACTER_ASSET_DEFINITIONS.map((definition) => [definition.id, createLocalAsset(definition)]),
);

const CHARACTER_ID_BY_NAME = new Map(
  CHARACTER_ASSET_DEFINITIONS.map((definition) => [definition.name, definition.id]),
);

// The source archive uses 张合 while the supplied art uses the historical 张郃 spelling.
const CHARACTER_ALIASES: Record<string, string> = { 张合: 'officer.zhang-he' };

function remoteAsset(name: string): CharacterAsset {
  const encodedName = encodeURIComponent(name);
  const url = `${PORTRAIT_BASE}${encodedName}.png`;
  return {
    assetId: `officer.name.${encodedName}`,
    name,
    portraitUrl: url,
    avatarUrl: url,
    portraitPosition: '50% 12%',
    avatarPosition: '50% 12%',
    focalPoint: '50% 12%',
  };
}

export function getCharacterAssetId(name: string): string {
  return CHARACTER_ALIASES[name] ?? CHARACTER_ID_BY_NAME.get(name) ?? remoteAsset(name).assetId;
}

export function getCharacterAsset(nameOrId: string): CharacterAsset {
  const byId = CHARACTER_ASSETS_BY_ID[nameOrId];
  if (byId) return byId;
  const assetId = getCharacterAssetId(nameOrId);
  return CHARACTER_ASSETS_BY_ID[assetId] ?? remoteAsset(nameOrId);
}

export function getCharacterAssetById(assetId: string): CharacterAsset | undefined {
  return CHARACTER_ASSETS_BY_ID[assetId];
}

export function portraitUrl(nameOrId: string): string {
  return getCharacterAsset(nameOrId).portraitUrl;
}

export function avatarUrl(nameOrId: string): string {
  return getCharacterAsset(nameOrId).avatarUrl;
}
