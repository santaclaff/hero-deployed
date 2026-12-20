/*:
 * @plugindesc v1.8 Map-based states applied in overworld + battle (no messages)
 * @author You
 *
 * @help
 * ============================================================================
 * Map Notetags:
 * ============================================================================
 *
 * <MapStates: x, x, x>
 *   Applies these state IDs while the player is on the map.
 *
 * - States are removed only if they are NOT present on the new map.
 * - If both maps have the same state, it persists across transfer.
 * - After equipment changes, missing map states are reapplied through the
 *   normal addState path. State-resist traits can therefore suppress them.
 *
 * ============================================================================
 */

(function() {

    function getMapStates() {
        var map = $dataMap;
        if (!map || !map.note) return [];
        var match = map.note.match(/<MapStates:\s*([^>]+)>/i);
        if (match) {
            return match[1].split(',').map(function(n) { return Number(n.trim()); }).filter(function(n) { return n > 0; });
        }
        return [];
    }

    function applyMapStates(states) {
        if (!states || !states.length) return;
        $gameParty.members().forEach(function(actor) {
            states.forEach(function(stateId) {
                actor.addState(stateId);
            });
        });
        if ($gameParty.inBattle()) {
            $gameTroop.members().forEach(function(enemy) {
                states.forEach(function(stateId) {
                    enemy.addState(stateId);
                });
            });
        }
    }

    function reapplyMissingMapStates(actor) {
        if (!actor || !$gameMap ||
            $gameParty.members().indexOf(actor) < 0) return;
        var states = $gameMap._mapStatesApplied;
        if (!states || !states.length) return;
        states.forEach(function(stateId) {
            if (!actor.isStateAffected(stateId)) actor.addState(stateId);
        });
    }

    // ------------------------------------------------------------
    // Map setup – remove only states not present on the new map
    // ------------------------------------------------------------
    var _Game_Map_setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function(mapId) {
        var currentMapId = this._mapId;
        var newStates = getMapStates();

        if (this._mapStatesApplied && currentMapId !== mapId) {
            // Remove only states that are NOT in the new map's list
            var removeStates = this._mapStatesApplied.filter(function(id) {
                return newStates.indexOf(id) === -1;
            });
            if (removeStates.length) {
                $gameParty.members().forEach(function(actor) {
                    removeStates.forEach(function(stateId) {
                        actor.removeState(stateId);
                    });
                }, this);
            }
            this._mapStatesApplied = null;
        }

        _Game_Map_setup.call(this, mapId);

        this._mapStatesApplied = newStates;
        if (newStates.length) {
            applyMapStates(newStates);
        }
    };

    // ------------------------------------------------------------
    // Apply to enemies at battle start
    // ------------------------------------------------------------
    var _BattleManager_startBattle = BattleManager.startBattle;
    BattleManager.startBattle = function() {
        _BattleManager_startBattle.call(this);
        var states = getMapStates();
        if (states.length) applyMapStates(states);
    };

    // ------------------------------------------------------------
    // Reapply on scene start (after menu, battle, etc.)
    // ------------------------------------------------------------
    var _Scene_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _Scene_Map_start.call(this);
        var states = $gameMap._mapStatesApplied || getMapStates();
        if (states.length) {
            $gameMap._mapStatesApplied = states;
            applyMapStates(states);
        }
    };

    // Equipment changes refresh the actor first, allowing state-resist gear
    // to remove affected map states. Then try to restore any missing ones.
    var _Game_Actor_changeEquip = Game_Actor.prototype.changeEquip;
    Game_Actor.prototype.changeEquip = function(slotId, item) {
        _Game_Actor_changeEquip.call(this, slotId, item);
        reapplyMissingMapStates(this);
    };

    var _Game_Actor_forceChangeEquip = Game_Actor.prototype.forceChangeEquip;
    Game_Actor.prototype.forceChangeEquip = function(slotId, item) {
        _Game_Actor_forceChangeEquip.call(this, slotId, item);
        reapplyMissingMapStates(this);
    };

    // Durability can remove equipment directly instead of going through an
    // equip-change method, so cover that path as well.
    var _Game_Actor_discardEquip = Game_Actor.prototype.discardEquip;
    Game_Actor.prototype.discardEquip = function(item) {
        _Game_Actor_discardEquip.call(this, item);
        reapplyMissingMapStates(this);
    };

})();
