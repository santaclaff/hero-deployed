/*:
 * @target MV
 * @plugindesc v1.0 Makes UPP MiniMap's zoom mode a player-centered fullscreen map.
 * @author HERO
 *
 * @param Map Opacity
 * @type number
 * @min 0
 * @max 255
 * @desc Opacity of the fullscreen map itself. The player marker stays clear.
 * @default 160
 *
 * @param Map Name X
 * @type number
 * @min 0
 * @desc Left position of the map name while fullscreen zoom is active.
 * @default 16
 *
 * @param Map Name Y
 * @type number
 * @min 0
 * @desc Top position of the map name while fullscreen zoom is active.
 * @default 16
 *
 * @help
 * Place this plugin below UPP_MINIMAP and HERO_MinimapExt.
 *
 * It changes UPP_MINIMAP's normal zoom-button mode into a fullscreen,
 * semi-transparent map. The player marker is centered and the map scrolls
 * underneath it. Press the same UPP zoom button again to restore the normal
 * minimap. HERO_MinimapExt fog, water, and event markers are preserved.
 */

(function() {
    'use strict';

    var parameters = PluginManager.parameters('HERO_FullscreenMinimapZoom');
    var mapOpacity = Math.max(0, Math.min(255,
        Number(parameters['Map Opacity'] || 160)));
    var nameX = Math.max(0, Number(parameters['Map Name X'] || 16));
    var nameY = Math.max(0, Number(parameters['Map Name Y'] || 16));

    // HERO_MinimapExt normally leaves impassable tiles transparent and relies
    // on UPP's border window underneath. In fullscreen, paint that base into
    // the same bitmap instead, avoiding two offset canvases and tile seams.
    var _Window_Minimap_refresh = Window_Minimap.prototype.refresh;
    Window_Minimap.prototype.refresh = function() {
        var fullscreen = typeof scaleZoom !== 'undefined' && scaleZoom &&
            this === $miniMapWindow;
        if (!fullscreen) {
            _Window_Minimap_refresh.call(this);
            return;
        }

        var _Window_Minimap_createContents = this.createContents;
        this.createContents = function() {
            _Window_Minimap_createContents.call(this);
            this.contents.fillAll(_pminiMap_ImpassColor);
        };
        _Window_Minimap_refresh.call(this);
        this.createContents = _Window_Minimap_createContents;
    };

    function mapName() {
        if ($mm_updatedMapName) return $mm_updatedMapName;
        var note = $dataMap && $dataMap.note || '';
        var match = note.match(/<mm_areaname:[ ]*(.*)>/i);
        if (match) return match[1];
        var info = $dataMapInfos && $dataMapInfos[$gameMap.mapId()];
        return info ? info.name : '';
    }

    function refreshPlayerLocatorForFullscreen() {
        var scale = Number(_pminiMap_Width);
        var width = scale * $dataMap.width + _miniBorderSize * 2;
        var height = scale * $dataMap.height + _miniBorderSize * 2;
        if ($miniMapPlayer.width !== width || $miniMapPlayer.height !== height) {
            $miniMapPlayer.width = width;
            $miniMapPlayer.height = height;
            $miniMapPlayer.createContents();
        }
        $miniMapPlayer.refresh();
    }

    function prepareFullscreenMap() {
        // UPP's configured zoom can still be smaller than the display. Scale
        // this map just enough to cover both screen dimensions.
        var fullscreenScale = Math.max(Number(_pminiMap_Width),
            Graphics.boxWidth / $dataMap.width,
            Graphics.boxHeight / $dataMap.height);
        _pminiMap_Width = Math.ceil(fullscreenScale);

        // HERO_MinimapExt redraws fog, water, and markers. The refresh wrapper
        // above also paints the impassable base into this same canvas.
        $miniMapWindow.refresh();
        refreshPlayerLocatorForFullscreen();
        refreshFullscreenName();
    }

    function positionFullscreenMap() {
        if (!$miniMapWindow || !$miniMapPlayer || !$dataMap) return;

        var scale = Number(_pminiMap_Width);
        // PLAYER_LOCATOR draws its dot at these tile coordinates, so use the
        // same values for camera position rather than fractional movement.
        var playerX = $gamePlayer.x;
        var playerY = $gamePlayer.y;
        var x = Math.round(Graphics.boxWidth / 2 - (playerX + 0.5) * scale);
        var y = Math.round(Graphics.boxHeight / 2 - (playerY + 0.5) * scale);

        $miniMapWindow.x = x;
        $miniMapWindow.y = y;
        $miniMapWindow.contentsOpacity = mapOpacity;

        $miniMapPlayer.x = x;
        $miniMapPlayer.y = y;
        $miniMapPlayer.contentsOpacity = 255;

        if ($miniMapBorder) $miniMapBorder.hide();
        positionFullscreenName();
    }

    function refreshFullscreenName() {
        if (!$miniMapName) return;
        $miniMapName.padding = 12;
        $miniMapName.contents.fontSize = _minimapNameSize;
        var titleWidth = $miniMapName.textWidth(mapName());
        $miniMapName.width = Math.min(Graphics.boxWidth - nameX * 2,
            Math.max(180, Math.ceil(titleWidth + $miniMapName.padding * 2)));
        $miniMapName.height = $miniMapName.lineHeight() +
            $miniMapName.padding * 2;
        $miniMapName.createContents();
        $miniMapName.contents.clear();
        $miniMapName.contents.fontSize = _minimapNameSize;
        $miniMapName.changeTextColor(_minimapNameColor);
        $miniMapName.contents.drawText(mapName(), 0, 0,
            $miniMapName.contents.width, $miniMapName.lineHeight(), 'left');
    }

    function positionFullscreenName() {
        if (!$miniMapName) return;
        $miniMapName.x = nameX;
        $miniMapName.y = nameY;
        $miniMapName.opacity = 255;
        $miniMapName.backOpacity = $miniMapName.standardBackOpacity();
        $miniMapName.contentsOpacity = 255;
        $miniMapName.show();
    }

    function restoreNormalMinimap() {
        if (!$miniMapWindow || !$miniMapPlayer) return;

        $miniMapWindow.contentsOpacity = 255;
        $miniMapPlayer.contentsOpacity = 255;
        $miniMapPlayer.x = Number(_pminiMap_X);
        $miniMapPlayer.y = Number(_pminiMap_Y);
        $miniMapPlayer.width = Number(_pminiMap_Width) * $dataMap.width +
            _miniBorderSize * 2;
        $miniMapPlayer.height = Number(_pminiMap_Width) * $dataMap.height +
            _miniBorderSize * 2;
        $miniMapPlayer.createContents();
        $miniMapPlayer.refresh();
        if ($miniMapBorder && _drawMinimapBorder === 'true') {
            $miniMapBorder.opacity = 255;
            $miniMapBorder.contentsOpacity = 255;
            $miniMapBorder.refresh();
            $miniMapBorder.show();
        }
        if ($miniMapName) {
            $miniMapName.opacity = _minimapNameBorder === 'false' ? 0 : 255;
            $miniMapName.padding = _minimapNamePadding;
            $miniMapName.refresh();
        }
    }

    // UPP_MINIMAP toggles scaleZoom before this wrapper runs. Use that state
    // instead of replacing its input handler, keeping its plugin commands and
    // HERO_MinimapExt refresh behavior intact.
    var _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.call(this);

        if (typeof scaleZoom === 'undefined' || !$miniMapWindow) return;
        if (scaleZoom) {
            if (!this._heroFullscreenMinimapActive) {
                prepareFullscreenMap();
                this._heroFullscreenMinimapActive = true;
            }
            positionFullscreenMap();
        } else if (this._heroFullscreenMinimapActive) {
            restoreNormalMinimap();
            this._heroFullscreenMinimapActive = false;
        }
    };
})();
