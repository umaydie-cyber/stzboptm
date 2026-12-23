# Card art workflow

When adding or updating a character card image, remove the five yellow rarity stars from the card face before using or publishing it. Check the final image visually while preserving the character, name, border, and other card details.


## 宝物词条加点

武器（宝物）第一词条达到 6 点后才能升级第二词条。优化、测评、推荐和导出满点构筑时，按宝物定义中的第一、第二词条顺序，只允许（11，1）或（6，6），禁止（1，11）。自定义脚本也须遵守，优先复用 `treasureEvaluationVariants()`。

## Testing scope

Do not add or run tests that exercise opening-mode (开荒) heroes or tactics, including land garrisons. Keep them out of automated fixtures, test battles, and CI test steps.

## 战斗状态的持续时间和冲突规则

以下是用户确认的模拟规则。新增或修正战法时按此核对。

- 战法描述中的“友军”只指除战法持有者自己以外的另外两名己方武将。选择目标或监听友军行动时均须排除本人。例如马岱自己的普攻、主动和追击都不能为“奉令护蜀”叠加增伤或减伤。
- 对持续指定回合的增伤、减伤、混乱、暴走、怯战、犹豫、燃烧、恐慌、妖术，以受影响武将的行动为到期界线。覆盖完指定回合后，在该武将下一次行动前、执行“行动前”效果之前移除。新回合已经开始但该武将尚未轮到时，旧效果仍有效。同一行动中并存的控制分别计时，混乱跳过行动也应消耗当次怯战和犹豫。
- 增减伤和控制效果仍在时，重复施加同类效果无效，即使新效果更强、持续更久或来自同一战法，也不覆盖、不续期、不延长。只拦截冲突的部分，保留战法的其他独立效果。增减伤按具体效果和来源战法类型区分，指挥、被动、主动可以并存，同类型的相同效果冲突。各类控制分别按状态判断。战报应明确显示冲突效果、原战法、被拦截的战法及本次施加无效。
- 例如，甲在乙第1回合行动前施加1回合混乱。乙第1回合跳过行动。第2回合甲若先于乙再次施加混乱，仍然无效。轮到乙时先解除旧混乱，此后才能重新施加。
- 燃烧、恐慌、妖术保留现有强度判定，允许更强效果覆盖。持续伤害的结算时点与状态到期分开处理。最后一跳不应提前开放重施，也不能因保留状态而多结算一次。明确允许叠加的效果、净化、仅限本回合的效果、按次数消耗等按各自规则处理。验证时覆盖目标已行动和未行动、到期前后重施及多种控制并存。
- 「战必断金」的怯战预备在前3回合各目标的“行动前”独立判定，先清理到期怯战，允许连续生效。尚未到期的怯战仍按冲突规则处理。
