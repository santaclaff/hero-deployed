/*:
 * @target MV
 * @plugindesc v1.4 Starts centered, runtime-generated super-enemy battles from current-map encounters.
 * @author HERO
 *
 * @param Stat Multiplier
 * @type number
 * @min 1
 * @decimals 2
 * @desc Multiplier for non-HP base parameters. 1.5 = 150%.
 * @default 1.5
 *
 * @param HP Multiplier
 * @type number
 * @min 1
 * @decimals 2
 * @desc Separate multiplier for Max HP. 1.5 = 150%.
 * @default 1.5
 *
 * @param EXP Multiplier
 * @type number
 * @min 0
 * @decimals 2
 * @desc Multiplier for EXP rewards.
 * @default 1.5
 *
 * @param Gold Multiplier
 * @type number
 * @min 0
 * @decimals 2
 * @desc Multiplier for gold rewards.
 * @default 1.5
 *
 * @param Sprite Scale
 * @type number
 * @min 0.1
 * @decimals 2
 * @desc Visual scale for the super enemy's battler sprite. 1.0 = normal size.
 * @default 1.3
 *
 * @param Name Prefix
 * @desc Text shown before the enemy's normal name.
 * @default Super
 *
 * @param Use Visual Shift
 * @type boolean
 * @on Enabled
 * @off Disabled
 * @desc Apply the hue shift and color tone to super-enemy battlers.
 * @default true
 *
 * @param Hue Shift
 * @type number
 * @min 0
 * @max 360
 * @desc Hue added to the enemy battler image when visual shifting is enabled.
 * @default 120
 *
 * @param Color Tone
 * @desc RPG Maker color tone: red, green, blue, gray.
 * @default 40, 0, 80, 0
 *
 * @param Super Battle BGM
 * @type file
 * @dir audio/bgm/
 * @desc Optional BGM for super encounters. Leave blank to use the normal battle BGM.
 * @default
 *
 * @param Super BGM Volume
 * @type number
 * @min 0
 * @max 100
 * @desc Volume used only when Super Battle BGM is set.
 * @default 90
 *
 * @param Super BGM Pitch
 * @type number
 * @min 50
 * @max 150
 * @desc Pitch used only when Super Battle BGM is set.
 * @default 100
 *
 * @param Super BGM Pan
 * @type number
 * @min -100
 * @max 100
 * @desc Pan used only when Super Battle BGM is set.
 * @default 0
 *
 * @param Super Defeat Item
 * @type item
 * @desc Trophy item added once per super-enemy victory. 0 disables it.
 * @default 0
 *
 * @param Super Defeat Item Scaling
 * @type number
 * @min 1
 * @decimals 2
 * @desc Average-stat divisor for the trophy amount. Lower values give more.
 * @default 100
 *
 * @param Can Escape
 * @type boolean
 * @default false
 *
 * @param Can Lose
 * @type boolean
 * @default false
 *
 * @help
 * Plugin commands:
 *   SuperEnemy Random
 *   SuperEnemy Enemy 17
 *   SuperEnemy Battle Random
 *   SuperEnemy Battle Enemy 17
 *
 * Random selects from every enemy member in every encounter troop listed on
 * the current map. The generated troop exists only during its battle and has
 * one centered enemy. It has no troop-event pages.
 *
 * If Super Defeat Item is set, it is added once to the battle rewards. Its
 * amount is ceil(the average of its scaled ATK, MAT, DEF, MDF, AGI, and LUK
 * / the item scaling). HP and MP are excluded.
 */

var Imported = Imported || {};
Imported.HERO_SuperEnemies = true;

var HeroSuperEnemy = HeroSuperEnemy || {};

(function() {
    'use strict';

    var parameters = PluginManager.parameters('HERO_SuperEnemies');

    function numberParameter(name, defaultValue) {
        var value = Number(parameters[name]);
        return isNaN(value) ? defaultValue : value;
    }

    function booleanParameter(name, defaultValue) {
        var value = parameters[name];
        return value === undefined ? defaultValue : String(value) === 'true';
    }

    HeroSuperEnemy.statMultiplier = Math.max(1,
        numberParameter('Stat Multiplier', 1.5));
    HeroSuperEnemy.hpMultiplier = Math.max(1,
        numberParameter('HP Multiplier', HeroSuperEnemy.statMultiplier));
    HeroSuperEnemy.expMultiplier = Math.max(0,
        numberParameter('EXP Multiplier', 1.5));
    HeroSuperEnemy.goldMultiplier = Math.max(0,
        numberParameter('Gold Multiplier', 1.5));
    HeroSuperEnemy.spriteScale = Math.max(0.1,
        numberParameter('Sprite Scale', 1.3));
    HeroSuperEnemy.namePrefix = String(parameters['Name Prefix'] || 'Super');
    HeroSuperEnemy.useVisualShift = booleanParameter('Use Visual Shift', true);
    HeroSuperEnemy.hueShift = numberParameter('Hue Shift', 120);
    HeroSuperEnemy.colorTone = String(parameters['Color Tone'] || '40, 0, 80, 0')
        .split(',').map(function(value) {
            return Number(value.trim()) || 0;
        });
    HeroSuperEnemy.canEscape = booleanParameter('Can Escape', false);
    HeroSuperEnemy.canLose = booleanParameter('Can Lose', false);
    HeroSuperEnemy.battleBgm = String(parameters['Super Battle BGM'] || '');
    HeroSuperEnemy.battleBgmVolume = numberParameter('Super BGM Volume', 90);
    HeroSuperEnemy.battleBgmPitch = numberParameter('Super BGM Pitch', 100);
    HeroSuperEnemy.battleBgmPan = numberParameter('Super BGM Pan', 0);
    HeroSuperEnemy.defeatItemId = Math.max(0, Math.floor(
        numberParameter('Super Defeat Item', 0)));
    HeroSuperEnemy.defeatItemScaling = Math.max(1,
        numberParameter('Super Defeat Item Scaling', 100));
    HeroSuperEnemy._virtualTroopId = 0;

    HeroSuperEnemy.currentMapEnemyIds = function() {
        var enemyIds = [];
        var encounters = $gameMap.encounterList();
        for (var i = 0; i < encounters.length; i++) {
            var troop = $dataTroops[encounters[i].troopId];
            if (!troop || !troop.members) continue;
            for (var j = 0; j < troop.members.length; j++) {
                var enemyId = troop.members[j].enemyId;
                if ($dataEnemies[enemyId]) enemyIds.push(enemyId);
            }
        }
        return enemyIds;
    };

    HeroSuperEnemy.randomMapEnemyId = function() {
        var enemyIds = this.currentMapEnemyIds();
        if (enemyIds.length === 0) return 0;
        return enemyIds[Math.randomInt(enemyIds.length)];
    };

    HeroSuperEnemy.createVirtualTroop = function(enemyId) {
        var troopId = $dataTroops.length;
        var centerX = Math.floor(Graphics.boxWidth * 0.5);
        var centerY = Math.floor(Graphics.boxHeight * 0.6);
        $dataTroops[troopId] = {
            id: troopId,
            name: 'Runtime Super Enemy',
            members: [{ enemyId: enemyId, x: centerX, y: centerY, hidden: false }],
            pages: [],
            // YEP_BattleBgmControl assigns this field while it processes
            // database troops. Runtime troops are created after that pass,
            // so they need the same fallback structure by hand.
            specificBgm: {
                name: HeroSuperEnemy.battleBgm || undefined,
                volume: HeroSuperEnemy.battleBgmVolume,
                pitch: HeroSuperEnemy.battleBgmPitch,
                pan: HeroSuperEnemy.battleBgmPan,
                pos: 0
            }
        };
        this._virtualTroopId = troopId;
        return troopId;
    };

    HeroSuperEnemy.clearVirtualTroop = function() {
        if (this._virtualTroopId > 0) {
            delete $dataTroops[this._virtualTroopId];
            this._virtualTroopId = 0;
        }
    };

    HeroSuperEnemy.makeEnemySuper = function(enemy) {
        enemy._heroSuperEnemy = true;
        // The battler initializes before it is marked super, so refill it
        // after scaling to give the new maximum HP and MP.
        enemy.recoverAll();
    };

    HeroSuperEnemy.startBattle = function(enemyId, interpreter) {
        if ($gameParty.inBattle() || !$dataEnemies[enemyId]) return false;

        var troopId = this.createVirtualTroop(enemyId);
        BattleManager.setup(troopId, this.canEscape, this.canLose);
        if (interpreter) {
            // Match Battle Processing's event callback. This also mirrors the
            // project's fatal-defeat patch: a loss in a no-lose battle ends
            // the invoking event instead of allowing its remaining commands
            // to resume after the game-over handling.
            BattleManager.setEventCallback(function(result) {
                interpreter._branch[interpreter._indent] = result;
                if (result === 2 && !HeroSuperEnemy.canLose) {
                    interpreter._index = interpreter._list.length;
                }
            });
        }
        this.makeEnemySuper($gameTroop.members()[0]);
        $gamePlayer.makeEncounterCount();
        SceneManager.push(Scene_Battle);
        return true;
    };

    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
        if (String(command).toLowerCase() !== 'superenemy') return;

        var action = String(args[0] || '').toLowerCase();
        var value = String(args[1] || '').toLowerCase();
        var enemyId = 0;

        if (action === 'random' || (action === 'battle' && value === 'random')) {
            enemyId = HeroSuperEnemy.randomMapEnemyId();
        } else if (action === 'enemy') {
            enemyId = Number(args[1]);
        } else if (action === 'battle' && value === 'enemy') {
            enemyId = Number(args[2]);
        } else if (action === 'battle') {
            enemyId = Number(args[1]);
        }

        if (!HeroSuperEnemy.startBattle(enemyId, this)) {
            console.warn('[HERO_SuperEnemies] No valid enemy is available.');
        }
    };

    var _Game_Enemy_paramBase = Game_Enemy.prototype.paramBase;
    Game_Enemy.prototype.paramBase = function(paramId) {
        var value = _Game_Enemy_paramBase.call(this, paramId);
        if (!this._heroSuperEnemy) return value;
        var multiplier = paramId === 0 ? HeroSuperEnemy.hpMultiplier :
            HeroSuperEnemy.statMultiplier;
        return Math.round(value * multiplier);
    };

    var _Game_Enemy_exp = Game_Enemy.prototype.exp;
    Game_Enemy.prototype.exp = function() {
        var value = _Game_Enemy_exp.call(this);
        return this._heroSuperEnemy ? Math.round(value * HeroSuperEnemy.expMultiplier) :
            value;
    };

    var _Game_Enemy_gold = Game_Enemy.prototype.gold;
    Game_Enemy.prototype.gold = function() {
        var value = _Game_Enemy_gold.call(this);
        return this._heroSuperEnemy ? Math.round(value * HeroSuperEnemy.goldMultiplier) :
            value;
    };

    var _Game_Enemy_makeDropItems = Game_Enemy.prototype.makeDropItems;
    Game_Enemy.prototype.makeDropItems = function() {
        var drops = _Game_Enemy_makeDropItems.call(this);
        // A second independent roll gives each configured (including Yanfly
        // Extra Enemy Drops) reward another chance to drop.
        if (this._heroSuperEnemy) {
            drops = drops.concat(_Game_Enemy_makeDropItems.call(this));
            var item = $dataItems[HeroSuperEnemy.defeatItemId];
            if (item) {
                // Use the scaled combat parameters, rather than temporary
                // battle buffs. HP and MP do not affect the trophy amount.
                var total = 0;
                for (var paramId = 2; paramId < 8; paramId++) {
                    total += this.paramBase(paramId);
                }
                var amount = Math.ceil(total / 6 / HeroSuperEnemy.defeatItemScaling);
                for (var i = 0; i < amount; i++) {
                    drops.push(item);
                }
            }
        }
        return drops;
    };

    var _Game_Enemy_name = Game_Enemy.prototype.name;
    Game_Enemy.prototype.name = function() {
        var name = _Game_Enemy_name.call(this);
        return this._heroSuperEnemy && HeroSuperEnemy.namePrefix ?
            HeroSuperEnemy.namePrefix + ' ' + name : name;
    };

    var _Game_Enemy_battlerHue = Game_Enemy.prototype.battlerHue;
    Game_Enemy.prototype.battlerHue = function() {
        var hue = _Game_Enemy_battlerHue.call(this);
        if (!this._heroSuperEnemy || !HeroSuperEnemy.useVisualShift) return hue;
        return (hue + HeroSuperEnemy.hueShift) % 360;
    };

    var _Sprite_Enemy_updateBitmap = Sprite_Enemy.prototype.updateBitmap;
    Sprite_Enemy.prototype.updateBitmap = function() {
        _Sprite_Enemy_updateBitmap.call(this);
        if (this._battler && this._battler._heroSuperEnemy &&
                HeroSuperEnemy.useVisualShift) {
            this.setColorTone(HeroSuperEnemy.colorTone);
        }
    };

    var _Sprite_Enemy_updatePosition = Sprite_Enemy.prototype.updatePosition;
    Sprite_Enemy.prototype.updatePosition = function() {
        _Sprite_Enemy_updatePosition.call(this);
        if (this._battler && this._battler._heroSuperEnemy) {
            this.scale.set(HeroSuperEnemy.spriteScale, HeroSuperEnemy.spriteScale);
        }
    };

    var _Sprite_Enemy_updateStateSprite = Sprite_Enemy.prototype.updateStateSprite;
    Sprite_Enemy.prototype.updateStateSprite = function() {
        _Sprite_Enemy_updateStateSprite.call(this);
        if (this._battler && this._battler._heroSuperEnemy &&
                this._stateIconSprite) {
            // State icons are children of the enemy sprite. Counter the
            // parent's scale so their visual size remains unchanged, while
            // keeping them directly above the enlarged battler artwork.
            var scale = HeroSuperEnemy.spriteScale;
            this._stateIconSprite.scale.set(1 / scale, 1 / scale);
            this._stateIconSprite.y = -this.bitmap.height - (36 / scale);
        }
    };

    // Some older saves (and interrupted autosaves) have no saved audio
    // descriptor. MV's standard load routine assumes both objects exist and
    // otherwise tries to read `.name` from null. Supply an empty descriptor
    // before it restores the audio so those saves can still be loaded.
    var _Game_System_onAfterLoad = Game_System.prototype.onAfterLoad;
    Game_System.prototype.onAfterLoad = function() {
        if (!this._bgmOnSave) {
            this._bgmOnSave = { name: '', volume: 90, pitch: 100, pan: 0, pos: 0 };
        }
        if (!this._bgsOnSave) {
            this._bgsOnSave = { name: '', volume: 90, pitch: 100, pan: 0, pos: 0 };
        }
        _Game_System_onAfterLoad.call(this);
    };

    var _BattleManager_endBattle = BattleManager.endBattle;
    BattleManager.endBattle = function(result) {
        _BattleManager_endBattle.call(this, result);
        HeroSuperEnemy.clearVirtualTroop();
    };
})();
