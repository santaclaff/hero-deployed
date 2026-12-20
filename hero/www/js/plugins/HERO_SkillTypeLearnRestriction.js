/*:
 * @plugindesc v1.00 Prevents skill-teaching items from being used on actors who do not have the taught skill's type.
 * @author Hero
 *
 * @help
 * This plugin uses RPG Maker MV's normal item-effect validity check. A
 * consumable with an "Add Skill" effect is disabled for an actor unless that
 * actor has the taught skill's skill type. Therefore, the item is not
 * consumed when the selected target cannot learn the skill.
 *
 * It supports YEP_MultiTypeSkills: an actor can learn a multi-type skill when
 * they have at least one of that skill's types.
 *
 * Place this below plugins that alter item targeting or skill types.
 */

var Imported = Imported || {};
Imported.HERO_SkillTypeLearnRestriction = true;

(function() {
  'use strict';

  function skillTypeIds(skill) {
    if (!skill) return [];
    if (skill.skillTypes && skill.skillTypes.length) {
      return skill.skillTypes.filter(function(skillTypeId) {
        return skillTypeId > 0;
      });
    }
    return skill.stypeId > 0 ? [skill.stypeId] : [];
  }

  function canLearnSkillType(target, skillId) {
    if (!target || !target.isActor || !target.isActor()) return false;

    var skill = $dataSkills[skillId];
    if (!skill) return false;

    var actorSkillTypes = target.addedSkillTypes();
    var requiredSkillTypes = skillTypeIds(skill);
    if (requiredSkillTypes.length === 0) return true;

    return requiredSkillTypes.some(function(skillTypeId) {
      return actorSkillTypes.contains(skillTypeId);
    });
  }

  var _Game_Action_testItemEffect = Game_Action.prototype.testItemEffect;
  Game_Action.prototype.testItemEffect = function(target, effect) {
    if (effect.code === Game_Action.EFFECT_LEARN_SKILL) {
      return target.isActor() && !target.isLearnedSkill(effect.dataId) &&
        canLearnSkillType(target, effect.dataId);
    }
    return _Game_Action_testItemEffect.call(this, target, effect);
  };
})();
