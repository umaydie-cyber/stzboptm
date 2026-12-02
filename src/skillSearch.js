import { match } from 'pinyin-pro';

const PINYIN_OPTIONS = {
    precision: 'start',
    lastPrecision: 'start',
    continuous: false,
    insensitive: true,
    v: true,
};

export function filterSkillGroups(groups, query, isAvailable) {
    const keyword = query.normalize('NFKC').replace(/[\s'’-]+/g, '');

    return Object.entries(groups)
        .map(([type, skills]) => ({
            type,
            skills: skills.filter(skill => isAvailable(skill) &&
                (!keyword || match(skill.name, keyword, PINYIN_OPTIONS) !== null)),
        }))
        .filter(group => group.skills.length > 0);
}
