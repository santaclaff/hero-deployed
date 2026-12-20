/*:
 * @plugindesc v1.00 Adds state notetags and a shared check for integration/differentiation effects.
 * @author HERO
 *
 * @help
 * Put either or both notetags in a State's Notes box:
 *   <Integration Type: body>
 *   <Differentiation Type: body>
 *
 * Integration is checked on the user. Differentiation is checked on the
 * target. A matching tag on any active state is enough to pass its check.
 * Type names are trimmed and compared without regard to letter case.
 *
 * Script calls / damage formulas:
 *   Integration.check(user, target, 'body')
 * Returns true if the user has Integration Type 'body' OR the target has
 * Differentiation Type 'body'. Use the result to apply a skill's special
 * effect; the plugin does not change damage or actions by itself.
 *
 * You can also check one side only:
 *   Integration.hasIntegration(user, 'body')
 *   Integration.hasDifferentiation(target, 'body')
 *
 * Remove all active states on a battler that carry a type:
 *   Integration.removeIntegration(user, 'body')
 *   Integration.removeDifferentiation(target, 'body')
 * removeDifferentiation succeeds only if the target was successfully hit
 * by the current action. Call it after that target's hit has resolved (for
 * example, in a YEP follow action). Both functions return the number of
 * states removed. removeIntegration has no hit requirement.
 *
 * YEP_BattleEngineCore action sequence example:
 *   if Integration.check(user, target, 'body')
 *     // Put the special action sequence commands here.
 *   end
 *
 * Add this plugin to Plugin Manager after YEP_BattleEngineCore and after
 * plugins that alter state note data.
 */

(function() {
    'use strict';

    var Integration = window.Integration = window.Integration || {};
    Integration._actionHitResults = [];

    function normalizeType(type) {
        return String(type == null ? '' : type).trim().toLowerCase();
    }

    function readTypes(note, tagName) {
        var types = [];
        var expression = new RegExp('<\\s*' + tagName + '\\s*:\\s*([^>]+?)\\s*>', 'gi');
        var match;
        while ((match = expression.exec(note || ''))) {
            var type = normalizeType(match[1]);
            if (type && types.indexOf(type) < 0) types.push(type);
        }
        return types;
    }

    var _DataManager_isDatabaseLoaded = DataManager.isDatabaseLoaded;
    DataManager.isDatabaseLoaded = function() {
        if (!_DataManager_isDatabaseLoaded.call(this)) return false;
        if (!this._integrationDifferentiationNotetagsLoaded) {
            $dataStates.forEach(function(state) {
                if (!state) return;
                state.integrationTypes = readTypes(state.note, 'Integration Type');
                state.differentiationTypes = readTypes(state.note, 'Differentiation Type');
            });
            this._integrationDifferentiationNotetagsLoaded = true;
        }
        return true;
    };

    function hasType(battler, property, type) {
        var wanted = normalizeType(type);
        if (!battler || !wanted || typeof battler.states !== 'function') return false;
        return battler.states().some(function(state) {
            return state && state[property] && state[property].indexOf(wanted) >= 0;
        });
    }

    Integration.hasIntegration = function(user, type) {
        return hasType(user, 'integrationTypes', type);
    };

    Integration.hasDifferentiation = function(target, type) {
        return hasType(target, 'differentiationTypes', type);
    };

    Integration.check = function(user, target, type) {
        return Integration.hasIntegration(user, type) ||
            Integration.hasDifferentiation(target, type);
    };

    function removeStatesWithType(battler, property, type) {
        var wanted = normalizeType(type);
        if (!battler || !wanted || typeof battler.states !== 'function' ||
                typeof battler.removeState !== 'function') return 0;
        var stateIds = battler.states().filter(function(state) {
            return state && state[property] && state[property].indexOf(wanted) >= 0;
        }).map(function(state) {
            return state.id;
        });
        stateIds.forEach(function(stateId) {
            battler.removeState(stateId);
        });
        return stateIds.length;
    }

    Integration.removeIntegration = function(user, type) {
        return removeStatesWithType(user, 'integrationTypes', type);
    };

    Integration.removeDifferentiation = function(target, type) {
        if (!target) return 0;
        var wasHit = Integration._actionHitResults.some(function(entry) {
            return entry.battler === target && entry.hit;
        });
        if (!wasHit) return 0;
        return removeStatesWithType(target, 'differentiationTypes', type);
    };

    // Yanfly's damage popup clears Game_ActionResult, so preserve the resolved
    // hit before the action sequence reaches its follow-action cleanup.
    if (typeof Game_Action !== 'undefined' && Game_Action.prototype.apply) {
        var _Game_Action_apply = Game_Action.prototype.apply;
        Game_Action.prototype.apply = function(target) {
            _Game_Action_apply.call(this, target);
            if (!target || typeof target.result !== 'function') return;
            var result = target.result();
            var hit = !!(result && result.isHit && result.isHit());
            var existing = Integration._actionHitResults.filter(function(entry) {
                return entry.battler === target;
            })[0];
            if (existing) {
                existing.hit = existing.hit || hit;
            } else {
                Integration._actionHitResults.push({ battler: target, hit: hit });
            }
        };
    }

    if (typeof BattleManager !== 'undefined' && BattleManager.startAction) {
        var _BattleManager_startAction = BattleManager.startAction;
        BattleManager.startAction = function() {
            Integration._actionHitResults = [];
            _BattleManager_startAction.call(this);
        };
    }
})();
