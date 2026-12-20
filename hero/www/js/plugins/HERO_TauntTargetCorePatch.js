//=============================================================================
// HERO_TauntTargetCorePatch.js
// Compatibility patch for YEP_Taunt + YEP_TargetCore
//=============================================================================

(function() {

    // Set this to false after testing if you no longer want battle diagnostics.
    var SHOW_TARGET_DEBUG_LOGS = false;

    function battlerNames(members) {
        return members.map(function(member) {
            return member.name() + ' #' + member.index();
        }).join(', ') || '(none)';
    }

    function debugLog(label, detail) {
        if (!SHOW_TARGET_DEBUG_LOGS || !window.console) return;
        console.log('[HERO Taunt] ' + label + ': ' + detail);
    }

    //--------------------------------------------------------------------------
    // Allow "Target + Random Foes" to be affected by Taunt.
    //--------------------------------------------------------------------------

    var _Game_Action_isTauntable = Game_Action.prototype.isTauntable;

    Game_Action.prototype.isTauntable = function() {

        // YEP Target Core:
        // <Target: Target x Random Foes>
        if (this.item().scope === 'TARGET RANDOM FOES') {

            if (this.item().bypassTaunt) return false;

            if (this.isPhysical() &&
                this.subject().ignoreTauntPhysical()) {
                return false;
            }

            if (this.isMagical() &&
                this.subject().ignoreTauntMagical()) {
                return false;
            }

            if (this.isCertainHit() &&
                this.subject().ignoreTauntCertain()) {
                return false;
            }

            return true;
        }

        return _Game_Action_isTauntable.call(this);
    };

    //--------------------------------------------------------------------------
    // Selection Control recognizes Taunt only for its normal one-target scopes.
    // Treat Target Core's selected portion of "Target + Random Foes" the same
    // way, without changing its additional random hits.
    //--------------------------------------------------------------------------

    function isTargetRandomFoes(action) {
        return action && action.isForTargetRandomFoes &&
            action.isForTargetRandomFoes();
    }

    function tauntMembersFor(action, unit) {
        if (action.isPhysical()) return unit.physicalTauntMembers();
        if (action.isMagical()) return unit.magicalTauntMembers();
        if (action.isCertainHit()) return unit.certainTauntMembers();
        return [];
    }

    if (Game_Unit.prototype.filterTauntMembers) {
        var _Game_Unit_filterTauntMembers =
            Game_Unit.prototype.filterTauntMembers;

        Game_Unit.prototype.filterTauntMembers = function(user, action, targets) {
            if (!isTargetRandomFoes(action) ||
                !action.isTauntable() || user.opponentsUnit() !== this) {
                return _Game_Unit_filterTauntMembers.call(
                    this, user, action, targets
                );
            }

            var tauntMembers = tauntMembersFor(action, this);
            if (tauntMembers.length <= 0) return targets;

            var filteredTargets = targets.filter(function(target) {
                return tauntMembers.contains(target);
            });
            debugLog('Selectable targets',
                'available [' + battlerNames(targets) + '], taunters [' +
                battlerNames(tauntMembers) + '], allowed [' +
                battlerNames(filteredTargets) + ']');
            return filteredTargets;
        };
    }

    // Target Core builds this custom scope directly instead of using
    // targetsForOpponents(), so enforce the chosen first target here too.
    var _Game_Action_makeCustomTargets =
        Game_Action.prototype.makeCustomTargets;

    Game_Action.prototype.makeCustomTargets = function() {
        var targets = _Game_Action_makeCustomTargets.call(this);
        if (this._metronomeRandomFirstTarget && targets.length > 0) {
            var unit = isTargetRandomFoes(this) ?
                this.opponentsUnit() : this.friendsUnit();
            var randomTarget = unit.randomTarget();
            if (randomTarget) targets[0] = randomTarget;
            this._metronomeRandomFirstTarget = false;
        }
        if (!isTargetRandomFoes(this) || !this.isValid() ||
            !this.isTauntable() || targets.length <= 0) {
            return targets;
        }

        var tauntMembers = tauntMembersFor(this, this.opponentsUnit());
        if (tauntMembers.length <= 0 || tauntMembers.contains(targets[0])) {
            debugLog('Resolved targets',
                'first hit [' + battlerNames([targets[0]]) + '], random hits [' +
                battlerNames(targets.slice(1)) + '], taunters [' +
                battlerNames(tauntMembers) + ']');
            return targets;
        }

        targets[0] = tauntMembers[Math.floor(Math.random() * tauntMembers.length)];
        debugLog('Resolved targets',
            'first hit redirected to [' + battlerNames([targets[0]]) +
            '], random hits [' + battlerNames(targets.slice(1)) +
            '], taunters [' + battlerNames(tauntMembers) + ']');
        return targets;
    };


    //--------------------------------------------------------------------------
    // YEP_Taunt and Selection Control both temporarily filter aliveMembers()
    // while Target Core asks for extra random targets. Suspend both filters for
    // that one roll so random means every valid enemy, while the first,
    // selected target remains taunt-locked.
    //--------------------------------------------------------------------------

    var _Game_Action_getRandomTargets =
        Game_Action.prototype.getRandomTargets;

    Game_Action.prototype.getRandomTargets = function(number, unit) {
        if (!isTargetRandomFoes(this) || unit !== this.opponentsUnit()) {
            return _Game_Action_getRandomTargets.call(this, number, unit);
        }

        var tauntActive = $gameTemp._taunt;
        var selectionFilter = $gameTemp._selectionFilter;
        $gameTemp._taunt = false;
        $gameTemp._selectionFilter = undefined;
        try {
            var targets = _Game_Action_getRandomTargets.call(this, number, unit);
            debugLog('Random follow-up targets',
                'full pool [' + battlerNames(unit.members().filter(function(member) {
                    return member.isAlive();
                })) + '], rolled [' + battlerNames(targets) + ']');
            return targets;
        } finally {
            $gameTemp._taunt = tauntActive;
            $gameTemp._selectionFilter = selectionFilter;
        }
    };


    //--------------------------------------------------------------------------
    // Do not override Target Core's extra random targets.
    //
    // YEP_Taunt handles the explicitly selected target while its temporary
    // selection context is active. Target Core obtains any additional hits
    // afterward through getRandomTargets(), which must keep using the normal
    // enemy pool so those hits are genuinely random.
    //--------------------------------------------------------------------------

})();
