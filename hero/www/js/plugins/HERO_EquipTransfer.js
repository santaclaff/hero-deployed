/*:
 * @plugindesc v1.00 Lists other party members' equipped gear in the equip menu and transfers it when selected.
 * @author HERO
 *
 * Requires YEP_EquipCore. Place below YEP_EquipCore.
 */
(function() {
    'use strict';

    var _makeItemList = Window_EquipItem.prototype.makeItemList;
    Window_EquipItem.prototype.makeItemList = function() {
        _makeItemList.call(this);
        this._transferSources = {};
        if (!this._actor) return;

        var party = $gameParty.members();
        var equipped = [];
        for (var a = 0; a < party.length; a++) {
            var owner = party[a];
            if (owner === this._actor) continue;
            var equips = owner.equips();
            for (var slot = 0; slot < equips.length; slot++) {
                var item = equips[slot];
                if (!item || !this.includes(item)) continue;
                var entry = equipped.filter(function(row) { return row.item === item; })[0];
                if (!entry) {
                    entry = { item: item, sources: [] };
                    equipped.push(entry);
                }
                entry.sources.push({ actor: owner, slotId: slot });
            }
        }

        // Add transfer items before sorting so the shared inventory sorter can
        // order both available and equipped gear the same way. Then partition
        // by availability while preserving that sorted order within each group.
        for (var e = 0; e < equipped.length; e++) {
            if (this._data.indexOf(equipped[e].item) < 0) {
                this._data.push(equipped[e].item);
            }
        }
        if (window.GPT_InventoryQoL && GPT_InventoryQoL.sortItems) {
            GPT_InventoryQoL.sortItems(this._data);
        }

        var available = [];
        var heldByOthers = [];
        var removeItems = [];
        for (var d = 0; d < this._data.length; d++) {
            var listedItem = this._data[d];
            if (listedItem === null) {
                removeItems.push(listedItem);
                continue;
            }
            var sourceEntry = equipped.filter(function(row) { return row.item === listedItem; })[0];
            if (sourceEntry) {
                heldByOthers.push(listedItem);
            } else {
                available.push(listedItem);
            }
        }

        this._data = available.concat(heldByOthers, removeItems);
        // Rebuild transfer indexes after the stable availability partition.
        for (var e = 0; e < equipped.length; e++) {
            var transferEntry = equipped[e];
            var finalIndex = this._data.indexOf(transferEntry.item);
            if (finalIndex >= 0) this._transferSources[finalIndex] = transferEntry.sources;
        }
    };

    var _drawItem = Window_EquipItem.prototype.drawItem;
    Window_EquipItem.prototype.drawItem = function(index) {
        _drawItem.call(this, index);
        var sources = this._transferSources && this._transferSources[index];
        if (!sources || !sources.length) return;
        var rect = this.itemRect(index);
        var owners = [];
        var item = this._data[index];
        var party = $gameParty.members();
        for (var a = 0; a < party.length; a++) {
            if (party[a] !== this._actor && party[a].equips().indexOf(item) >= 0) owners.push(party[a]);
        }
        if (!owners.length) owners.push(sources[0].actor);

        var right = rect.x + rect.width - this.textPadding();
        var oldFontSize = this.contents.fontSize;
        this.contents.fontSize = 20;
        var countWidth = this.textWidth('x' + owners.length) + 2;
        var faceSize = 24;
        var facesWidth = faceSize * owners.length;
        var x = right - countWidth - facesWidth - 4;
        this.contents.clearRect(x, rect.y, right - x, rect.height);
        for (var i = 0; i < owners.length; i++) {
            var owner = owners[i];
            var bitmap;
            var sx = 0;
            var sy = 0;
            if (owner.hasSetImage && owner.hasSetImage() && owner.getCreatorBitmapFace) {
                bitmap = owner.getCreatorBitmapFace();
            } else {
                bitmap = ImageManager.loadFace(owner.faceName());
                sx = owner.faceIndex() % 4 * Window_Base._faceWidth;
                sy = Math.floor(owner.faceIndex() / 4) * Window_Base._faceHeight;
            }
            if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
                this.contents.blt(bitmap, sx, sy, Window_Base._faceWidth, Window_Base._faceHeight,
                    x + i * faceSize, rect.y + 2, faceSize, faceSize);
            }
        }
        this.drawText('x' + owners.length, right - countWidth, rect.y, countWidth, 'right');
        this.contents.fontSize = oldFontSize;
    };

    Window_SkillStatus.prototype.refresh = function() {
        this.contents.clear();
        if (!this._actor) return;

        var hintHeight = 36;
        var contentHeight = this.contentsHeight();
        var infoHeight = contentHeight - hintHeight;
        var xpad = Window_Base._faceWidth + (2 * Yanfly.Param.TextPadding);
        var statusWidth = this.contentsWidth() - xpad - this.textPadding();
        var statusY = infoHeight / 2 - this.lineHeight() * 1.5;
        var faceY = Math.max(0, Math.floor((infoHeight - Window_Base._faceHeight) / 2));

        this.drawActorFace(this._actor, 0, faceY,
            Window_Base._faceWidth, Window_Base._faceHeight);
        this.drawActorSimpleStatus(this._actor, xpad, statusY, statusWidth);

        this.contents.fontSize = 18;
        this.changeTextColor(this.systemColor());
        this.drawText('\u2190 Q   Change Actor   W \u2192', 0,
            contentHeight - hintHeight, this.contentsWidth() - this.textPadding(), 'right');
        this.resetFontSettings();
        this.resetTextColor();
    };

    var _onItemOk = Scene_Equip.prototype.onItemOk;
    Scene_Equip.prototype.onItemOk = function() {
        var itemWindow = this._itemWindow;
        var sources = itemWindow && itemWindow._transferSources && itemWindow._transferSources[itemWindow.index()];
        var item = itemWindow && itemWindow.item();
        if (sources && sources.length && item && this.actor() && this.actor().canEquip(item)) {
            for (var i = 0; i < sources.length; i++) {
                var fromActor = sources[i].actor;
                var fromSlot = sources[i].slotId;
                if (fromActor.equips()[fromSlot] !== item) continue;
                if (!fromActor.changeEquip(fromSlot, null)) {
                    continue;
                }
                break;
            }
        }
        _onItemOk.call(this);
    };
})();
