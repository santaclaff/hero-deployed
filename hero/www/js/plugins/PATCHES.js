/*:
 * @plugindesc Patches a lot of pain points. Also crit damage is now x2.
 * @author You
 */

var Patches = Patches || {};

// Make Yanfly BEC's forced-action queue recognize DoubleX PATB as tick based.
// PATB owns turn progression, but BEC still uses this result to decide whether
// queueForceAction should enter its forced-action phase.
(function() {
    if (!BattleManager.isTurnBased) return;
    var _isTurnBased = BattleManager.isTurnBased;
    BattleManager.isTurnBased = function() {
        if ($gameSystem && $gameSystem.is_patb && $gameSystem.is_patb()) {
            return false;
        }
        return _isTurnBased.call(this);
    };
})();

// Older save files predate DoubleX PATB and have no saved _patb settings.
// Initialize the current plugin defaults lazily before any refresh checks them.
(function() {
    var _isPatb = Game_System.prototype.is_patb;
    Game_System.prototype.is_patb = function() {
        if (!this._patb && this.init_patb_params) this.init_patb_params();
        return _isPatb.call(this);
    };

    var _refreshPatb = Game_Battler.prototype.refresh;
    Game_Battler.prototype.refresh = function() {
        if ($gameSystem && $gameSystem.is_patb() &&
                !this._patb_battler_change && this.init_patb) {
            this.init_patb();
        }
        return _refreshPatb.call(this);
    };
})();

// VE FollowUpSkills assumes a BEC action exists after every startAction call.
// SRD Metronome can re-enter startAction from endAction after BEC has already
// discarded that action; in that case there is simply no follow-up to inspect.
(function() {
    if (!BattleManager.setFollowUp) return;
    var _setFollowUp = BattleManager.setFollowUp;
    BattleManager.setFollowUp = function() {
        if (!this._action || !this._action.subject) {
            this._followUpTargets = [];
            this._followUpSkillId = 0;
            this._canFollowUp = false;
            return;
        }
        return _setFollowUp.call(this);
    };
})();

// DoubleX PATB/Yanfly can change the current action pointer before SRD
// Metronome's endAction wrapper looks it up. Save its selected skill, let the
// Metronome action finish normally, then execute one queued BEC forced action.
// This avoids reinserting/mutating the ATB action and prevents duplicate calls.
// SRD_MetronomeSkill.js remains untouched.
(function() {
    var _startAction = BattleManager.startAction;
    BattleManager.startAction = function() {
        _startAction.call(this);
        if (!$gameSystem || !$gameSystem.is_patb || !$gameSystem.is_patb()) {
            return;
        }
        var action = this._action;
        var subject = this._subject;
        var item = action && action.item && action.item();
        if (!action || !subject || !item || !item.metronomeSkills ||
            !item.metronomeSkills.length) return;
        var skillId = action._metronomeFollowupSkillId;
        if (!skillId) {
            skillId = item.metronomeSkills[
                Math.randomInt(item.metronomeSkills.length)
            ];
        }
        // Our PATB bridge owns the chained cast. Remove SRD's trigger now so
        // an aliased SRD/YEP endAction path cannot launch the same skill too.
        delete action._metronomeFollowupSkillId;
        this._heroPatbMetronomeFollowup = {
            action: action,
            subject: subject,
            skillId: Number(skillId)
        };
    };

    var _endAction = BattleManager.endAction;
    BattleManager.endAction = function() {
        var followup = this._heroPatbMetronomeFollowup;
        if (followup && followup.action && followup.subject &&
            followup.skillId && followup.subject.isAlive() &&
            !followup.subject.isDeathStateAffected() && this.queueForceAction) {
            delete this._heroPatbMetronomeFollowup;
            var subject = followup.subject;
            var skillId = followup.skillId;
            if (!$dataSkills[skillId]) return _endAction.call(this);
            _endAction.call(this);
            if (subject.isAlive() && !subject.isDeathStateAffected()) {
                this.queueForceAction(subject, skillId, -1);
            }
            return;
        }
        delete this._heroPatbMetronomeFollowup;
        return _endAction.call(this);
    };
})();

(function() {

const _battleMembers = Game_Party.prototype.battleMembers;

Game_Party.prototype.battleMembers = function() {
    if (!this._summons) this._summons = [];
    this._summons = this._summons.filter(s => s);
    return _battleMembers.call(this);
};

Patches.refreshInactiveActors = function() {
    for (let i = 2; i < $dataActors.length; i++) {
        const actor = $gameActors.actor(i);
        if (!$gameParty.members().includes(actor)) {
            $gameActors._data[i] = new Game_Actor(i);
        }
    }
};

})();

//=============================================================================
// Patch: Rarity colors in Synthesis list (even for unsynthesized items)
//=============================================================================

(function() {

    // Copy the rarity → color index mapping from Rarity.js
    function rarityColorIndex(rarity) {
        switch(rarity) {
            case 1: return 25;   // F - brown
            case 2: return 3;    // E - light green
            case 3: return 24;   // D - green
            case 4: return 1;    // C - blue
            case 5: return 30;   // B - purple
            case 6: return 20;   // A - orange
            case 7: return 14;   // S - gold
            default: return 0;   // no rarity
        }
    }

    var _drawItemName = Window_SynthesisList.prototype.drawItemName;
    Window_SynthesisList.prototype.drawItemName = function(item, x, y, width) {
        if (!item) return;

        // If already synthesized, use the base method (which already applies rarity)
        if ($gameSystem.hasSynthed(item)) {
            Window_Base.prototype.drawItemName.call(this, item, x, y, width);
            return;
        }

        // Not synthesized: draw manually but with rarity color
        var iconBoxWidth = Window_Base._iconWidth + 4;

        // Set text color based on rarity
        var rarity = item.meta && item.meta.itemRarity ? Number(item.meta.itemRarity) : 0;
        if (rarity > 0) {
            this.changeTextColor(this.textColor(rarityColorIndex(rarity)));
        } else {
            this.resetTextColor();
        }

        this.drawIcon(item.iconIndex, x + 2, y + 2);

        var text = item.name;
        if (eval(Yanfly.Param.ISMaskUnknown)) {
            this.contents.fontItalic = Yanfly.Param.ISMaskItalic;
            if (item.maskName !== '') {
                text = item.maskName;
            } else {
                text = Yanfly.Util.maskString(text, Yanfly.Param.ISMaskText);
            }
        }

        this.drawText(text, x + iconBoxWidth, y, width - iconBoxWidth);
        this.contents.fontItalic = false;
        this.resetTextColor(); // restore default
    };

})();

//=============================================================================
// HERO - Automatic Equipment Slot Migration
//=============================================================================
//
// Repairs equipment when loading saves after equipment slots have been
// added, removed, or reordered.
//
// No old slot layout needs to be known.
//
// Examples:
//
// OLD:
//   Weapon, Weapon, Title, Armor, Accessory
//
// NEW:
//   Weapon, Weapon, Prefix, Title, Armor, Accessory
//
// Or:
//
// OLD:
//   Weapon, Title, Armor, Accessory, Accessory, Accessory
//
// NEW:
//   Prefix, Weapon, Armor, Title, Accessory
//
// Equipped items are redistributed according to their actual etypeId.
// Items for which no slot remains are returned to the party inventory.
//
//=============================================================================

(function() {

    var _DataManager_extractSaveContents =
        DataManager.extractSaveContents;

    DataManager.extractSaveContents = function(contents) {

        // Load the save normally first.
        _DataManager_extractSaveContents.call(this, contents);

        // Older saves have no friendship scene mode field. Use the plugin's
        // configured default without overriding a mode explicitly saved by
        // an existing friendship-enabled save.
        if ($gameParty._afsSingleLeaderScene === undefined) {
            $gameParty._afsSingleLeaderScene =
                JSON.parse(Moogle_X.AFS.parameters.singleLeaderScene);
        }

        // Actors in saves created before Moogle_X_ActorsFriendshipSystem was
        // installed do not have its per-actor fields. Initialize those actors
        // from the current database notes and plugin settings. The missing
        // flag check keeps friendship progress in plugin-enabled saves intact.
        for (var i = 1; i < $gameActors._data.length; i++) {

            var actor = $gameActors._data[i];

            if (!actor || actor._isAfsLeader !== undefined) continue;

            actor.initAfsLeaderSetup();
            actor.initAfsExpSetup();
            actor.initAfsSkills();
        }

        // Old saves should immediately show the current party under Actor 1.
        Patches.syncAfsPartyFriends();

        // Then repair every instantiated actor.
        for (var i = 1; i < $gameActors._data.length; i++) {

            var actor = $gameActors._data[i];

            if (!actor || !actor._equips) continue;

            HERO_rebuildActorEquips(actor);
        }
    };


    function HERO_rebuildActorEquips(actor) {

        // -------------------------------------------------------------
        // 1. Grab the equipment objects exactly as they currently exist
        //    in the save.
        // -------------------------------------------------------------

        var oldEquips = actor._equips.slice();

        var items = [];

        for (var i = 0; i < oldEquips.length; i++) {

            var gameItem = oldEquips[i];

            if (!gameItem) continue;

            var item = gameItem.object();

            if (item) {
                items.push(item);
            }
        }


        // -------------------------------------------------------------
        // 2. Get the CURRENT equipment layout from Equip Core.
        // -------------------------------------------------------------

        var slots = actor.equipSlots();


        // -------------------------------------------------------------
        // 3. Build an entirely fresh equipment array matching the
        //    current slot layout.
        // -------------------------------------------------------------

        var newEquips = [];

        for (var i = 0; i < slots.length; i++) {
            newEquips[i] = new Game_Item();
        }


        // -------------------------------------------------------------
        // 4. Redistribute every saved equipment item.
        //
        //    The item's etypeId determines where it belongs.
        // -------------------------------------------------------------

        for (var i = 0; i < items.length; i++) {

            var item = items[i];
            var placed = false;

            for (var slotId = 0; slotId < slots.length; slotId++) {

                // This slot isn't the right equipment type.
                if (slots[slotId] !== item.etypeId) continue;

                // Already occupied.
                if (newEquips[slotId].object()) continue;

                newEquips[slotId].setObject(item);
                placed = true;
                break;
            }


            // ---------------------------------------------------------
            // No compatible slot remains.
            //
            // Example:
            //
            // OLD: 3 Accessory slots
            // NEW: 2 Accessory slots
            //
            // The third accessory goes back into inventory.
            // ---------------------------------------------------------

            if (!placed) {
                $gameParty.gainItem(item, 1);
            }
        }


        // -------------------------------------------------------------
        // 5. Replace the malformed old equipment layout.
        // -------------------------------------------------------------

        actor._equips = newEquips;

        actor.refresh();
    }

    Patches.syncAfsPartyFriends = function() {
        if (!Imported.Moogle_X_AFS || !$gameParty || !$gameActors) return;

        var leader = $gameActors.actor(1);
        if (leader._isAfsLeader === undefined) {
            leader.initAfsLeaderSetup();
            leader.initAfsExpSetup();
            leader.initAfsSkills();
        }
        if (!leader.isAfsLeader()) return;

        leader._afsFriendList = leader._afsFriendList || [];
        leader.afsShowLeader();

        var partyIds = $gameParty.allMembers().map(function(actor) {
            return actor.actorId();
        }).filter(function(actorId) {
            return actorId !== 1;
        });

        // Keep party members eligible for friendship even when the plugin's
        // global default is off and their actor note box lacks <AFS Friend>.
        partyIds.forEach(function(actorId) {
            var actor = $gameActors.actor(actorId);
            if (actor._isAfsLeader === undefined) {
                actor.initAfsLeaderSetup();
                actor.initAfsExpSetup();
                actor.initAfsSkills();
            }
            if (!actor.isAfsFriend()) {
                actor._isAfsFriend = true;
                actor._afsLock = actor._afsLock || {};
                actor._afsCustomFpIcon = actor._afsCustomFpIcon || {};
                if (actor._afsExp === undefined || actor._afsLevel === undefined) {
                    actor.initAfsExpSetup();
                    actor.initAfsSkills();
                }
            }
        });

        // Hide members managed by this sync when they leave. Unlocked story
        // friends that were not party-managed remain visible as "Not in party".
        var managedIds = leader._afsPartyFriendIds;
        if (!Array.isArray(managedIds)) managedIds = [];
        leader._afsFriendList = leader._afsFriendList.filter(function(actorId) {
            return !managedIds.contains(actorId) || partyIds.contains(actorId);
        });
        leader._afsPartyFriendIds = managedIds.filter(function(actorId) {
            return partyIds.contains(actorId);
        });
        partyIds.forEach(function(actorId) {
            if (!leader._afsPartyFriendIds.contains(actorId)) {
                leader._afsPartyFriendIds.push(actorId);
            }
            leader.afsShowFriendship(actorId);
        });
    };

})();

// Keep Actor 1's friendship list synchronized with party membership.
(function() {
    if (!Imported.Moogle_X_AFS) return;

    var _Game_Party_addActor_AFSPartySync = Game_Party.prototype.addActor;
    Game_Party.prototype.addActor = function(actorId) {
        _Game_Party_addActor_AFSPartySync.call(this, actorId);
        Patches.syncAfsPartyFriends();
    };

    var _Game_Party_removeActor_AFSPartySync = Game_Party.prototype.removeActor;
    Game_Party.prototype.removeActor = function(actorId) {
        _Game_Party_removeActor_AFSPartySync.call(this, actorId);
        Patches.syncAfsPartyFriends();
    };
})();

// Place this after all plugins
var _Scene_Name_start = Scene_Name.prototype.start;
Scene_Name.prototype.start = function() {
    _Scene_Name_start.call(this);
    if (SRD.NameInput.keyboardMode) {
        this.setLetters();
        Input.resetAllKeystrokes();
    }
};

//=============================================================================
// HERO_StopEventOnFatalBattleDefeat.js
//=============================================================================

var Imported = Imported || {};
Imported.HERO_StopEventOnFatalBattleDefeat = true;

(function() {

    var _command301 = Game_Interpreter.prototype.command301;

    Game_Interpreter.prototype.command301 = function() {

        // Remember whether THIS Battle Processing allows losing.
        var canLose = this._params[3];

        var result = _command301.call(this);

        if (BattleManager._eventCallback) {

            var oldCallback = BattleManager._eventCallback;
            var interpreter = this;

            BattleManager._eventCallback = function(battleResult) {

                oldCallback(battleResult);

                // 2 = defeat.
                //
                // Only terminate the event when Can Lose was NOT checked.
                // Can-Lose battles retain their normal event behavior.
                if (battleResult === 2 && !canLose) {
                    interpreter._index = interpreter._list.length;
                }
            };
        }

        return result;
    };

})();

Game_Action.prototype.applyCritical = function(damage) {
    return damage * 2;
};

//=============================================================================
// Moogle_X Actors Friendship System - compact, responsive friend rows
//=============================================================================
// The plugin's stock drawing uses fixed x positions (300 and 600), which can
// overlap labels and push FP values to the edge on narrower game windows.
// Keep the same information and visibility settings, but arrange it in columns
// sized from the actual friend window width.
(function() {

    if (!Imported.Moogle_X_AFS || !Window_ActorsFriendship) return;

    var _afsFriendshipItemHeight = Window_ActorsFriendship.prototype.itemHeight;
    Window_ActorsFriendship.prototype.itemHeight = function() {
        // A full 144px face needs a little vertical padding inside its row.
        return Math.max(160, _afsFriendshipItemHeight.call(this));
    };

    Window_ActorsFriendship.prototype.makeItemList = function() {
        this._data = [];
        if (!this._leader) return;

        var activeIds = $gameParty.battleMembers().map(function(actor) {
            return actor.actorId();
        });
        var friendIds = this._leader._afsFriendList.slice();
        friendIds.sort(function(a, b) {
            var aIndex = activeIds.indexOf(a);
            var bIndex = activeIds.indexOf(b);
            if (aIndex >= 0 && bIndex >= 0) return aIndex - bIndex;
            if (aIndex >= 0) return -1;
            if (bIndex >= 0) return 1;
            return a - b;
        });
        this._data = friendIds.map(function(actorId) {
            return $gameActors.actor(actorId);
        });
    };

    Window_ActorsFriendship.prototype.drawItem = function(index) {
        if (!this._leader || !this._data || !this._data[index]) return;

        var rect = this.itemRect(index);
        var actor = this._data[index];
        var leaderId = this._leader.actorId();
        var faceSize = 144;
        var infoX = rect.x + (Moogle_X.AFS.showFace ? 20 + faceSize : 16);
        var nameWidth = Math.min(180, Math.max(130, rect.width * 0.18));
        var levelLabelX = infoX + nameWidth + 16;
        var levelLabelWidth = Math.min(140, Math.max(110, rect.width * 0.13));
        var levelNumberX = levelLabelX + levelLabelWidth + 8;
        var detailX = Math.max(levelNumberX + 124, rect.x + rect.width - 300);
        var valueX = detailX + 132;
        var valueWidth = Math.max(56, rect.x + rect.width - valueX - 16);
        var gaugeWidth = Math.max(80, detailX - infoX - 24);
        var topY = rect.y + 8;

        if (Moogle_X.AFS.showFace) {
            var faceY = rect.y + Math.floor((rect.height - faceSize) / 2);
            this.drawActorFace(actor, rect.x + 8, faceY, faceSize, faceSize);
        }

        if (Moogle_X.AFS.showName) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.friendNameColor));
            this.drawText(actor.afsName(false), infoX, topY, nameWidth, 'left');
            this.resetTextColor();
        }

        if (Moogle_X.AFS.showLevelText) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.fpLvlTextColor));
            this.drawText(Moogle_X.AFS.fpLvlText, levelLabelX, topY,
                levelLabelWidth, 'left');
            this.resetTextColor();
        }

        if (Moogle_X.AFS.showLevelNumber) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.fpLvlNumberColor));
            this.drawText(actor.afsLevel(leaderId) + '/' + actor._afsMaxLevel,
                levelNumberX, topY, 76, 'right');
            this.resetTextColor();
        }

        if (Moogle_X.AFS.showCurrentFpText) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.currentFpTextColor));
            this.drawText(Moogle_X.AFS.currentFpText, detailX, topY, 128, 'left');
            this.resetTextColor();
        }
        if (Moogle_X.AFS.showCurrentFpNumber) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.currentFpNumberColor));
            this.drawText(actor.afsExp(leaderId), valueX, topY, valueWidth, 'right');
            this.resetTextColor();
        }

        var secondY = topY + 42;
        if (Moogle_X.AFS.showNextLevelText) {
            this.changeTextColor(this.textColor(Moogle_X.AFS.nextLevelTextColor));
            this.drawText(Moogle_X.AFS.nextLevelText, detailX, secondY, 128, 'left');
            this.resetTextColor();
        }
        if (Moogle_X.AFS.showNextLevelNumber) {
            var nextValue = actor.isMaxAfsLevel(leaderId) ? '---' :
                actor.nextRequiredAfs(leaderId);
            this.changeTextColor(this.textColor(Moogle_X.AFS.nextLevelNumberColor));
            this.drawText(nextValue, valueX, secondY, valueWidth, 'right');
            this.resetTextColor();
        }

        if (Moogle_X.AFS.showGauge) {
            var gaugeY = rect.y + 42;
            var level = actor.afsLevel(leaderId);
            var levelStart = actor.afsNeedForLevel(level);
            var levelEnd = actor.afsNeedForLevel(level + 1);
            var range = levelEnd - levelStart;
            var rate = range !== 0 ?
                (actor.afsExp(leaderId) - levelStart) / range : actor.afsRate(leaderId);
            if (level < 0) rate *= -1;
            rate = Math.max(-1, Math.min(1, rate));
            var color1 = rate >= 0 ? this.textColor(Moogle_X.AFS.fpGaugeColor1) :
                this.textColor(Moogle_X.AFS.fpNegGaugeColor1);
            var color2 = rate >= 0 ? this.textColor(Moogle_X.AFS.fpGaugeColor2) :
                this.textColor(Moogle_X.AFS.fpNegGaugeColor2);
            this.drawGauge(infoX, gaugeY, gaugeWidth, rate, color1, color2);
        }

        var isInParty = $gameParty.battleMembers().some(function(member) {
            return member.actorId() === actor.actorId();
        });
        this.changeTextColor(this.textColor(isInParty ? 24 : 2));
        this.drawText(isInParty ? 'In party' : 'Not in party',
            detailX, rect.y + 88, 180, 'left');
        this.resetTextColor();

        var icons = actor.afsIcons(actor.afsLevel(leaderId), leaderId);
        if (icons && icons.length) {
            var iconX = infoX;
            var iconY = rect.y + 84;
            for (var i = 0; i < icons.length && iconX + 32 <= detailX; i++) {
                this.drawIcon(icons[i], iconX, iconY);
                iconX += 32;
            }
        }

        if (actor.isAfsLock(leaderId)) {
            this.drawIcon(actor.afsLockIcon(), rect.x + 12, rect.y + 4);
        }
        var customIcon = actor.afsCustomFpIcon(leaderId);
        if (customIcon) {
            this.drawIcon(customIcon, rect.x + 12, rect.y + 4);
        }
    };

})();

/* ============================================================================
 * HERO Patch - Battle AI EVA / MEV Conditions
 * 
 * Allows:
 * EVA param < 20%
 * MEV param < 20%
 * ========================================================================== */

(function() {

    var _HERO_passAIConditions = AIManager.passAIConditions;

    AIManager.passAIConditions = function(line) {

        // EVA PARAM
        if (line.match(/EVA[ ]PARAM[ ](.*)/i)) {
            return this.HERO_conditionXParam(1, String(RegExp.$1));
        }

        // MEV PARAM
        if (line.match(/MEV[ ]PARAM[ ](.*)/i)) {
            return this.HERO_conditionXParam(4, String(RegExp.$1));
        }

        return _HERO_passAIConditions.call(this, line);
    };


    AIManager.HERO_conditionXParam = function(xparamId, condition) {

        var group = this.getActionGroup();
        var validTargets = [];

        // Convert things like 20% into 0.20
        condition = condition.replace(/(\d+)([%％])/g, function(match, number) {
            return String(Number(number) * 0.01);
        });

        for (var i = 0; i < group.length; ++i) {

            var target = group[i];
            if (!target) continue;

            var value = target.xparam(xparamId);

            try {
                if (eval("value " + condition)) {
                    validTargets.push(target);
                }
            } catch (e) {
                Yanfly.Util.displayError(
                    e,
                    condition,
                    "HERO A.I. XPARAM ERROR"
                );
            }
        }

        if (validTargets.length <= 0) return false;

        this.setProperTarget(validTargets);
        return true;
    };

})();

(function() {

    var _Scene_Name_popScene = Scene_Name.prototype.popScene;

    Scene_Name.prototype.popScene = function() {

        if (typeof ConfigManager !== "undefined" &&
            ConfigManager.defaultMap) {

            ConfigManager.keyMapper =
                JSON.parse(JSON.stringify(ConfigManager.defaultMap));

            Input.keyMapper =
                JSON.parse(JSON.stringify(ConfigManager.defaultMap));

            Input.update();
            Input.clear();

        } else {

            Input.keyMapper[13] = "ok";
            Input.keyMapper[32] = "ok";
            Input.resetAllKeystrokes();

        }

        _Scene_Name_popScene.call(this);
    };

})();
