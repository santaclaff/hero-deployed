/*:
 * @plugindesc v1.0 Shows Character Creator EX faces in YEP Battle Status Window.
 * @author HERO
 *
 * Place below YEP_BattleStatusWindow and SRD_CharacterCreatorEX.
 */
(function() {
    'use strict';
    var cceActive = Imported['SumRndmDde Character Creator EX'];
    if (!cceActive || !Imported.YEP_BattleStatusWindow) return;

    var _drawStatusFace = Window_BattleStatus.prototype.drawStatusFace;
    Window_BattleStatus.prototype.drawStatusFace = function(index) {
        var actor = $gameParty.battleMembers()[index];
        if (!actor || !actor.hasSetImage || !actor.hasSetImage() ||
            !actor.getCreatorBitmapFace || !this._faceContents || !this._faceContents.bitmap) {
            _drawStatusFace.call(this, index);
            return;
        }

        var rect = this.itemRect(index);
        var width = Math.min(rect.width - 8, Window_Base._faceWidth);
        var height = Math.min(rect.height - 8, Window_Base._faceHeight);
        var x = rect.x + rect.width - width - 6;
        var y = rect.y + 4;
        var bitmap = actor.getCreatorBitmapFace();
        if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
            this._faceContents.bitmap.blt(bitmap, 0, 0,
                Window_Base._faceWidth, Window_Base._faceHeight,
                x, y, width, height);
        }
    };

    // YEP CTB builds its turn-order portraits directly from faceName(),
    // bypassing Window_Base.drawActorFace and CCE's generated-face override.
    if (typeof Window_CTBIcon !== 'undefined') {
        var _updateBattler = Window_CTBIcon.prototype.updateBattler;
        Window_CTBIcon.prototype.updateBattler = function() {
            var previousBattler = this._battler;
            _updateBattler.call(this);
            if (this._battler !== previousBattler && this._battler &&
                this._battler.isActor && this._battler.isActor() &&
                this._battler.hasSetImage && this._battler.hasSetImage() &&
                this._battler.getCreatorBitmapFace) {
                this._image = this._battler.getCreatorBitmapFace();
                this._redraw = true;
            }
        };

        var _redrawActorFace = Window_CTBIcon.prototype.redrawActorFace;
        Window_CTBIcon.prototype.redrawActorFace = function() {
            if (!this._battler || !this._battler.hasSetImage ||
                !this._battler.hasSetImage() || !this._battler.getCreatorBitmapFace) {
                _redrawActorFace.call(this);
                return;
            }
            var bitmap = this._image;
            if (!bitmap || bitmap.width <= 0 || bitmap.height <= 0) return;
            var dw = this.contents.width - 8;
            var dh = this.contents.height - 8;
            this.contents.blt(bitmap, 0, 0,
                Window_Base._faceWidth, Window_Base._faceHeight,
                4, 4, dw, dh);
        };
    }
})();
