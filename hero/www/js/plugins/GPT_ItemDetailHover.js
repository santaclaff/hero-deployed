/*:
 * @plugindesc v1.0 Shows detailed item, equipment, and skill information on hover in menus and shops.
 * @author GPT
 *
 * @help
 * Place this plugin below the project's item, equipment, shop, rarity, and
 * status plugins. Hover item names in the Item, Equip, Shop, and Synthesis
 * scenes to see a detailed tooltip. The mouse wheel scrolls long tooltips.
 */

(function() {
    'use strict';

    var mouseX = 0;
    var mouseY = 0;
    var currentScene = null;
    var _TouchInput_onMouseMove = TouchInput._onMouseMove;
    TouchInput._onMouseMove = function(event) {
        _TouchInput_onMouseMove.call(this, event);
        mouseX = Graphics.pageToCanvasX(event.pageX);
        mouseY = Graphics.pageToCanvasY(event.pageY);
    };

    function rarityColor(window, item) {
        // Keep in sync with Rarity.js so tooltip names match the lists.
        var colors = { 1: 25, 2: 24, 3: 3, 4: 1, 5: 30, 6: 20, 7: 14 };
        var rarity = item && item.meta ? Number(item.meta.itemRarity) : 0;
        return colors[rarity] ? window.textColor(colors[rarity]) : window.normalColor();
    }

    function sign(value) {
        value = Number(value) || 0;
        return value > 0 ? '+' + value : String(value);
    }

    function percent(value) {
        var amount = Math.round(Number(value) * 10000) / 100;
        return (amount > 0 ? '+' : '') + amount + '%';
    }

    function skillById(id) {
        return id > 0 && $dataSkills ? $dataSkills[id] : null;
    }

    function skillByName(name) {
        if (DataManager.getSkillIdFromHandedTag) {
            var id = DataManager.getSkillIdFromHandedTag(name);
            if (id) return skillById(id);
        }
        var normalized = String(name || '').trim().toLowerCase();
        for (var i = 1; i < $dataSkills.length; i++) {
            if ($dataSkills[i] && $dataSkills[i].name.toLowerCase() === normalized) {
                return $dataSkills[i];
            }
        }
        return null;
    }

    function skillDetails(item) {
        var results = [];
        var seen = {};
        function add(skillId, label) {
            var skill = skillById(Number(skillId));
            if (!skill || seen[skill.id]) return;
            seen[skill.id] = true;
            results.push({ skill: skill, label: label });
        }
        var traits = item.traits || [];
        for (var i = 0; i < traits.length; i++) {
            if (traits[i].code === Game_BattlerBase.TRAIT_SKILL_ADD) {
            add(traits[i].dataId, 'Added Skill');
            }
        }
        var effects = item.effects || [];
        for (var j = 0; j < effects.length; j++) {
            if (effects[j].code === Game_Action.EFFECT_LEARN_SKILL) {
            add(effects[j].dataId, 'Added Skill');
            }
        }
        var note = item.note || '';
        var addSkillRe = /<Add Skill:\s*(\d+|[^>]+)>/ig;
        var match;
        while ((match = addSkillRe.exec(note))) {
            var skill = /^\d+$/.test(match[1]) ? skillById(Number(match[1])) : skillByName(match[1]);
            if (skill && !seen[skill.id]) {
                seen[skill.id] = true;
                results.push({ skill: skill, label: 'Added Skill' });
            }
        }
        if (DataManager.isWeapon(item)) {
            var replaces = [
                ['Attack', item.handedReplaceAttack],
                ['Guard', item.handedReplaceGuard],
                ['Handed Replace', item.handedReplaceAuto]
            ];
            for (var k = 0; k < replaces.length; k++) {
                if (replaces[k][1] > 0) add(replaces[k][1], replaces[k][0] === 'Handed Replace' ? replaces[k][0] : 'Replace ' + replaces[k][0]);
            }
            // Support handed-replace tags even when the two-handed parser is absent.
            var replaceRe = /<Handed Replace(?:\s+(Attack|Guard))?:\s*([^>]+)>/ig;
            while ((match = replaceRe.exec(note))) {
                var replacedSkill = skillByName(match[2]);
                if (replacedSkill && !seen[replacedSkill.id]) {
                    seen[replacedSkill.id] = true;
                    results.push({ skill: replacedSkill, label: match[1] ? 'Replace ' + match[1] : 'Handed Replace' });
                }
            }
        }
        return results;
    }

    function skillPower(skill) {
        var definitions = [
            ['Physical Power', skill.physicalPowerText],
            ['Physical Spellblade Power', skill.physicalSpellbladePowerText],
            ['Spellblade Power', skill.spellbladePowerText],
            ['Magical Spellblade Power', skill.magicalSpellbladePowerText],
            ['Magical Power', skill.magicalPowerText]
        ];
        for (var i = 0; i < definitions.length; i++) {
            if (definitions[i][1] !== undefined && definitions[i][1] !== '') {
                return definitions[i][0] + ': ' + definitions[i][1];
            }
        }
        var patterns = [
            /<(Physical Spellblade Power|Magical Spellblade Power|Spellblade Power|Physical Power|Magical Power):\s*([^>]+)>/i
        ];
        for (var j = 0; j < patterns.length; j++) {
            var match = (skill.note || '').match(patterns[j]);
            if (match && String(match[2]).trim() !== '0') return match[1] + ': ' + match[2].trim();
        }
        return '';
    }

    function traitNames(code, index) {
        var fallback = {
            xparam: ['Hit Rate', 'Evasion Rate', 'Critical Hit Rate', 'Critical Evasion Rate', 'Magic Evasion Rate', 'Magic Reflect Rate', 'Counter Rate', 'HP Regen Rate', 'MP Regen Rate', 'TP Regen Rate'],
            sparam: ['Aggro Rate', 'Guard Effect', 'Recovery Effect', 'Pharmacology Effect', 'MP Cost Rate', 'TP Charge Rate', 'Physical Damage Rate', 'Magical Damage Rate', 'Floor Damage Rate', 'Experience Rate']
        };
        if (Yanfly && Yanfly.Param) {
            var key = code === 22 ? 'StatusAttr_' : 'StatusAttr_';
            var shortNames = code === 22 ? ['hit','eva','cri','cev','mev','mrf','cnt','hrg','mrg','trg'] : ['tgr','grd','rec','pha','mcr','tcr','pdr','mdr','fdr','exr'];
            var configured = Yanfly.Param[key + shortNames[index]];
            if (configured) return configured;
        }
        return code === 22 ? fallback.xparam[index] : fallback.sparam[index];
    }

    function effectDescriptions(item) {
        var rows = [];
        var effects = item.effects || [];
        var i;
        for (i = 0; i < effects.length; i++) {
            var e = effects[i];
            var param = TextManager.param(e.dataId);
            var state = $dataStates[e.dataId];
            var text = '';
            switch (e.code) {
            case Game_Action.EFFECT_RECOVER_HP:
                if (!e.value1 && !e.value2) break;
                text = 'Recover HP: ' + (e.value1 ? percent(e.value1) : '') + (e.value2 ? ' ' + sign(e.value2) : '');
                break;
            case Game_Action.EFFECT_RECOVER_MP:
                if (!e.value1 && !e.value2) break;
                text = 'Recover MP: ' + (e.value1 ? percent(e.value1) : '') + (e.value2 ? ' ' + sign(e.value2) : '');
                break;
            case Game_Action.EFFECT_GAIN_TP:
                if (!e.value1) break;
                text = 'Recover TP: ' + sign(e.value1);
                break;
            case Game_Action.EFFECT_ADD_STATE:
                text = 'Add State: ' + (state ? state.name : 'State ' + e.dataId) + ' (' + Math.round(e.value1 * 100) + '%)';
                break;
            case Game_Action.EFFECT_REMOVE_STATE:
                text = 'Remove State: ' + (state ? state.name : 'State ' + e.dataId);
                break;
            case Game_Action.EFFECT_ADD_BUFF:
                text = 'Add Buff: ' + param + ' (' + e.value1 + ' turns)';
                break;
            case Game_Action.EFFECT_ADD_DEBUFF:
                text = 'Add Debuff: ' + param + ' (' + e.value1 + ' turns)';
                break;
            case Game_Action.EFFECT_REMOVE_BUFF:
                text = 'Remove Buff: ' + param;
                break;
            case Game_Action.EFFECT_REMOVE_DEBUFF:
                text = 'Remove Debuff: ' + param;
                break;
            case Game_Action.EFFECT_SPECIAL:
                if (e.dataId === Game_Action.SPECIAL_EFFECT_ESCAPE) text = 'Escape';
                break;
            case Game_Action.EFFECT_GROW:
                text = 'Permanently increase ' + param + ' by ' + sign(e.value1);
                break;
            case Game_Action.EFFECT_LEARN_SKILL:
                text = 'Added Skill: ' + (skillById(e.dataId) ? skillById(e.dataId).name : 'Skill ' + e.dataId);
                break;
            case Game_Action.EFFECT_COMMON_EVENT:
                break;
            default:
                // Unknown effect codes are implementation details, not useful
                // player-facing item information.
                break;
            }
            if (text.replace(/[:\s%()+-]/g, '')) rows.push(text);
        }
        return rows;
    }

    function makeLines(window, item) {
        var quantitySuffix = DataManager.isItem(item) ? ' (x' + $gameParty.numItems(item) + ')' : '';
        var lines = [{ text: item.name, color: rarityColor(window, item), size: 20, itemName: true, quantitySuffix: quantitySuffix }];
        var description = String(item.description || '').split(/\n/);
        for (var d = 0; d < description.length; d++) {
            if (description[d]) lines.push({ text: description[d], color: window.normalColor() });
        }
        if (DataManager.isItem(item) && item.effects && item.effects.length) {
            var effects = effectDescriptions(item);
            if (effects.length) {
                addSection(lines, 'Effects', window);
                for (var e = 0; e < effects.length; e++) {
                    var effectParts = effects[e].match(/^([^:]+):\s*(.*)$/);
                    if (effectParts) addPropertyLine(lines, effectParts[1], effectParts[2], window);
                    else lines.push({ text: effects[e], color: window.normalColor() });
                }
            }
        }
        if (DataManager.isWeapon(item) || DataManager.isArmor(item)) {
            addSection(lines, 'Stats', window);
            var params = item.params || [];
            for (var p = 0; p < params.length; p++) {
                if (Number(params[p])) addPropertyLine(lines, TextManager.param(p), sign(params[p]), window, 0, false);
            }
            var traits = item.traits || [];
            var xparams = [];
            var sparams = [];
            for (var t = 0; t < traits.length; t++) {
                if (traits[t].code === Game_BattlerBase.TRAIT_XPARAM) xparams[traits[t].dataId] = (xparams[traits[t].dataId] || 0) + traits[t].value;
                if (traits[t].code === Game_BattlerBase.TRAIT_SPARAM) sparams[traits[t].dataId] = (sparams[traits[t].dataId] === undefined ? 1 : sparams[traits[t].dataId]) * traits[t].value;
            }
            for (var x = 0; x < 10; x++) {
                if (xparams[x]) addPropertyLine(lines, traitNames(22, x), percent(xparams[x]), window, 0, false);
                if (sparams[x] !== undefined && Math.abs(sparams[x] - 1) > 0.0001) addPropertyLine(lines, traitNames(23, x), percent(sparams[x] - 1), window, 0, false);
            }
            if (item._retRate) addPropertyLine(lines, Yanfly.Param.StatusAttr_ret || 'Retaliation Rate', percent(item._retRate), window, 0, false);
            if (item.flatHpRegen) addPropertyLine(lines, Yanfly.Param.StatusAttr_fhpr || 'Flat HP Regen', sign(item.flatHpRegen), window, 0, false);
            if (item.flatMpRegen) addPropertyLine(lines, Yanfly.Param.StatusAttr_fmpr || 'Flat MP Regen', sign(item.flatMpRegen), window, 0, false);
        }
        var skills = skillDetails(item);
        if (skills.length) {
            addSection(lines, 'Skills', window);
            for (var s = 0; s < skills.length; s++) addSkillLines(lines, skills[s], window);
        }
        return lines;
    }

    function addSection(lines, title, window) {
        lines.push({ text: title, color: window.systemColor(), size: 18, section: true });
    }

    function addPropertyLine(lines, label, value, window, indent, labelFirst) {
        var separator = labelFirst === false ? ' ' : ': ';
        var text = labelFirst === false ? value + separator + label : label + separator + value;
        lines.push({
            text: text,
            color: window.normalColor(),
            label: label,
            value: value,
            separator: separator,
            labelFirst: labelFirst !== false,
            indent: indent || 0
        });
    }

    function addSkillLines(lines, entry, window) {
        var skill = entry.skill;
        lines.push({ text: entry.label + ': ' + skill.name, color: rarityColor(window, skill), size: 17, indent: 1 });
        var desc = String(skill.description || '').split(/\n/);
        for (var d = 0; d < desc.length; d++) if (desc[d]) lines.push({ text: desc[d], color: window.normalColor(), indent: 1 });
        var values = [
            ['MP Cost', skill.mpCost], ['TP Cost', skill.tpCost], ['TP Gain', skill.tpGain],
            ['Warmup', skill.warmup], ['Cooldown', skill.cooldown && skill.cooldown[skill.id]]
        ];
        for (var i = 0; i < values.length; i++) {
            if (Number(values[i][1]) > 0) addPropertyLine(lines, values[i][0], String(values[i][1]), window, 1, true);
        }
        var power = skillPower(skill);
        if (power && power.replace(/:\s*0$/, '')) {
            var powerParts = power.match(/^([^:]+):\s*(.*)$/);
            if (powerParts) addPropertyLine(lines, powerParts[1], powerParts[2], window, 1, true);
            else lines.push({ text: power, color: window.normalColor(), indent: 1 });
        }
    }

    function wrapText(window, text, maxWidth) {
        var result = [];
        var chunks = String(text).split(/\s+/);
        var line = '';
        for (var i = 0; i < chunks.length; i++) {
            var candidate = line ? line + ' ' + chunks[i] : chunks[i];
            if (line && window.textWidth(candidate) > maxWidth) {
                result.push(line);
                line = chunks[i];
            } else {
                line = candidate;
            }
        }
        if (line) result.push(line);
        return result;
    }

    function Window_ItemDetailTooltip() {
        this.initialize.apply(this, arguments);
    }

    Window_ItemDetailTooltip.prototype = Object.create(Window_Base.prototype);
    Window_ItemDetailTooltip.prototype.constructor = Window_ItemDetailTooltip;
    Window_ItemDetailTooltip.prototype.standardPadding = function() {
        return 12;
    };
    Window_ItemDetailTooltip.prototype.standardFontSize = function() {
        return 18;
    };
    Window_ItemDetailTooltip.prototype.lineHeight = function() {
        return 22;
    };
    Window_ItemDetailTooltip.prototype.initialize = function() {
        this._item = null;
        this._scrollY = 0;
        this._maxScrollY = 0;
        this._scrollCue = null;
        this._cueBaseY = 0;
        var width = Math.min(440, Graphics.boxWidth - 24);
        this._maxTooltipHeight = Math.min(Math.floor(Graphics.boxHeight * 0.58), Graphics.boxHeight - 24);
        var height = Math.min(100, this._maxTooltipHeight);
        Window_Base.prototype.initialize.call(this, 0, 0, width, height);
        this.opacity = 0;
        this.backOpacity = 0;
        this.createDetailPanel();
        this.hide();
    };
    Window_ItemDetailTooltip.prototype.createDetailPanel = function() {
        this._detailPanel = new Sprite(new Bitmap(this.width, this.height));
        var contentsIndex = this.children.indexOf(this._windowContentsSprite);
        this.addChildAt(this._detailPanel, Math.max(0, contentsIndex));

        var cueBitmap = new Bitmap(this.width, 28);
        cueBitmap.fontFace = this.standardFontFace();
        cueBitmap.fontSize = 12;
        cueBitmap.textColor = '#FFFFFF';
        var cueText = 'Scroll down';
        var cueTextWidth = cueBitmap.measureTextWidth(cueText);
        var cueGroupWidth = cueTextWidth + 20;
        var cueGroupX = Math.floor((cueBitmap.width - cueGroupWidth) / 2);
        cueBitmap.drawText(cueText, cueGroupX + 18, 2, cueTextWidth + 2, 23, 'left');
        for (var row = 0; row < 7; row++) {
            var halfWidth = 7 - row;
            cueBitmap.fillRect(cueGroupX + 5 - halfWidth, 8 + row, halfWidth * 2 + 1, 1, '#FFFFFF');
        }
        this._scrollCue = new Sprite(cueBitmap);
        this._scrollCue.visible = false;
        this._bottomCover = new Sprite(new Bitmap(Math.max(1, this.width - 2), 1));
        this._bottomCover.visible = false;
        var contentIndex = this.children.indexOf(this._windowContentsSprite);
        this.addChildAt(this._bottomCover, contentIndex + 1);
        this.addChild(this._scrollCue);
        this.drawDetailPanel();
    };
    Window_ItemDetailTooltip.prototype.drawDetailPanel = function() {
        var bitmap = new Bitmap(this.width, this.height);
        bitmap.paintOpacity = 215;
        bitmap.fillRect(0, 0, this.width, this.height, '#000000');
        bitmap.paintOpacity = 255;
        bitmap.fillRect(0, 0, this.width, 1, '#FFFFFF');
        bitmap.fillRect(0, this.height - 1, this.width, 1, '#FFFFFF');
        bitmap.fillRect(0, 0, 1, this.height, '#FFFFFF');
        bitmap.fillRect(this.width - 1, 0, 1, this.height, '#FFFFFF');
        this._detailPanel.bitmap = bitmap;
        this._cueBaseY = this.height - this.padding - this._scrollCue.bitmap.height;
        this._scrollCue.x = 0;
        this._scrollCue.y = this._cueBaseY;
        var coverHeight = Math.max(1, this.height - this._cueBaseY - 1);
        var coverBitmap = new Bitmap(Math.max(1, this.width - 2), coverHeight);
        coverBitmap.fillRect(0, 0, coverBitmap.width, coverBitmap.height, '#000000');
        this._bottomCover.bitmap = coverBitmap;
        this._bottomCover.x = 1;
        this._bottomCover.y = this._cueBaseY;
    };
    Window_ItemDetailTooltip.prototype.setItem = function(item) {
        if (this._item === item) return;
        this._item = item;
        this._scrollY = 0;
        this.refresh();
    };
    Window_ItemDetailTooltip.prototype.refresh = function() {
        this.contents.clear();
        if (!this._item) return;
        this.resetFontSettings();
        var lines = makeLines(this, this._item);
        var wrapped = [];
        var maxWidth = this.contentsWidth() - 12;
        for (var i = 0; i < lines.length; i++) {
            var line = lines[i];
            this.contents.fontSize = line.size || this.standardFontSize();
            var indent = (line.indent || 0) * 12;
            if (line.itemName && line.quantitySuffix) {
                var nameWidth = maxWidth - indent - this.textWidth(line.quantitySuffix);
                var nameParts = wrapText(this, line.text, Math.max(1, nameWidth));
                for (var n = 0; n < nameParts.length; n++) {
                    wrapped.push({
                        text: nameParts[n], color: line.color, size: line.size, indent: indent,
                        itemName: true, quantitySuffix: n === nameParts.length - 1 ? line.quantitySuffix : ''
                    });
                }
                continue;
            }
            var parts = line.label ? [line.text] : wrapText(this, line.text, maxWidth - indent);
            for (var j = 0; j < parts.length; j++) {
                wrapped.push({
                    text: parts[j], color: line.color, size: line.size, indent: indent,
                    section: line.section, label: line.label, value: line.value,
                    separator: line.separator, labelFirst: line.labelFirst
                });
            }
        }
        var lineHeight = this.lineHeight();
        var naturalHeight = wrapped.length * lineHeight + 8;
        // The cue overlays a masked bottom strip, so it does not inflate the
        // tooltip. Show it only when the content exceeds the capped window.
        var desiredHeight = Math.max(80, naturalHeight + this.padding * 2);
        var needsScroll = desiredHeight > this._maxTooltipHeight;
        var targetHeight = Math.min(this._maxTooltipHeight, desiredHeight);
        if (this.height !== targetHeight) {
            this.height = targetHeight;
            this.drawDetailPanel();
        }
        var viewportHeight = this.contentsHeight();
        var contentHeight = Math.max(viewportHeight, naturalHeight);
        this.contents = new Bitmap(this.contentsWidth(), contentHeight);
        this._windowContentsSprite.bitmap = this.contents;
        var y = 0;
        for (var k = 0; k < wrapped.length; k++) {
            var row = wrapped[k];
            this.contents.fontSize = row.size || this.standardFontSize();
            if (row.section) this.contents.fillRect(0, y + lineHeight - 3, this.contentsWidth(), 1, this.normalColor());
            var drawX = 6 + row.indent;
            var drawWidth = this.contentsWidth() - 12 - row.indent;
            if (row.itemName) {
                this.changeTextColor(row.color || this.normalColor());
                this.drawText(row.text, drawX, y, drawWidth, 'left');
                drawX += this.textWidth(row.text);
                if (row.quantitySuffix) {
                    this.changeTextColor(this.normalColor());
                    this.drawText(row.quantitySuffix, drawX, y, Math.max(0, drawWidth - this.textWidth(row.text)), 'left');
                }
            } else if (row.label) {
                if (row.labelFirst) {
                    var prefix = row.label + row.separator;
                    this.changeTextColor(this.systemColor());
                    this.drawText(prefix, drawX, y, drawWidth, 'left');
                    drawX += this.textWidth(prefix);
                    this.changeTextColor(this.normalColor());
                    this.drawText(row.value, drawX, y, Math.max(0, drawWidth - this.textWidth(prefix)), 'left');
                } else {
                    this.changeTextColor(this.normalColor());
                    this.drawText(row.value, drawX, y, drawWidth, 'left');
                    drawX += this.textWidth(row.value + row.separator);
                    this.changeTextColor(this.systemColor());
                    this.drawText(row.label, drawX, y, Math.max(0, drawWidth - this.textWidth(row.value + row.separator)), 'left');
                }
            } else {
                this.changeTextColor(row.color || this.normalColor());
                this.drawText(row.text, drawX, y, drawWidth);
            }
            y += lineHeight;
        }
        this.resetFontSettings();
        this.origin.y = 0;
        var visibleContentHeight = Math.max(0, viewportHeight - this._scrollCue.bitmap.height);
        this._maxScrollY = needsScroll ? Math.max(0, contentHeight - visibleContentHeight) : 0;
        this._scrollCue.visible = this._maxScrollY > 0;
        this._bottomCover.visible = this._scrollCue.visible;
    };
    Window_ItemDetailTooltip.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        if (this.visible && TouchInput.wheelY >= 20) this.scrollBy(1);
        if (this.visible && TouchInput.wheelY <= -20) this.scrollBy(-1);
        if (this._scrollCue && this._scrollCue.visible) this._scrollCue.y = this._cueBaseY + Math.sin(Graphics.frameCount / 8) * 2;
    };
    Window_ItemDetailTooltip.prototype.containsPoint = function(x, y) {
        return this.visible && x >= this.x && y >= this.y && x < this.x + this.width && y < this.y + this.height;
    };

    var _Window_Selectable_processWheel = Window_Selectable.prototype.processWheel;
    Window_Selectable.prototype.processWheel = function() {
        var scene = SceneManager._scene;
        var tooltip = scene && scene._itemDetailTooltip;
        var x = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.x : mouseX;
        var y = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.y : mouseY;
        if (tooltip && tooltip.containsPoint(x, y)) return;
        _Window_Selectable_processWheel.call(this);
    };

    // Consume Up/Down at the selectable-window input stage. Scene updates run
    // too late to prevent the focused equipment/item list from moving.
    var _Window_Selectable_processCursorMove = Window_Selectable.prototype.processCursorMove;
    Window_Selectable.prototype.processCursorMove = function() {
        var scene = SceneManager._scene;
        var tooltip = scene && scene._itemDetailTooltip;
        var x = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.x : mouseX;
        var y = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.y : mouseY;
        if (tooltip && tooltip.containsPoint(x, y)) {
            if (this.active && scene._itemDetailScrollFrame !== Graphics.frameCount) {
                scene._itemDetailScrollFrame = Graphics.frameCount;
                if (Input.isRepeated('down')) tooltip.scrollBy(1);
                else if (Input.isRepeated('up')) tooltip.scrollBy(-1);
            }
            return;
        }
        _Window_Selectable_processCursorMove.call(this);
    };

    Window_ItemDetailTooltip.prototype.scrollBy = function(direction) {
        if (!this.visible || this._maxScrollY <= 0) return;
        this._scrollY = Math.max(0, Math.min(this._maxScrollY, this._scrollY + direction * this.lineHeight() * 2));
        this.origin.y = this._scrollY;
        var canScrollFurther = this._scrollY < this._maxScrollY;
        if (this._scrollCue) this._scrollCue.visible = canScrollFurther;
        if (this._bottomCover) this._bottomCover.visible = canScrollFurther;
    };
    Window_ItemDetailTooltip.prototype.setHoverPosition = function(x, y) {
        var margin = 12;
        this.x = Math.min(x + 18, Graphics.boxWidth - this.width - margin);
        this.y = Math.min(y + 18, Graphics.boxHeight - this.height - margin);
        this.x = Math.max(margin, this.x);
        this.y = Math.max(margin, this.y);
    };

    function visibleList(win) {
        return win && win.visible && win.openness > 0 && win.maxItems && win.maxItems() > 0;
    }

    function hitWindow(win, x, y) {
        var local = win.worldTransform.applyInverse(new PIXI.Point(x, y));
        return win.hitTest(local.x, local.y);
    }

    function objectAt(win, index) {
        if (!win || index < 0) return null;
        if (win instanceof Window_EquipSlot) {
            return win._actor && win._actor.equips()[index];
        }
        return win._data ? win._data[index] : null;
    }

    function hoverWindows(scene) {
        if (scene instanceof Scene_Item) return [scene._itemWindow];
        if (scene instanceof Scene_Equip) return [scene._itemWindow, scene._slotWindow];
        if (scene instanceof Scene_Shop) return [scene._buyWindow, scene._sellWindow];
        if (window.Scene_Synthesis && scene instanceof Scene_Synthesis) return [scene._listWindow];
        return [];
    }

    var _Scene_Base_update = Scene_Base.prototype.update;
    Scene_Base.prototype.update = function() {
        var tooltip = this._itemDetailTooltip;
        var x = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.x : mouseX;
        var y = TouchInput.isPressed() || TouchInput.isTriggered() ? TouchInput.y : mouseY;
        _Scene_Base_update.call(this);
        if (!(this instanceof Scene_Item) && !(this instanceof Scene_Equip) && !(this instanceof Scene_Shop) &&
                !(window.Scene_Synthesis && this instanceof Scene_Synthesis)) return;
        if (!this._itemDetailTooltip) {
            this._itemDetailTooltip = new Window_ItemDetailTooltip();
            this.addWindow(this._itemDetailTooltip);
        }
        var windows = hoverWindows(this);
        tooltip = this._itemDetailTooltip;
        var overTooltip = tooltip.containsPoint(x, y);
        var hoveredItem = null;
        for (var i = 0; i < windows.length; i++) {
            var win = windows[i];
            if (!visibleList(win)) continue;
            var index = hitWindow(win, x, y);
            if (index >= 0) {
                hoveredItem = objectAt(win, index);
                if (hoveredItem) break;
            }
        }
        // Keep the tooltip available while the pointer is over it so wheel
        // scrolling works, but let a real list row under it take over. This
        // prevents an old equipped-item tooltip from masking another row.
        var scrollingTooltip = overTooltip && Math.abs(TouchInput.wheelY) >= 20;
        if (scrollingTooltip || (overTooltip && !hoveredItem)) hoveredItem = tooltip._item;
        if (!hoveredItem) {
            tooltip.hide();
            tooltip.setItem(null);
            return;
        }
        var itemChanged = tooltip._item !== hoveredItem;
        tooltip.setItem(hoveredItem);
        if (!overTooltip || itemChanged) tooltip.setHoverPosition(x, y);
        tooltip.show();
        this._windowLayer.setChildIndex(tooltip, this._windowLayer.children.length - 1);
    };

})();
