import { __HEROS__, regularHeroes } from './heros';
import { __SKILLS__, conflictsWithAwakening, hasAwakeningConflict, skillSupportsArmy, hasZhenjiCuifengConflict, canEquipZhenjiCuifengSkill } from './skills';
import { weightedEnvironmentScore } from './environmentScore';
import { createHeroConfig, HERO_ATTRIBUTES, heroAttributePoints } from '../heroPool';
import {
    DEFAULT_EVALUATION_METRIC, DEFAULT_OPENING_METRIC, combineOpeningScores,
    evaluationMetrics, lowerMetricIsBetter, weightedOpeningEvaluationScore
} from './statistics';
import { treasureSpecs, treasureEvaluationVariants } from './treasures';
import { armyEvaluationVariants } from './armyEvaluation';
import { ARMY_OPTIONS, effectiveArmy, withArmyChoice } from './armys';
import { keepEquippedSkillLevels } from './equippedSkillLevels';

function replaceHero(current, { skill, config, extraAttrsAlloc }) {
    const equipskill = current.equipskill.map(id => Number(id) === skill ? 0 : id);
    const { heroTrait, ...slot } = current;
    return {
        ...slot,
        ...config,
        extraAttrsAlloc,
        equipskill,
        ...(current.skillLevels && { skillLevels: keepEquippedSkillLevels(current, equipskill) })
    };
}

const attributeKeys = Object.keys(HERO_ATTRIBUTES);

function heroAllocationVariants(config) {
    const points = heroAttributePoints(config.level);
    return attributeKeys.map(attribute => ({
        allocation: { attribute, points },
        extraAttrsAlloc: Object.fromEntries(attributeKeys.map(key => [key, key === attribute ? points : 0]))
    }));
}

// 健卒不殆与本将的百战无怯、蛮王御众减伤冲突。只过滤推荐，保留原队测评和手动搭配。
const conflictsWithManwang = (innate, a, b) =>
    innate === 1367 && (a === 1069 || b === 1069);
const conflictsWithPassiveReduction = (innate, a, b) =>
    conflictsWithManwang(innate, a, b) ||
    (a === 1117 && b === 1069) || (a === 1069 && b === 1117);

const skillsById = new Map(__SKILLS__.map(skill => [skill.id, skill]));
const canKeepSkills = (hero, army, innate) => hero.equipskill.every(id =>
    !Number(id) || (Number(id) !== innate && skillSupportsArmy(skillsById.get(Number(id)), army)));

function evaluationSlots(build, evaluation, heroPool, { includeEmptyTreasures, preserveSkills }) {
    if (evaluation === 'treasure') {
        const variants = treasureEvaluationVariants();
        return build.heros.flatMap(({ id: heroId, treasure }, heroIndex) => {
            if (!Object.hasOwn(treasureSpecs, treasure?.id)) {
                return includeEmptyTreasures ? [{ heroId, heroIndex, treasure: null, candidates: variants }] : [];
            }
            const { first, second } = treasureSpecs[treasure.id];
            const candidates = variants.filter(candidate => candidate.id !== treasure.id ||
                candidate[first] !== Number(treasure[first]) ||
                candidate[second] !== Number(treasure[second]) ||
                candidate.forge !== treasure.forge ||
                candidate.forgeValue !== Number(treasure.forgeValue));
            return [{ heroId, heroIndex, treasure, candidates }];
        });
    }
    if (evaluation === 'army') {
        return build.heros.flatMap((hero, heroIndex) => {
            const heroId = Number(hero.id);
            const army = effectiveArmy(__HEROS__.find(item => item.id === heroId), hero);
            const options = ARMY_OPTIONS[army];
            if (!options) return [];
            const id = hero[options.typeKey] || 'basic';
            const traits = id === 'basic' ? [] : hero[options.traitsKey] || [];
            const troops = { id, traits };
            const candidates = armyEvaluationVariants(army, troops, heroId, hero.level)
                .filter(choice => !preserveSkills || canKeepSkills(hero, choice.army));
            return [{ heroId, heroIndex, army, troops, candidates }];
        });
    }

    const roster = new Set(build.heros.map(hero => Number(hero.id)));
    if (evaluation === 'hero') {
        const replacements = regularHeroes.filter(hero => !roster.has(hero.id) && heroPool[hero.id]?.enabled !== false)
            .flatMap(hero => {
                const { id, skill } = hero;
                const config = heroPool[id]?.config ?? createHeroConfig(id);
                const army = effectiveArmy(hero, config);
                return heroAllocationVariants(config).map(variant => ({ id, skill, config, army, ...variant }));
            });
        return build.heros.map((hero, heroIndex) => {
            const heroId = Number(hero.id);
            const currentAllocation = hero.extraAttrsAlloc;
            const ownVariants = heroAllocationVariants(hero)
                .filter(({ extraAttrsAlloc }) => attributeKeys.some(key => extraAttrsAlloc[key] !== Number(currentAllocation[key])))
                .map(variant => ({ id: heroId, ...variant }));
            const [first, second] = hero.equipskill.map(Number);
            const available = replacements.filter(candidate =>
                !conflictsWithManwang(candidate.skill, first, second) &&
                (!preserveSkills || canKeepSkills(hero, candidate.army, candidate.skill)));
            return { heroId, heroIndex, currentAllocation, candidates: [...available, ...ownVariants] };
        });
    }

    const usedSkills = new Set([
        ...__HEROS__.filter(hero => roster.has(hero.id)).map(hero => hero.skill),
        ...build.heros.flatMap(hero => hero.equipskill.map(Number))
    ]);
    const candidates = __SKILLS__.filter(skill => skill.study === true && !usedSkills.has(skill.id));
    return build.heros.flatMap((hero, heroIndex) => {
        const unit = __HEROS__.find(item => item.id === Number(hero.id));
        const army = effectiveArmy(unit, hero);
        const eligible = candidates.filter(skill => skillSupportsArmy(skill, army));
        return hero.equipskill.flatMap((skillId, slotIndex) => {
            if (!Number(skillId)) return [];
            return [{ heroId: hero.id, heroIndex, slotIndex, skillId,
                candidates: eligible.filter(skill =>
                    !conflictsWithAwakening(skill.id, hero.equipskill[1 - slotIndex]) &&
                    !conflictsWithPassiveReduction(unit?.skill, skill.id, Number(hero.equipskill[1 - slotIndex])) &&
                    canEquipZhenjiCuifengSkill(build, heroIndex, slotIndex, skill.id)) }];
        });
    });
}

export const MAX_EVALUATION_WORKERS = 16;
export const ENVIRONMENT_BATTLES = 500;
export const ATTRIBUTE_POINT_STEP = 10;
export const REPLACEMENT_EVALUATION_LABELS = { skill: '战法测评', hero: '武将测评', treasure: '宝物测评', army: '兵种测评' };
export const EVALUATION_LABELS = { opening: '开荒测评', ...REPLACEMENT_EVALUATION_LABELS };

function prepareMatchups(builds, opponents, battlesPerOpponent, ownCamp, completeBuild, collectHeroDeaths = false) {
    const opponentCount = opponents.length;
    const jobCount = builds.length * opponentCount;
    const total = jobCount * battlesPerOpponent;
    if (!opponentCount) throw new Error('请先添加至少一支环境队伍');
    if (builds.some(hasAwakeningConflict) || opponents.some(({ build }) => hasAwakeningConflict(build)))
        throw new Error('同一武将最多携带一个可觉醒战法（含普通版）');
    if (builds.some(hasZhenjiCuifengConflict) || opponents.some(({ build }) => hasZhenjiCuifengConflict(build)))
        throw new Error('同一队伍只能携带一个震极摧锋战法');
    if (!Number.isSafeInteger(total)) throw new Error('模拟总场数过大，请调低评测场数');

    const rowsByBuild = builds.map(() => []);
    const scoreRows = collectHeroDeaths ? weightedOpeningEvaluationScore : weightedEnvironmentScore;
    // 已测完的构筑只保存总分。其余构筑按对手合并完整批次和各线程最后一次上报的成绩。
    function partialSamples(snapshots) {
        const pending = new Map();
        rowsByBuild.forEach((rows, index) => {
            if (rows?.length) pending.set(index, rows.map(row => ({ ...row, count: battlesPerOpponent })));
        });
        for (const { index, count, snapshot } of snapshots) {
            const buildIndex = Math.floor(index / opponentCount);
            const opponentIndex = index % opponentCount;
            const rows = pending.get(buildIndex) ?? [];
            rows.push({ ...snapshot, count, opponentIndex, weight: opponents[opponentIndex].weight });
            pending.set(buildIndex, rows);
        }
        return [...pending].map(([index, rows]) => {
            rows.sort((a, b) => a.opponentIndex - b.opponentIndex);
            return {
                index, rows, count: rows.reduce((sum, row) => sum + row.count, 0),
                opponentCount: rows.length, metrics: scoreRows(rows)
            };
        });
    }
    return {
        jobCount,
        total,
        partialSamples,
        describeJob: index => opponents[index % opponentCount].name,
        job(index) {
            const candidate = builds[Math.floor(index / opponentCount)];
            const { build: opponent, city } = opponents[index % opponentCount];
            const config = ownCamp === 'red' ? { blue: opponent, red: candidate } : { blue: candidate, red: opponent };
            return { index, config, battlesPerOpponent, ownCamp, collectHeroDeaths, city };
        },
        record(index, row) {
            const buildIndex = Math.floor(index / opponentCount);
            const opponentIndex = index % opponentCount;
            const rows = rowsByBuild[buildIndex];
            rows.push({ opponentIndex, weight: opponents[opponentIndex].weight, ...row });
            if (rows.length === opponentCount) {
                rows.sort((a, b) => a.opponentIndex - b.opponentIndex);
                completeBuild(buildIndex, rows);
                rowsByBuild[buildIndex] = null;
            }
        }
    };
}

function skillPairCandidates(build, heroIndex, skillIds) {
    const current = build.heros[heroIndex];
    const hero = regularHeroes.find(item => item.id === Number(current?.id));
    if (!hero) throw new Error('请选择普通模式武将');
    const army = effectiveArmy(hero, current);
    const occupied = new Set(build.heros.flatMap((unit, index) => [
        __HEROS__.find(item => item.id === Number(unit.id))?.skill,
        ...(index === heroIndex ? [] : unit.equipskill.map(Number))
    ]));
    const available = new Set(__SKILLS__.filter(skill => skill.study === true &&
        !occupied.has(skill.id) && skillSupportsArmy(skill, army)).map(skill => skill.id));
    const eligible = [...new Set(skillIds)].filter(id => available.has(id));
    const pairs = [];
    for (let i = 0; i < eligible.length; i++) {
        for (let j = i + 1; j < eligible.length; j++) {
            if (conflictsWithAwakening(eligible[i], eligible[j])) continue;
            if (conflictsWithPassiveReduction(hero.skill, eligible[i], eligible[j])) continue;
            const equipskill = [eligible[i], eligible[j]];
            const heros = [...build.heros];
            heros[heroIndex] = { ...current, equipskill,
                ...(current.skillLevels && { skillLevels: keepEquippedSkillLevels(current, equipskill) }) };
            if (!hasZhenjiCuifengConflict({ heros })) pairs.push({ ...build, heros });
        }
    }
    return pairs;
}

export function prepareSkillPairEvaluation({ build, heroIndex, skillIds, opponents, battlesPerOpponent, ownCamp }) {
    if (!Number.isSafeInteger(battlesPerOpponent) || battlesPerOpponent < 1)
        throw new Error('测评场数必须是正整数');
    const pairs = skillPairCandidates(build, heroIndex, skillIds);
    if (!pairs.length) throw new Error('没有可用组合，请调整战法子集合');
    const current = build.heros[heroIndex].equipskill;
    const original = pairs.findIndex(pair => pair.heros[heroIndex].equipskill.every((id, i) => id === Number(current[i])));
    const builds = original < 0 ? [...pairs, build] : pairs;
    if (!opponents.length) throw new Error('请先添加至少一支环境队伍');
    const total = builds.length * opponents.length * battlesPerOpponent;
    if (!Number.isSafeInteger(total)) throw new Error('模拟总场数过大，请调低测评场数');
    return {
        pairCount: pairs.length, total,
        createPlan() {
            const scores = [];
            const plan = prepareMatchups(builds, opponents, battlesPerOpponent, ownCamp, (index, rows) => {
                scores[index] = weightedEnvironmentScore(rows);
            });
            const report = () => ({
                baseline: scores[original < 0 ? pairs.length : original],
                candidates: pairs.flatMap((build, index) => scores[index] ? [{ build, metrics: scores[index] }] : [])
            });
            return { ...plan, report, partialReport: snapshots => ({
                ...report(), samples: plan.partialSamples(snapshots).map(sample => ({ ...sample, build: builds[sample.index] }))
            }) };
        }
    };
}

export function rankSkillPairs(candidates, metric) {
    if (!Object.hasOwn(evaluationMetrics(false), metric)) throw new Error('测评指标无效');
    return candidates.filter(row => row.metrics[metric] != null)
        .sort((a, b) => b.metrics[metric] - a.metrics[metric]).slice(0, 10);
}

export function prepareEnvironmentComparison(builds, opponents, ownCamp, openingMode = false) {
    const scores = new Array(builds.length);
    const scoreRows = openingMode ? weightedOpeningEvaluationScore : weightedEnvironmentScore;
    const plan = prepareMatchups(builds, opponents, ENVIRONMENT_BATTLES, openingMode ? 'blue' : ownCamp, (index, rows) => {
        scores[index] = scoreRows(rows);
    }, openingMode);
    return { ...plan, report: () => scores, partialReport(snapshots) {
        const samples = plan.partialSamples(snapshots);
        scores.forEach((metrics, index) => samples.push({
            index, metrics, count: opponents.length * ENVIRONMENT_BATTLES, opponentCount: opponents.length, complete: true
        }));
        return { samples: samples.sort((a, b) => a.index - b.index) };
    } };
}

function prepareOpeningEvaluation(build, opponents, battlesPerOpponent) {
    let report;
    const completeBuild = (_index, results) => {
        const rows = results.map(({ opponentIndex, ...result }) => {
            const { id, name } = opponents[opponentIndex];
            return { id, name, ...result };
        });
        report = {
            battlesPerOpponent,
            city: opponents.every(opponent => opponent.city),
            heroes: build.heros.map(hero => hero.id),
            rows,
            overall: combineOpeningScores(rows, row => row.weight)
        };
    };
    const plan = prepareMatchups([build], opponents, battlesPerOpponent, 'blue', completeBuild, true);
    return { ...plan, report: () => report };
}

export function openingPointAllocationCount(points, step, current) {
    const blocks = Math.floor(points / step);
    const remainder = points % step;
    const values = attributeKeys.map(key => Number(current[key]));
    const currentIsCandidate = values.reduce((sum, value) => sum + value, 0) === points &&
        values.filter(value => value % step !== 0).length === Number(remainder > 0);
    const combinations = (blocks + 1) * (blocks + 2) * (blocks + 3) / 6;
    return combinations * (remainder ? attributeKeys.length : 1) + Number(!currentIsCandidate);
}

function openingPointAllocations(points, step) {
    const remainder = points % step;
    const fullBlocks = points - remainder;
    const allocations = [];
    for (let atk = 0; atk <= fullBlocks; atk += step) {
        for (let def = 0; def <= fullBlocks - atk; def += step) {
            for (let int = 0; int <= fullBlocks - atk - def; int += step) {
                const allocation = { atk, def, int, spd: fullBlocks - atk - def - int };
                if (remainder) {
                    for (const key of attributeKeys) {
                        allocations.push({ ...allocation, [key]: allocation[key] + remainder });
                    }
                } else {
                    allocations.push(allocation);
                }
            }
        }
    }
    return allocations;
}

export function prepareOpeningPointEvaluation({
    build, heroIndex, opponents, battlesPerOpponent, metric, step = ATTRIBUTE_POINT_STEP
}) {
    if (!Number.isSafeInteger(battlesPerOpponent) || battlesPerOpponent < 1)
        throw new Error('测评场数必须是正整数');
    if (!Object.hasOwn(evaluationMetrics(true), metric)) throw new Error('测评指标无效');

    const hero = build.heros[heroIndex];
    if (!hero || __HEROS__.find(item => item.id === Number(hero.id))?.landGuard)
        throw new Error('请选择一名可加点的武将');

    const current = hero.extraAttrsAlloc;
    const points = heroAttributePoints(hero.level);
    if (!Number.isSafeInteger(step) || step < 1 || step > points)
        throw new Error(`加点步长须为 1 至 ${points} 的整数`);
    const allocations = openingPointAllocations(points, step);
    const sameAsCurrent = points => attributeKeys.every(key => points[key] === Number(current[key]));
    const currentIsCandidate = allocations.some(sameAsCurrent);
    const variants = [current, ...allocations.filter(points => !sameAsCurrent(points))];
    const builds = [build, ...variants.slice(1).map(extraAttrsAlloc => ({
        ...build,
        heros: build.heros.map((item, index) => index === heroIndex ? { ...item, extraAttrsAlloc } : item)
    }))];

    const direction = lowerMetricIsBetter(metric) ? -1 : 1;
    const compare = (a, b) => direction * (b.score - a.score) || a.index - b.index;
    const overall = new Array(builds.length);
    const baselineRows = new Array(opponents.length);
    const bestRows = new Array(opponents.length);
    const plan = prepareMatchups(builds, opponents, battlesPerOpponent, 'blue', (index, rows) => {
        const points = variants[index];
        overall[index] = { index, points, score: weightedOpeningEvaluationScore(rows)[metric] };
        for (const row of rows) {
            const { opponentIndex } = row;
            const score = weightedOpeningEvaluationScore([row])[metric];
            const result = { index, points, score };
            if (index === 0) baselineRows[opponentIndex] = score;
            if ((index !== 0 || currentIsCandidate) &&
                (!bestRows[opponentIndex] || compare(result, bestRows[opponentIndex]) < 0)) {
                bestRows[opponentIndex] = result;
            }
        }
    }, true);

    return {
        ...plan,
        report: () => ({
            baseline: overall[0],
            ranking: overall.slice(currentIsCandidate ? 0 : 1).sort(compare),
            opponents: opponents.map(({ id, name, weight }, index) => ({
                id, name, weight,
                baseline: baselineRows[index],
                recommendation: bestRows[index]
            }))
        })
    };
}

export function prepareBuildEvaluation({
    name, build, opponents, excluded, evaluation, battlesPerOpponent,
    heroPool = {}, openingMode = false, includeEmptyTreasures = false, preserveSkills = false, referenceMetrics,
    metric = openingMode ? DEFAULT_OPENING_METRIC : DEFAULT_EVALUATION_METRIC, ownCamp = 'blue'
}) {
    if (!Number.isSafeInteger(battlesPerOpponent) || battlesPerOpponent < 1) {
        throw new Error('测评场数必须是正整数');
    }
    if (!evaluation) {
        const camp = openingMode ? 'blue' : ownCamp;
        let report;
        function summarize(results) {
            const rows = results.map(({ opponentIndex, ...row }) => {
                const { id, name } = opponents[opponentIndex];
                return { id, name, ...row };
            });
            return { name, excluded, ownCamp: camp, battlesPerOpponent, rows, overall: weightedEnvironmentScore(rows) };
        }
        const plan = prepareMatchups([build], opponents, battlesPerOpponent, camp, (_index, results) => {
            report = summarize(results);
        });
        return { ...plan, report: () => report, partialReport: snapshots =>
            report ?? summarize(plan.partialSamples(snapshots)[0].rows) };
    }
    if (evaluation === 'opening') return prepareOpeningEvaluation(build, opponents, battlesPerOpponent);
    if (!Object.hasOwn(evaluationMetrics(openingMode), metric)) throw new Error('评测指标无效');
    if (!opponents.length) throw new Error('请先添加至少一支环境队伍');

    const slots = evaluationSlots(build, evaluation, heroPool, { includeEmptyTreasures, preserveSkills });
    const isHeroEvaluation = evaluation === 'hero';
    const isTreasureEvaluation = evaluation === 'treasure';
    const isArmyEvaluation = evaluation === 'army';
    if (!slots.length) {
        const message = {
            treasure: '这套构筑没有装备宝物',
            army: '这套构筑没有可测评兵种的武将',
            skill: '请先为构筑配置至少一个可更换战法'
        };
        throw new Error(message[evaluation] || '当前阵容没有可测评的位置');
    }

    const variantCount = slots.reduce((count, slot) => count + slot.candidates.length, 0);
    const opponentCount = opponents.length;
    const jobCount = (1 + variantCount) * opponentCount;
    const total = jobCount * battlesPerOpponent;
    if (!Number.isSafeInteger(total)) throw new Error('模拟总场数过大，请调低评测场数');

    const builds = [build];
    const reportSlots = slots.map(({ candidates, ...slot }) => {
        const { heroIndex, slotIndex } = slot;
        const current = build.heros[heroIndex];
        const variants = candidates.map(candidate => {
            const { id } = candidate;
            const heros = [...build.heros];
            if (isTreasureEvaluation) {
                heros[heroIndex] = { ...current, treasure: candidate };
            } else if (isArmyEvaluation) {
                heros[heroIndex] = withArmyChoice(current, candidate);
            } else if (isHeroEvaluation) {
                heros[heroIndex] = id === slot.heroId
                    ? { ...current, extraAttrsAlloc: candidate.extraAttrsAlloc }
                    : replaceHero(current, candidate);
            } else {
                const equipskill = [...current.equipskill];
                equipskill[slotIndex] = id;
                heros[heroIndex] = {
                    ...current, equipskill,
                    ...(current.skillLevels && { skillLevels: keepEquippedSkillLevels(current, equipskill) })
                };
            }
            const buildIndex = builds.length;
            builds.push({ ...build, heros });
            return {
                buildIndex,
                id,
                ...(isHeroEvaluation && { allocation: candidate.allocation }),
                ...(isTreasureEvaluation && { treasure: candidate }),
                ...(isArmyEvaluation && { troops: candidate })
            };
        });
        return { ...slot, candidateCount: candidates.length, variants };
    });

    const scores = new Array(builds.length);
    const scoreRows = openingMode ? weightedOpeningEvaluationScore : weightedEnvironmentScore;
    // 研发同一次测评中各方案共享原队实测值。保留 builds 的下标供另存时取回实际测过的阵容。
    const offset = referenceMetrics && !openingMode && variantCount ? 1 : 0;
    if (offset) scores[0] = referenceMetrics;
    const plan = prepareMatchups(builds.slice(offset), opponents, battlesPerOpponent, openingMode ? 'blue' : ownCamp, (index, rows) => {
        scores[index + offset] = scoreRows(rows);
    }, openingMode);
    const direction = lowerMetricIsBetter(metric) ? -1 : 1;

    function report() {
        const baselineMetrics = scores[0];
        const baseline = baselineMetrics?.[metric] ?? null;
        let completed = 0;
        const results = reportSlots.map(({ variants, ...slot }) => {
            const replacements = [];
            let measured = 0;
            for (const candidate of variants) {
                const metrics = scores[candidate.buildIndex];
                if (!metrics) continue;
                measured++;
                const score = metrics[metric];
                if (baseline !== null && score !== null && direction * score > direction * baseline) {
                    replacements.push({ ...candidate, score, metrics });
                }
            }
            replacements.sort((a, b) => a.score === b.score
                ? (isTreasureEvaluation || isArmyEvaluation ? 0 : a.id - b.id)
                : direction * (b.score - a.score));
            completed += measured;
            return { ...slot, candidateCount: measured, replacements };
        });
        return {
            name, excluded, baseline, baselineMetrics, results, evaluation, battlesPerOpponent, metric, opponentCount, openingMode,
            candidateCount: completed
        };
    }

    function partialReport(snapshots) {
        const result = report();
        const samples = plan.partialSamples(snapshots).map(sample => ({ ...sample, index: sample.index + offset }));
        const fullSample = index => ({
            index, metrics: scores[index], complete: true, opponentCount, count: opponentCount * battlesPerOpponent
        });
        if (scores[0] && !offset) samples.unshift(fullSample(0));
        // 原队没有测完或暂无提升时，也展示已完整测过的最高分，避免误报“没有结果”。
        if (!result.results.some(slot => slot.replacements.length)) {
            let best;
            scores.forEach((metrics, index) => {
                if (index && metrics[metric] != null && (!best || direction * metrics[metric] > direction * scores[best][metric]))
                    best = index;
            });
            if (best) samples.push(fullSample(best));
        }
        const byIndex = new Map(samples.map(sample => [sample.index, sample]));
        for (const slot of reportSlots) {
            for (const option of slot.variants) {
                const sample = byIndex.get(option.buildIndex);
                if (sample) Object.assign(sample, { slot, option, build: builds[option.buildIndex] });
            }
        }
        return { ...result, samples, plannedCandidateCount: variantCount };
    }
    return { ...plan, report, partialReport, getBuild: index => builds[index] };
}
