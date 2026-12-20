/*:
 * @plugindesc v1.2 Shakes enemies and optional front-view actor faces on damage.
 *
 * @param Shake Duration
 * @type number
 * @min 1
 * @desc Frames to shake after a normal hit.
 * @default 30
 *
 * @param Shake Magnitude
 * @type number
 * @min 0
 * @decimals 2
 * @desc Maximum horizontal offset, in pixels, for a normal hit.
 * @default 5
 *
 * @param Critical Shake Multiplier
 * @type number
 * @min 1
 * @decimals 2
 * @desc Multiplies shake duration and magnitude when the hit is critical.
 * @default 2.5
 *
 * @param Shake Actor Faces
 * @type boolean
 * @on Enabled
 * @off Disabled
 * @desc Shake the damaged actor's face in the front-view battle status window.
 * @default true
 *
 * @param Flash Actor Faces
 * @type boolean
 * @on Enabled
 * @off Disabled
 * @desc Mirror target-flash animations on front-view actor faces.
 * @default true
 *
 * @help
 * Critical hits multiply both the shake duration and magnitude.
 * Enemies protected by YEP_AbsorptionBarrier do not shake.
 * Set the actor-face parameters to Disabled to turn off those effects.
 */

(function() {
    'use strict';

    var parameters = PluginManager.parameters('EnemyBattlerShake');

    function numberParameter(name, defaultValue) {
        var value = Number(parameters[name]);
        return isNaN(value) ? defaultValue : value;
    }

    var shakeDuration = Math.max(1, Math.floor(numberParameter('Shake Duration', 30)));
    var shakeMagnitude = Math.max(0, numberParameter('Shake Magnitude', 5));
    var criticalShakeMultiplier = Math.max(1,
        numberParameter('Critical Shake Multiplier', 2.5));
    var shakeActorFaces = String(parameters['Shake Actor Faces'] || 'true') === 'true';
    var flashActorFaces = String(parameters['Flash Actor Faces'] || 'true') === 'true';
    var useActorFaceSprites = shakeActorFaces || flashActorFaces;

    // Record a barrier before YEP_AbsorptionBarrier processes the damage. This
    // also catches hits that completely deplete the barrier.
    var _Game_Action_executeDamage = Game_Action.prototype.executeDamage;
    Game_Action.prototype.executeDamage = function(target, value) {
        target._enemyShakeBarrierWasActive = typeof target.barrierPoints === 'function' &&
            target.barrierPoints() > 0;
        _Game_Action_executeDamage.call(this, target, value);
    };

    var _Sprite_Enemy_update = Sprite_Enemy.prototype.update;
    Sprite_Enemy.prototype.update = function() {
        // Remove the previous frame's offset before the sprite updates normally.
        if (this._enemyShakeOffset) {
            this.x -= this._enemyShakeOffset;
            this._enemyShakeOffset = 0;
        }

        _Sprite_Enemy_update.call(this);

        if (this._enemyShakeDuration > 0) {
            this._enemyShakeOffset = (Math.random() * 2 - 1) *
                this._enemyShakeMagnitude;
            this.x += this._enemyShakeOffset;
            this._enemyShakeDuration--;
        }
    };

    // YEP_BattleStatusWindow draws all front-view faces onto one shared bitmap.
    // Give each face its own sprite so only the damaged actor's face can move.
    if (typeof Window_BattleStatus !== 'undefined') {
        var _Window_BattleStatus_createFaceContents =
            Window_BattleStatus.prototype.createFaceContents;
        Window_BattleStatus.prototype.createFaceContents = function() {
            _Window_BattleStatus_createFaceContents.call(this);
            this._enemyShakeFaceContainer = new Sprite();
            this._enemyShakeFaceContainer.move(this.standardPadding(),
                this.standardPadding());
            this.addChildAt(this._enemyShakeFaceContainer,
                Math.min(3, this.children.length));
        };

        var _Window_BattleStatus_drawAllFaces =
            Window_BattleStatus.prototype.drawAllFaces;
        Window_BattleStatus.prototype.drawAllFaces = function() {
            if (useActorFaceSprites && this._enemyShakeFaceContainer) {
                this._enemyShakeFaceContainer.removeChildren();
            }
            _Window_BattleStatus_drawAllFaces.call(this);
        };

        var _Window_BattleStatus_updateFaceContents =
            Window_BattleStatus.prototype.updateFaceContents;
        Window_BattleStatus.prototype.updateFaceContents = function() {
            _Window_BattleStatus_updateFaceContents.call(this);
            if (this._enemyShakeFaceContainer) {
                this._enemyShakeFaceContainer.visible = this._faceContents.visible;
            }
        };

        var _Window_BattleStatus_drawStatusFace =
            Window_BattleStatus.prototype.drawStatusFace;
        Window_BattleStatus.prototype.drawStatusFace = function(index) {
            if (!useActorFaceSprites || !this._enemyShakeFaceContainer) {
                _Window_BattleStatus_drawStatusFace.call(this, index);
                return;
            }
            var actor = $gameParty.battleMembers()[index];
            var rect = this.itemRect(index);
            var width = Math.min(rect.width - 8, Window_Base._faceWidth);
            var height = Math.min(rect.height - 8, Window_Base._faceHeight);
            this.createEnemyShakeActorFace(actor,
                rect.x + rect.width - width - 6, rect.y + 4, width, height);
        };

        Window_BattleStatus.prototype.createEnemyShakeActorFace = function(actor,
            x, y, width, height) {
            var faceWidth = Window_Base._faceWidth;
            var faceHeight = Window_Base._faceHeight;
            var sourceWidth = Math.min(width, faceWidth);
            var sourceHeight = Math.min(height, faceHeight);
            var sourceX;
            var sourceY;
            var faceBitmap;
            if (actor.hasSetImage && actor.hasSetImage() && actor.getCreatorBitmapFace) {
                faceBitmap = actor.getCreatorBitmapFace();
                sourceX = 0;
                sourceY = 0;
            } else {
                faceBitmap = ImageManager.loadFace(actor.faceName());
                sourceX = actor.faceIndex() % 4 * faceWidth +
                    (faceWidth - sourceWidth) / 2;
                sourceY = Math.floor(actor.faceIndex() / 4) * faceHeight +
                    (faceHeight - sourceHeight) / 2;
            }
            var sprite = new Sprite(faceBitmap);
            sprite.setFrame(sourceX, sourceY, sourceWidth, sourceHeight);
            sprite.x = Math.floor(x + Math.max(width - faceWidth, 0) / 2);
            sprite.y = Math.floor(y + Math.max(height - faceHeight, 0) / 2);
            sprite._enemyShakeActor = actor;
            sprite._enemyShakeEffectTarget = enemyShakeActorEffectTarget(actor);
            sprite.update = updateEnemyShakeActorFace;
            this._enemyShakeFaceContainer.addChild(sprite);
        };

        Window_BattleStatus.prototype.shakeEnemyShakeActorFace = function(actor,
            duration, magnitude) {
            if (!shakeActorFaces || !this._enemyShakeFaceContainer) return;
            var faces = this._enemyShakeFaceContainer.children;
            for (var i = 0; i < faces.length; i++) {
                if (faces[i]._enemyShakeActor === actor) {
                    if (faces[i]._enemyShakeOffset) {
                        faces[i].x -= faces[i]._enemyShakeOffset;
                        faces[i]._enemyShakeOffset = 0;
                    }
                    faces[i]._enemyShakeDuration = duration;
                    faces[i]._enemyShakeMagnitude = magnitude;
                    return;
                }
            }
        };

    }

    function enemyShakeActorEffectTarget(actor) {
        var spriteset = SceneManager._scene && SceneManager._scene._spriteset;
        var actorSprites = spriteset && spriteset._actorSprites;
        if (!actorSprites) return null;
        for (var i = 0; i < actorSprites.length; i++) {
            if (actorSprites[i]._actor === actor) {
                return actorSprites[i]._effectTarget || actorSprites[i];
            }
        }
        return null;
    }

    function updateEnemyShakeActorFace() {
        Sprite.prototype.update.call(this);
        // The engine has already updated the actor's animation target by the
        // time the battle-status window updates. Copy its final blend color,
        // which includes vanilla timing, overlaps, and the end-of-flash clear.
        if (flashActorFaces && !this._enemyShakeEffectTarget) {
            this._enemyShakeEffectTarget = enemyShakeActorEffectTarget(
                this._enemyShakeActor);
        }
        if (flashActorFaces && this._enemyShakeEffectTarget) {
            this.setBlendColor(this._enemyShakeEffectTarget.getBlendColor());
        }
        if (this._enemyShakeOffset) {
            this.x -= this._enemyShakeOffset;
            this._enemyShakeOffset = 0;
        }
        if (this._enemyShakeDuration > 0) {
            this._enemyShakeOffset = (Math.random() * 2 - 1) *
                this._enemyShakeMagnitude;
            this.x += this._enemyShakeOffset;
            this._enemyShakeDuration--;
        }
    }

    // Hook the base method so this remains compatible with battle plugins that
    // replace Game_Enemy.performDamage later in the plugin load order.
    var _Game_Battler_performDamage = Game_Battler.prototype.performDamage;
    Game_Battler.prototype.performDamage = function() {
        _Game_Battler_performDamage.call(this);

        var result = this.result();
        var hasBarrier = this.hasActiveAbsorptionBarrier(result);
        this._enemyShakeBarrierWasActive = false;
        if (hasBarrier) return;

        var multiplier = result && result.critical ? criticalShakeMultiplier : 1;
        var duration = Math.max(1, Math.floor(shakeDuration * multiplier));
        var magnitude = shakeMagnitude * multiplier;
        if (this.isEnemy()) {
            var enemySprite = this.spriteEnemy();
            if (!enemySprite) return;
            if (enemySprite._enemyShakeOffset) {
                enemySprite.x -= enemySprite._enemyShakeOffset;
                enemySprite._enemyShakeOffset = 0;
            }
            enemySprite._enemyShakeDuration = duration;
            enemySprite._enemyShakeMagnitude = magnitude;
        } else if (this.isActor() && SceneManager._scene &&
                SceneManager._scene._statusWindow) {
            SceneManager._scene._statusWindow.shakeEnemyShakeActorFace(this,
                duration, magnitude);
        }
    };

    Game_Battler.prototype.hasActiveAbsorptionBarrier = function(result) {
        if (this._enemyShakeBarrierWasActive) return true;
        if (typeof this.barrierPoints !== 'function') return false;
        return this.barrierPoints() > 0 || (result && result._barrierAffected);
    };

    Game_Enemy.prototype.spriteEnemy = function() {
        var spriteset = SceneManager._scene && SceneManager._scene._spriteset;
        if (spriteset && spriteset._enemySprites) {
            return spriteset._enemySprites.find(function(sprite) {
                return sprite._battler === this;
            }, this);
        }
        return null;
    };
})();
