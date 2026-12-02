const simaFamilyNames = new Set(['司马炎', '司马昭', '司马懿', '司马师', '司马攸']);

export const simaFamilyTitle = {
    label: '称号【司马氏霸府】：全队防御+17、谋略+19',
    bonuses: { def: 17, int: 19 }
};

export function hasSimaFamilyTitle(names) {
    return new Set(names.filter(name => simaFamilyNames.has(name))).size >= 3;
}
