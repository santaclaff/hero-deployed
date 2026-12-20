/*:
 * @target MV
 * @plugindesc Adds a reusable <Target: Dead Foes> scope for skills and items.
 * @author HERO
 * @help
 * Add this to a skill or item note box:
 *
 *   <Target: Dead Foes>
 *
 * The action selects one dead opponent. Player actions show dead opponents in
 * the enemy selection window. Enemy AI can target dead opponents when its AI
 * conditions allow it (for example, Party Dead Members > 0).
 *
 * Place below YEP_BattleEngineCore, YEP_TargetCore,
 * YEP_X_SelectionControl, and YEP_BattleAICore.
 */

(function() {
    'use strict';

    var DEAD_FOES_SCOPE = 'DEAD FOES';
    var _DataManager_makeTargetTypes = DataManager.makeTargetTypes;
    DataManager.makeTargetTypes = function(obj, type) {
        if (/^DEAD FOES?$/i.test(String(type || '').trim())) {
            obj.scope = DEAD_FOES_SCOPE;
            return;
        }
        _DataManager_makeTargetTypes.call(this, obj, type);
    };

    Game_Action.prototype.isForDeadFoes = function() {
        return this.item() && this.item().scope === DEAD_FOES_SCOPE;
    };

    var _Game_Action_isForOpponent = Game_Action.prototype.isForOpponent;
    Game_Action.prototype.isForOpponent = function() {
        if (this.isForDeadFoes()) return true;
        return _Game_Action_isForOpponent.call(this);
    };

    var _Game_Action_isForOne = Game_Action.prototype.isForOne;
    Game_Action.prototype.isForOne = function() {
        if (this.isForDeadFoes()) return true;
        return _Game_Action_isForOne.call(this);
    };

    var _Game_Action_needsSelection = Game_Action.prototype.needsSelection;
    Game_Action.prototype.needsSelection = function() {
        if (this.isForDeadFoes()) return true;
        return _Game_Action_needsSelection.call(this);
    };

    // RPG Maker's default testApply rejects dead targets unless the action is
    // specifically a dead-friend scope. Dead-foe revives need the same gate.
    // The caster's opponents can be actors or enemies, so do not restrict this
    // to Game_Enemy targets (enemy casters revive dead party members).
    var _Game_Action_testApply = Game_Action.prototype.testApply;
    Game_Action.prototype.testApply = function(target) {
        if (this.isForDeadFoes()) {
            return !!(target && target.isDead() &&
                this.opponentsUnit().members().contains(target) &&
                this.hasItemAnyValidEffects(target));
        }
        return _Game_Action_testApply.call(this, target);
    };

    var _Game_Action_makeCustomTargets = Game_Action.prototype.makeCustomTargets;
    Game_Action.prototype.makeCustomTargets = function() {
        if (!this.isForDeadFoes()) {
            return _Game_Action_makeCustomTargets.call(this);
        }

        var foes = this.opponentsUnit();
        var deadFoes = foes.deadMembers();
        if (deadFoes.length === 0) return [];

        // Respect a manually selected target or the target chosen by AI Core.
        var selected = foes.members()[this._targetIndex];
        if (selected && selected.isDead()) return [selected];

        // Fallback for forced actions with no target index.
        return [deadFoes[Math.floor(Math.random() * deadFoes.length)]];
    };

    // Resolve this scope here instead of letting Target Core/Selection
    // Control expand or re-filter it as a normal opponent group.
    var _Game_Action_makeTargets = Game_Action.prototype.makeTargets;
    Game_Action.prototype.makeTargets = function() {
        if (!this.isForDeadFoes()) {
            return _Game_Action_makeTargets.call(this);
        }

        var foes = this.opponentsUnit();
        var deadFoes = foes.deadMembers();
        if (deadFoes.length === 0) return [];

        var target = foes.members()[this._targetIndex];
        if (!target || !target.isDead()) {
            target = deadFoes[Math.floor(Math.random() * deadFoes.length)];
        }
        return this.repeatTargets([target]);
    };

    // YEP Core's enemy selection flash can replace an enemy's active collapse
    // effect when the cursor hovers over a dead foe. That flash then restores
    // opacity, making the dead sprite look revived. Keep selection highlights
    // from interrupting death effects.
    var _Sprite_Enemy_updateSelectionEffect =
        Sprite_Enemy.prototype.updateSelectionEffect;
    Sprite_Enemy.prototype.updateSelectionEffect = function() {
        if (this._battler && this._battler.isDead()) return;
        _Sprite_Enemy_updateSelectionEffect.call(this);
    };

    if (typeof AIManager !== 'undefined' && AIManager.getActionGroup) {
        var _AIManager_getActionGroup = AIManager.getActionGroup;
        AIManager.getActionGroup = function() {
            var action = this.action();
            if (action && action.isForDeadFoes()) {
                var deadFoes = action.opponentsUnit().deadMembers();
                this.setActionGroup(deadFoes);
                return deadFoes;
            }
            return _AIManager_getActionGroup.call(this);
        };
    }

    var _Window_BattleEnemy_allowedTargets = Window_BattleEnemy.prototype.allowedTargets;
    Window_BattleEnemy.prototype.allowedTargets = function() {
        var action = this.action && this.action();
        if (!action || !action.isForDeadFoes()) {
            return _Window_BattleEnemy_allowedTargets.call(this);
        }

        this._inputLock = false;
        this._selectDead = true;
        action.setSelectionFilter(true);
        var targets = $gameTroop.deadMembers();
        action.setSelectionFilter(false);
        return action.filterSelection(action.subject(), targets);
    };
})();
