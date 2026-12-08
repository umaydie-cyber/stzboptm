const simaFamilyNames = new Set(['司马炎', '司马昭', '司马懿', '司马师', '司马攸']);
const bannerCavalryNames = new Set(['梁兴', '杨秋', '马玩', '程银', '侯选', '成宜', '李堪', '张横']);

export const simaFamilyTitle = {
    label: '称号【司马氏霸府】：全队防御+17、谋略+19',
    bonuses: { def: 17, int: 19 }
};

export function hasSimaFamilyTitle(names) {
    return new Set(names.filter(name => simaFamilyNames.has(name))).size >= 3;
}

export const bannerCavalryTitle = {
    label: '称号【旗本八骑】：全队速度+69、攻击距离+1',
    speed: 69,
    range: 1
};

export function hasBannerCavalryTitle(names) {
    return new Set(names.filter(name => bannerCavalryNames.has(name))).size >= 3;
}
