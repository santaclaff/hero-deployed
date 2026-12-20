//=============================================================================
// HERO_CustomDifficulty.js
//=============================================================================

var Imported = Imported || {};
Imported.HERO_CustomDifficulty = true;

var HERO = HERO || {};
HERO.Difficulty = HERO.Difficulty || {};

/*:
 * @plugindesc Custom named difficulty presets with enemy, reward, and damage rates.
 * @author Hero
 *
 * @param Difficulty Levels
 * @type struct<DifficultyLevel>[]
 * @desc Custom difficulty presets. Rates are percentages; 100 means unchanged.
 * @default ["{\"id\":\"story\",\"name\":\"Story\",\"description\":\"A gentler adventure: weaker enemies and better drops.\",\"enemyStatRate\":\"85\",\"enemyDamageRate\":\"85\",\"actorDamageRate\":\"115\",\"goldRate\":\"100\",\"expRate\":\"100\",\"dropRate\":\"110\"}","{\"id\":\"normal\",\"name\":\"Normal\",\"description\":\"The standard balance, just as the game was designed.\",\"enemyStatRate\":\"100\",\"enemyDamageRate\":\"100\",\"actorDamageRate\":\"100\",\"goldRate\":\"100\",\"expRate\":\"100\",\"dropRate\":\"100\"}","{\"id\":\"hard\",\"name\":\"Hard\",\"description\":\"Stronger enemies, but better gold and experience rewards.\",\"enemyStatRate\":\"125\",\"enemyDamageRate\":\"115\",\"actorDamageRate\":\"90\",\"goldRate\":\"125\",\"expRate\":\"125\",\"dropRate\":\"100\"}","{\"id\":\"nightmare\",\"name\":\"Nightmare\",\"description\":\"A brutal challenge with powerful enemies and reduced drops.\",\"enemyStatRate\":\"150\",\"enemyDamageRate\":\"130\",\"actorDamageRate\":\"80\",\"goldRate\":\"150\",\"expRate\":\"150\",\"dropRate\":\"90\"}"]
 *
 * @param Default Difficulty
 * @type string
 * @desc ID of the preset selected for a fresh config. Must match a preset ID.
 * @default normal
 *
 * @param Option Name
 * @type string
 * @desc Name of the option added to YEP_OptionsCore.
 * @default Difficulty
 *
 * @param Option Help
 * @type string
 * @desc Help text shown when the difficulty option is highlighted.
 * @default Changes enemy strength, rewards, and other difficulty rates.
 *
 * @help
 * Difficulty Levels are an array of structs. Each preset contains:
 *   id                A unique, stable string used by script calls.
 *   name              The name displayed in the options menu.
 *   description       Help text displayed when this preset is selected.
 *   enemyStatRate     Percent multiplier for all enemy parameters.
 *   enemyDamageRate   Percent multiplier for enemy damage dealt to actors.
 *   actorDamageRate   Percent multiplier for actor damage dealt to enemies.
 *   goldRate          Percent multiplier for enemy gold rewards.
 *   expRate           Percent multiplier for enemy EXP rewards.
 *   dropRate          Percent multiplier for enemy drop chance.
 *
 * All rates default to 100. No enemy levels are used or changed.
 * This plugin adds a Difficulty option to YEP_OptionsCore when that plugin is
 * installed. Put this plugin below YEP_OptionsCore in the Plugin Manager.
 *
 * Script calls:
 *   HERO.Difficulty.current()
 *     Returns a new plain JavaScript object for the selected preset, including
 *     id, name, and the configured rate fields. Returns null if no presets exist.
 *   HERO.Difficulty.currentId()
 *     Returns the selected preset ID as a string.
 *   HERO.Difficulty.set('hard')
 *     Selects a preset by ID. Returns true when the ID exists, otherwise false.
 *   HERO.Difficulty.rate('enemyStatRate')
 *     Returns the selected rate as a Number; returns 100 for unknown fields.
 *
 * Example conditional:
 *   if (HERO.Difficulty.currentId() === 'nightmare') { ... }
 *
 */

/*~struct~DifficultyLevel:
 * @param id
 * @type string
 * @desc Unique stable identifier for this difficulty preset.
 * @default normal
 *
 * @param name
 * @type string
 * @desc Name shown in the options menu.
 * @default Normal
 *
 * @param description
 * @type note
 * @desc Help text shown in Options while this difficulty is selected.
 * @default Describe what makes this preset different.
 *
 * @param enemyStatRate
 * @type number
 * @min 1
 * @desc Enemy parameter multiplier, as a percent.
 * @default 100
 *
 * @param enemyDamageRate
 * @type number
 * @min 0
 * @desc Enemy damage dealt to actors, as a percent.
 * @default 100
 *
 * @param actorDamageRate
 * @type number
 * @min 0
 * @desc Actor damage dealt to enemies, as a percent.
 * @default 100
 *
 * @param goldRate
 * @type number
 * @min 0
 * @desc Enemy gold rewards, as a percent.
 * @default 100
 *
 * @param expRate
 * @type number
 * @min 0
 * @desc Enemy EXP rewards, as a percent.
 * @default 100
 *
 * @param dropRate
 * @type number
 * @min 0
 * @desc Enemy item drop chance, as a percent.
 * @default 100
 */

(function() {
    'use strict';

    var pluginName = 'HERO_CustomDifficulty';
    var parameters = PluginManager.parameters(pluginName);
    var defaultLevels = [
        { id: 'story', name: 'Story', description: 'A gentler adventure: weaker enemies and better drops.', enemyStatRate: 85, enemyDamageRate: 85,
            actorDamageRate: 115, goldRate: 100, expRate: 100, dropRate: 110 },
        { id: 'normal', name: 'Normal', description: 'The standard balance, just as the game was designed.', enemyStatRate: 100, enemyDamageRate: 100,
            actorDamageRate: 100, goldRate: 100, expRate: 100, dropRate: 100 },
        { id: 'hard', name: 'Hard', description: 'Stronger enemies, but better gold and experience rewards.', enemyStatRate: 125, enemyDamageRate: 115,
            actorDamageRate: 90, goldRate: 125, expRate: 125, dropRate: 100 },
        { id: 'nightmare', name: 'Nightmare', description: 'A brutal challenge with powerful enemies and reduced drops.', enemyStatRate: 150, enemyDamageRate: 130,
            actorDamageRate: 80, goldRate: 150, expRate: 150, dropRate: 90 }
    ];

    function parseLevels(raw) {
        var parsed;
        try {
            parsed = JSON.parse(raw || '[]');
        } catch (e) {
            parsed = [];
        }
        if (!Array.isArray(parsed)) return [];
        var levels = [];
        parsed.forEach(function(entry, index) {
            var level = entry;
            if (typeof entry === 'string') {
                try { level = JSON.parse(entry); } catch (e) { level = null; }
            }
            if (!level || typeof level !== 'object') return;
            var id = String(level.id || ('difficulty' + (index + 1))).trim();
            if (!id || levels.some(function(existing) { return existing.id === id; })) return;
            var result = {
                id: id,
                name: String(level.name || id),
                description: String(level.description || '')
            };
            ['enemyStatRate', 'enemyDamageRate', 'actorDamageRate',
                'goldRate', 'expRate', 'dropRate'].forEach(function(key) {
                var value = Number(level[key]);
                if (!isFinite(value) || value < 0) value = 100;
                if (key === 'enemyStatRate' && value < 1) value = 1;
                result[key] = value;
            });
            levels.push(result);
        });
        return levels;
    }

    var rawLevels = parameters['Difficulty Levels'];
    var levels = parseLevels(rawLevels);
    if (!levels.length) levels = defaultLevels;
    HERO.Difficulty.levels = levels;

    function selectedId() {
        var value = ConfigManager.heroDifficultyId;
        return levels.some(function(level) { return level.id === value; }) ? value :
            (levels[0] ? levels[0].id : '');
    }

    function selectedLevel() {
        var id = selectedId();
        for (var i = 0; i < levels.length; i++) {
            if (levels[i].id === id) return levels[i];
        }
        return null;
    }

    function rateFor(key) {
        var level = selectedLevel();
        return level && isFinite(Number(level[key])) ? Number(level[key]) : 100;
    }

    ConfigManager.heroDifficultyId = String(parameters['Default Difficulty'] || 'normal');
    if (!levels.some(function(level) { return level.id === ConfigManager.heroDifficultyId; })) {
        ConfigManager.heroDifficultyId = levels[0] ? levels[0].id : '';
    }

    HERO.Difficulty.currentId = function() {
        return selectedId();
    };

    HERO.Difficulty.current = function() {
        var level = selectedLevel();
        return level ? JSON.parse(JSON.stringify(level)) : null;
    };

    HERO.Difficulty.rate = function(key) {
        return rateFor(String(key));
    };

    HERO.Difficulty.set = function(id) {
        id = String(id);
        if (!levels.some(function(level) { return level.id === id; })) return false;
        ConfigManager.heroDifficultyId = id;
        if (typeof ConfigManager.save === 'function') ConfigManager.save();
        return true;
    };

    var _ConfigManager_makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        var config = _ConfigManager_makeData.call(this);
        config.heroDifficultyId = selectedId();
        return config;
    };

    var _ConfigManager_applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(config) {
        _ConfigManager_applyData.call(this, config);
        var id = config.heroDifficultyId;
        if (levels.some(function(level) { return level.id === id; })) {
            this.heroDifficultyId = id;
        } else {
            this.heroDifficultyId = String(parameters['Default Difficulty'] ||
                (levels[0] ? levels[0].id : ''));
            if (!levels.some(function(level) { return level.id === this.heroDifficultyId; }, this)) {
                this.heroDifficultyId = levels[0] ? levels[0].id : '';
            }
        }
    };

    // Apply the enemy stat factor to all eight RPG Maker parameters.
    var _Game_Enemy_paramBase = Game_Enemy.prototype.paramBase;
    Game_Enemy.prototype.paramBase = function(paramId) {
        return Math.round(_Game_Enemy_paramBase.call(this, paramId) *
            rateFor('enemyStatRate') / 100);
    };

    var _Game_Enemy_gold = Game_Enemy.prototype.gold;
    Game_Enemy.prototype.gold = function() {
        return Math.round(_Game_Enemy_gold.call(this) * rateFor('goldRate') / 100);
    };

    var _Game_Enemy_exp = Game_Enemy.prototype.exp;
    Game_Enemy.prototype.exp = function() {
        return Math.round(_Game_Enemy_exp.call(this) * rateFor('expRate') / 100);
    };

    var _Game_Enemy_dropItemRate = Game_Enemy.prototype.dropItemRate;
    Game_Enemy.prototype.dropItemRate = function() {
        return _Game_Enemy_dropItemRate.call(this) * rateFor('dropRate') / 100;
    };

    // Separate damage dealt by enemies and by actors, after the game's formula.
    var _Game_Action_makeDamageValue = Game_Action.prototype.makeDamageValue;
    Game_Action.prototype.makeDamageValue = function(target, critical) {
        var value = _Game_Action_makeDamageValue.call(this, target, critical);
        if (value <= 0) return value;
        var subject = this.subject();
        if (subject && subject.isEnemy() && target && target.isActor()) {
            value *= rateFor('enemyDamageRate') / 100;
        } else if (subject && subject.isActor() && target && target.isEnemy()) {
            value *= rateFor('actorDamageRate') / 100;
        }
        return Math.round(value);
    };

    // Add the preset cycle as a native YEP_OptionsCore custom option.
    if (Imported.YEP_OptionsCore && Yanfly && Yanfly.Param &&
            Array.isArray(Yanfly.Param.OptionsCategories)) {
        var categories = Yanfly.Param.OptionsCategories;
        var category = categories.filter(function(entry) {
            return /general/i.test(String(entry.Name || '').replace(/\\i\[\d+\]/g, ''));
        })[0] || categories[0];
        if (category) {
            category.OptionsList = category.OptionsList || [];
            var optionName = String(parameters['Option Name'] || 'Difficulty');
            var optionSymbol = 'heroDifficultyId';
            var option = {
                Name: optionName,
                HelpDesc: JSON.stringify(String(parameters['Option Help'] ||
                    'Changes enemy strength, rewards, and other difficulty rates.')),
                Symbol: optionSymbol,
                ShowHide: JSON.stringify('show = true;'),
                Enable: JSON.stringify('enabled = true;'),
                Ext: JSON.stringify('ext = 0;'),
                MakeCommandCode: JSON.stringify('this.addCommand(name, symbol, enabled, ext);'),
                DrawItemCode: JSON.stringify([
                    'var rect = this.itemRectForText(index);',
                    'var statusWidth = this.statusWidth();',
                    'var titleWidth = rect.width - statusWidth;',
                    'this.resetTextColor();',
                    'this.changePaintOpacity(this.isCommandEnabled(index));',
                    'this.drawOptionsName(index);',
                    'var level = HERO.Difficulty.current();',
                    'this.drawText(level ? level.name : "None", titleWidth, rect.y, statusWidth, "center");'
                ].join('\n')),
                ProcessOkCode: JSON.stringify([
                    'var levels = HERO.Difficulty.levels;',
                    'var current = HERO.Difficulty.currentId();',
                    'var index = levels.map(function(level) { return level.id; }).indexOf(current);',
                    'var next = levels[(index + 1 + levels.length) % levels.length];',
                    'if (next) this.changeValue(symbol, next.id);'
                ].join('\n')),
                CursorRightCode: JSON.stringify([
                    'var levels = HERO.Difficulty.levels;',
                    'var current = HERO.Difficulty.currentId();',
                    'var index = levels.map(function(level) { return level.id; }).indexOf(current);',
                    'var next = levels[(index + 1 + levels.length) % levels.length];',
                    'if (next) this.changeValue(symbol, next.id);',
                    'this.updateHelp();'
                ].join('\n')),
                CursorLeftCode: JSON.stringify([
                    'var levels = HERO.Difficulty.levels;',
                    'var current = HERO.Difficulty.currentId();',
                    'var index = levels.map(function(level) { return level.id; }).indexOf(current);',
                    'var previous = levels[(index - 1 + levels.length) % levels.length];',
                    'if (previous) this.changeValue(symbol, previous.id);',
                    'this.updateHelp();'
                ].join('\n')),
                DefaultConfigCode: JSON.stringify('ConfigManager[symbol] = HERO.Difficulty.currentId();'),
                SaveConfigCode: JSON.stringify('config[symbol] = ConfigManager[symbol];'),
                LoadConfigCode: JSON.stringify('ConfigManager[symbol] = config[symbol] || HERO.Difficulty.currentId();')
            };
            category.OptionsList.push(option);
            Yanfly.Param.OptionsSymbols[optionSymbol] = {
                SaveConfigCode: option.SaveConfigCode,
                LoadConfigCode: option.LoadConfigCode
            };
        }
    }

    // YEP_OptionsCore stores HelpDesc as static text. Replace it for this one
    // option at display time so the selected preset can explain itself.
    if (Imported.YEP_OptionsCore && Window_Options.prototype.updateHelp) {
        var _Window_Options_updateHelp = Window_Options.prototype.updateHelp;
        Window_Options.prototype.updateHelp = function() {
            _Window_Options_updateHelp.call(this);
            if (!this._helpWindow || this.index() < 0) return;
            if (this.commandSymbol(this.index()) !== 'heroDifficultyId') return;
            var level = selectedLevel();
            this._helpWindow.setText(level && level.description ?
                level.description : String(parameters['Option Help'] || ''));
        };
    }
})();
