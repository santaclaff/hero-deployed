/*:
 * @plugindesc v1.00 Interactive Element details page for YEP_StatusMenuCore.
 * @author Hero
 *
 * @help
 * Replaces YEP_StatusMenuCore's fixed element columns with an automatically
 * generated, scrollable list of every named database element. Each entry
 * shows the actor's outgoing Element Magnify rate and incoming Element Rate.
 *
 * Select Elements on the status menu and press OK to browse the entries.
 * The help window describes the currently selected element. Press Cancel to
 * return to the status-menu command list.
 *
 * Requires YEP_StatusMenuCore. Uses YEP_ElementCore's Element Magnify rate
 * when available; without it, outgoing elemental damage defaults to 100%.
 */

var Imported = Imported || {};
Imported.HERO_StatusElementDetails = true;

(function() {
  'use strict';

  var ELEMENT_SYMBOL = 'elements';
  var STATE_SYMBOL = 'states';
  var ATTACK_SYMBOL = 'attack';
  var LEGEND_PREFIX = 'Legend: ';
  var LEGEND_ELEMENT = 'Element';
  var LEGEND_SUFFIX = '  Damage dealt / Damage taken';
  var STATE_LEGEND_PREFIX = 'State Rate: ';
  var STATE_LEGEND_SUFFIX =
    'Lower is harder to inflict; higher is easier to inflict.';

  function isElementsPage(window) {
    return window._symbol === ELEMENT_SYMBOL;
  }

  function isStatesPage(window) {
    return window._symbol === STATE_SYMBOL;
  }

  function isAttackPage(window) {
    return window._symbol === ATTACK_SYMBOL;
  }

  function isScrollablePage(window) {
    return isElementsPage(window) || isStatesPage(window) || isAttackPage(window);
  }

  function allElementIds() {
    var elements = $dataSystem && $dataSystem.elements ?
      $dataSystem.elements : [];
    var ids = [];
    for (var i = 1; i < elements.length; i++) {
      if (String(elements[i] || '').trim()) ids.push(i);
    }
    return ids;
  }

  function allStateIds() {
    var ids = [];
    for (var i = 1; i < $dataStates.length; i++) {
      if ($dataStates[i] && String($dataStates[i].name || '').trim()) {
        ids.push(i);
      }
    }
    return ids;
  }

  Window_StatusInfo.prototype.elementDetailIds = function() {
    return allElementIds();
  };

  Window_StatusInfo.prototype.stateDetailIds = function() {
    var window = this;
    if (!this._actor) return [];
    return allStateIds().filter(function(stateId) {
      // Match what the player sees: a rate rounded to 100% is normal and is
      // omitted from this focused list.
      return Math.round(window.stateDetailRate(stateId) * 100) !== 100;
    });
  };

  Window_StatusInfo.prototype.attackDetailColumns = function() {
    return this.contents.width >= 660 ? 3 : 1;
  };

  Window_StatusInfo.prototype.attackDetailRows = function() {
    if (!this._actor) return [];

    var columns = this.attackDetailColumns();
    var seenElements = {};
    var seenStates = {};
    var elements = this._actor.attackElements().filter(function(elementId) {
      if (elementId <= 0 || !$dataSystem.elements[elementId] ||
          seenElements[elementId]) return false;
      seenElements[elementId] = true;
      return true;
    });
    var states = this._actor.attackStates().filter(function(stateId) {
      if (!$dataStates[stateId] || !$dataStates[stateId].name ||
          seenStates[stateId]) return false;
      seenStates[stateId] = true;
      return true;
    });
    var rows = [
      { type: 'text', text: "Any skill that 'applies equipment effects' contains the" },
      { type: 'text', text: 'following elements:' }
    ];

    for (var i = 0; i < elements.length; i += columns) {
      rows.push({ type: 'elements', ids: elements.slice(i, i + columns) });
    }

    rows.push({ type: 'blank' });
    rows.push({ type: 'text', text: 'And applies the following states:' });
    for (var j = 0; j < states.length; j += columns) {
      rows.push({ type: 'states', ids: states.slice(j, j + columns) });
    }
    return rows;
  };

  Window_StatusInfo.prototype.attackSelectableRows = function() {
    return this.attackDetailRows().reduce(function(rows, row, index) {
      if (row.type === 'elements' || row.type === 'states') {
        rows.push({ contentIndex: index, row: row });
      }
      return rows;
    }, []);
  };

  Window_StatusInfo.prototype.elementDetailColumns = function() {
    // Two columns preserve readable rates at the game's default 816px width.
    return this.contents.width >= 660 ? 2 : 1;
  };

  Window_StatusInfo.prototype.elementDetailRate = function(elementId) {
    return this._actor.elementRate(elementId);
  };

  Window_StatusInfo.prototype.elementDetailMagnifyRate = function(elementId) {
    if (this._actor.elementMagnifyRate) {
      // Element Core clamps a negative magnify rate to zero for damage.
      return Math.max(0, this._actor.elementMagnifyRate(elementId));
    }
    return 1;
  };

  Window_StatusInfo.prototype.stateDetailRate = function(stateId) {
    if (this._actor.isStateResist(stateId)) return 0;
    return this._actor.stateRate(stateId);
  };

  Window_StatusInfo.prototype.elementDetailRateText = function(rate) {
    return Math.round(rate * 100) + '%';
  };

  var _Window_StatusInfo_drawInfoContents =
    Window_StatusInfo.prototype.drawInfoContents;
  Window_StatusInfo.prototype.drawInfoContents = function(symbol) {
    if (String(symbol || '').toLowerCase() === ATTACK_SYMBOL) {
      this.resetFontSettings();
      this.drawAttack();
      return;
    }
    _Window_StatusInfo_drawInfoContents.call(this, symbol);
  };

  Window_StatusInfo.prototype.setMagnifyRateColor = function(rate) {
    // Reverse Status Menu Core's resistance palette: higher outgoing damage is
    // better, while higher incoming damage is worse.
    var colorId = 0;
    if (rate === 1.0) {
      colorId = Yanfly.Param.ColorResistC2;
    } else if (rate >= 3.0) {
      colorId = Yanfly.Param.ColorResistG;
    } else if (rate >= 2.0) {
      colorId = Yanfly.Param.ColorResistF;
    } else if (rate >= 1.5) {
      colorId = Yanfly.Param.ColorResistE;
    } else if (rate >= 1.2) {
      colorId = Yanfly.Param.ColorResistD;
    } else if (rate >= 1.0) {
      colorId = Yanfly.Param.ColorResistC3;
    } else if (rate >= 0.8) {
      colorId = Yanfly.Param.ColorResistC2;
    } else if (rate >= 0.5) {
      colorId = Yanfly.Param.ColorResistC1;
    } else if (rate > 0) {
      colorId = Yanfly.Param.ColorResistB;
    } else {
      colorId = Yanfly.Param.ColorResistA;
    }
    this.changeTextColor(this.textColor(colorId));
  };

  var _Window_StatusInfo_maxItems = Window_StatusInfo.prototype.maxItems;
  Window_StatusInfo.prototype.maxItems = function() {
    if (isElementsPage(this)) return this.elementDetailIds().length;
    if (isStatesPage(this)) return this.stateDetailIds().length;
    if (isAttackPage(this)) return 0;
    return _Window_StatusInfo_maxItems.call(this);
  };

  var _Window_StatusInfo_maxCols = Window_StatusInfo.prototype.maxCols;
  Window_StatusInfo.prototype.maxCols = function() {
    if (isAttackPage(this)) return 1;
    if (isScrollablePage(this)) return this.elementDetailColumns();
    return _Window_StatusInfo_maxCols.call(this);
  };

  var _Window_StatusInfo_maxPageRows = Window_StatusInfo.prototype.maxPageRows;
  Window_StatusInfo.prototype.maxPageRows = function() {
    if (isElementsPage(this)) {
      return Math.max(1, Math.floor(
        (this.contents.height - this.lineHeight()) / this.itemHeight()));
    }
    if (isStatesPage(this)) {
      return Math.max(1, Math.floor(
        (this.contents.height - this.lineHeight()) / this.itemHeight()));
    }
    return _Window_StatusInfo_maxPageRows.call(this);
  };

  var _Window_StatusInfo_maxPageItems = Window_StatusInfo.prototype.maxPageItems;
  Window_StatusInfo.prototype.maxPageItems = function() {
    if (isScrollablePage(this)) {
      return this.maxPageRows() * this.maxCols();
    }
    return _Window_StatusInfo_maxPageItems.call(this);
  };

  var _Window_StatusInfo_itemRect = Window_StatusInfo.prototype.itemRect;
  Window_StatusInfo.prototype.itemRect = function(index) {
    var rect = _Window_StatusInfo_itemRect.call(this, index);
    if (isAttackPage(this)) {
      var attackRow = this.attackSelectableRows()[index];
      if (!attackRow) return new Rectangle(0, 0, 0, 0);
      rect.x = 0;
      rect.y = (attackRow.contentIndex - (this._attackScrollRow || 0)) *
        this.lineHeight();
      rect.width = this.contents.width;
      rect.height = this.lineHeight();
      return rect;
    }
    if (isElementsPage(this) || isStatesPage(this)) {
      rect.y += this.lineHeight();
    }
    return rect;
  };

  var _Window_StatusInfo_setSymbol = Window_StatusInfo.prototype.setSymbol;
  Window_StatusInfo.prototype.setSymbol = function(symbol) {
    var previousSymbol = this._symbol;
    if (previousSymbol !== symbol && symbol === ATTACK_SYMBOL) {
      this._attackScrollRow = 0;
    }
    _Window_StatusInfo_setSymbol.call(this, symbol);
    if (previousSymbol === symbol) return;

    if (symbol === ELEMENT_SYMBOL || symbol === STATE_SYMBOL ||
        symbol === ATTACK_SYMBOL) {
      this.resetScroll();
    }
    if ((previousSymbol === ELEMENT_SYMBOL || previousSymbol === STATE_SYMBOL ||
        previousSymbol === ATTACK_SYMBOL) &&
        previousSymbol !== symbol) {
      this.deactivate();
      this.deselect();
    }
  };

  Window_StatusInfo.prototype.drawElements = function() {
    this.drawElementDetailLegend();
    this.drawAllItems();
  };

  Window_StatusInfo.prototype.drawStates = function() {
    this.drawStateDetailLegend();
    this.drawAllItems();
  };

  Window_StatusInfo.prototype.drawAttack = function() {
    var rows = this.attackDetailRows();
    var startRow = this._attackScrollRow || 0;
    var y = 0;
    for (var i = startRow; i < rows.length && y < this.contents.height;
         i++, y += this.lineHeight()) {
      this.drawAttackDetailRow(rows[i], y);
    }
  };

  var _Window_StatusInfo_isCursorVisible =
    Window_StatusInfo.prototype.isCursorVisible;
  Window_StatusInfo.prototype.isCursorVisible = function() {
    if (!isAttackPage(this) || this.index() < 0) {
      return _Window_StatusInfo_isCursorVisible.call(this);
    }
    var rect = this.itemRect(this.index());
    return rect.y >= 0 && rect.y + rect.height <= this.contents.height;
  };

  var _Window_StatusInfo_ensureCursorVisible =
    Window_StatusInfo.prototype.ensureCursorVisible;
  Window_StatusInfo.prototype.ensureCursorVisible = function() {
    if (!isAttackPage(this) || this.index() < 0) {
      _Window_StatusInfo_ensureCursorVisible.call(this);
      return;
    }
    var attackRow = this.attackSelectableRows()[this.index()];
    if (!attackRow) return;
    var pageRows = Math.max(1, Math.floor(this.contents.height /
      this.lineHeight()));
    var scrollRow = this._attackScrollRow || 0;
    if (attackRow.contentIndex < scrollRow) {
      this._attackScrollRow = attackRow.contentIndex;
      this.refresh();
    } else if (attackRow.contentIndex >= scrollRow + pageRows) {
      this._attackScrollRow = attackRow.contentIndex - pageRows + 1;
      this.refresh();
    }
  };

  Window_StatusInfo.prototype.drawStateDetailLegend = function() {
    var x = this.textPadding();
    var y = 0;
    this.changeTextColor(this.systemColor());
    this.drawText(STATE_LEGEND_PREFIX, x, y, this.contents.width - x, 'left');
    x += this.textWidth(STATE_LEGEND_PREFIX);
    this.changeTextColor(this.normalColor());
    this.drawText(STATE_LEGEND_SUFFIX, x, y, this.contents.width - x, 'left');
  };

  Window_StatusInfo.prototype.drawElementDetailLegend = function() {
    var x = this.textPadding();
    var y = 0;
    this.changeTextColor(this.normalColor());
    this.drawText(LEGEND_PREFIX, x, y, this.contents.width - x, 'left');
    x += this.textWidth(LEGEND_PREFIX);
    this.changeTextColor(this.systemColor());
    this.drawText(LEGEND_ELEMENT, x, y, this.contents.width - x, 'left');
    x += this.textWidth(LEGEND_ELEMENT);
    this.changeTextColor(this.normalColor());
    this.drawText(LEGEND_SUFFIX, x, y, this.contents.width - x, 'left');
  };

  Window_StatusInfo.prototype.drawItem = function(index) {
    if (isElementsPage(this)) {
      this.drawElementDetailItem(index);
    } else if (isStatesPage(this)) {
      this.drawStateDetailItem(index);
    } else {
      this.clearItem(index);
    }
  };

  Window_StatusInfo.prototype.drawElementDetailItem = function(index) {
    var elementId = this.elementDetailIds()[index];
    if (!elementId || !this._actor) return;

    var rect = this.itemRect(index);
    this.drawDarkRect(rect.x, rect.y, rect.width, rect.height);

    var x = rect.x + this.textPadding();
    var width = rect.width - this.textPadding() * 2;
    var elementName = $dataSystem.elements[elementId];
    var dealtText = this.elementDetailRateText(
      this.elementDetailMagnifyRate(elementId));
    var takenText = this.elementDetailRateText(this.elementDetailRate(elementId));
    var separator = ' / ';
    var valuesWidth = this.textWidth(dealtText) + this.textWidth(separator) +
      this.textWidth(takenText);
    var valueX = x + width - valuesWidth;

    this._bypassResetTextColor = true;
    this.changeTextColor(this.systemColor());
    this.drawTextEx(elementName, x, rect.y);
    this._bypassResetTextColor = false;

    this.setMagnifyRateColor(this.elementDetailMagnifyRate(elementId));
    this.drawText(dealtText, valueX, rect.y, this.textWidth(dealtText), 'left');
    valueX += this.textWidth(dealtText);
    this.changeTextColor(this.normalColor());
    this.drawText(separator, valueX, rect.y, this.textWidth(separator), 'left');
    valueX += this.textWidth(separator);
    this.setRateColor(this.elementDetailRate(elementId));
    this.drawText(takenText, valueX, rect.y, this.textWidth(takenText), 'left');
  };

  Window_StatusInfo.prototype.drawStateDetailItem = function(index) {
    var stateId = this.stateDetailIds()[index];
    if (!stateId || !this._actor) return;

    var rect = this.itemRect(index);
    this.drawDarkRect(rect.x, rect.y, rect.width, rect.height);

    var x = rect.x + this.textPadding();
    var width = rect.width - this.textPadding() * 2;
    var state = $dataStates[stateId];
    var rate = this.stateDetailRate(stateId);
    var rateText = this.elementDetailRateText(rate);

    this._bypassResetTextColor = true;
    this.changeTextColor(this.systemColor());
    this.drawTextEx('\\I[' + state.iconIndex + ']' + state.name, x, rect.y);
    this._bypassResetTextColor = false;
    this.setRateColor(rate);
    this.drawText(rateText, x, rect.y, width, 'right');
  };

  Window_StatusInfo.prototype.drawAttackDetailRow = function(row, y) {
    if (!row) return;

    var x = 0;
    var width = this.contents.width;
    if (row.type === 'blank') return;

    if (row.type === 'text') {
      this.changeTextColor(this.normalColor());
      this.drawText(row.text, this.textPadding(), y,
        width - this.textPadding() * 2, 'left');
      return;
    }

    var columns = this.attackDetailColumns();
    var cellWidth = (width - this.spacing() * (columns - 1)) / columns;
    for (var i = 0; i < row.ids.length; i++) {
      var cellX = x + i * (cellWidth + this.spacing());
      this.drawDarkRect(cellX, y, cellWidth, this.lineHeight());
      if (row.type === 'elements') {
        this.drawAttackElementCell(row.ids[i], cellX + this.textPadding(), y,
          cellWidth - this.textPadding() * 2);
      } else if (row.type === 'states') {
        this.drawAttackStateCell(row.ids[i], cellX + this.textPadding(), y,
          cellWidth - this.textPadding() * 2);
      }
    }
  };

  Window_StatusInfo.prototype.drawAttackElementCell = function(elementId, x, y, width) {
    var name = $dataSystem.elements[elementId] || 'Unknown Element';
    this._bypassResetTextColor = true;
    this.changeTextColor(this.systemColor());
    this.drawTextEx(name, x, y);
    this._bypassResetTextColor = false;
  };

  Window_StatusInfo.prototype.drawAttackStateCell = function(stateId, x, y, width) {
    var state = $dataStates[stateId];
    if (!state) return;
    var chance = Math.round(this._actor.attackStatesRate(stateId) * 100) + '%';
    this._bypassResetTextColor = true;
    this.changeTextColor(this.systemColor());
    this.drawTextEx('\\I[' + state.iconIndex + ']' + state.name, x, y);
    this._bypassResetTextColor = false;
    this.changeTextColor(this.normalColor());
    this.drawText(chance, x, y, width, 'right');
  };

  Window_StatusInfo.prototype.updateHelp = function() {
    if (!this._helpWindow || !isElementsPage(this) || this.index() < 0) return;

    var elementId = this.elementDetailIds()[this.index()];
    if (!elementId || !this._actor) return;

    var elementName = $dataSystem.elements[elementId];
    var dealtText = this.elementDetailRateText(
      this.elementDetailMagnifyRate(elementId));
    var takenText = this.elementDetailRateText(this.elementDetailRate(elementId));
    var actorName = this._actor.name();
    var text = actorName + ' deals ' + dealtText + ' of ' + elementName +
      ' damage.\n' + actorName + ' takes ' + takenText + ' of ' +
      elementName + ' damage.';
    this._helpWindow.setText(text);
  };

  var _Window_StatusInfo_update = Window_StatusInfo.prototype.update;
  Window_StatusInfo.prototype.update = function() {
    _Window_StatusInfo_update.call(this);
    if (!isScrollablePage(this) || !this.isOpen() ||
        !this.isTouchedInsideFrame()) return;

    if (isAttackPage(this)) {
      if (this.active) return;
      var attackThreshold = 20;
      if (TouchInput.wheelY >= attackThreshold) this.scrollAttackRows(1);
      if (TouchInput.wheelY <= -attackThreshold) this.scrollAttackRows(-1);
      return;
    }
    if (this.active) return;

    var threshold = 20;
    if (TouchInput.wheelY >= threshold) this.scrollDown();
    if (TouchInput.wheelY <= -threshold) this.scrollUp();
  };

  var _Window_StatusInfo_processWheel =
    Window_StatusInfo.prototype.processWheel;
  Window_StatusInfo.prototype.processWheel = function() {
    if (!isAttackPage(this)) {
      _Window_StatusInfo_processWheel.call(this);
      return;
    }
    if (!this.isOpenAndActive()) return;
    var threshold = 20;
    if (TouchInput.wheelY >= threshold) this.scrollAttackRows(1);
    if (TouchInput.wheelY <= -threshold) this.scrollAttackRows(-1);
  };

  var _Window_StatusInfo_processCursorMove =
    Window_StatusInfo.prototype.processCursorMove;
  Window_StatusInfo.prototype.processCursorMove = function() {
    if (!isAttackPage(this)) {
      _Window_StatusInfo_processCursorMove.call(this);
      return;
    }
    if (!this.isOpenAndActive()) return;

    var amount = 0;
    if (Input.isRepeated('down') || Input.isRepeated('right')) amount = 1;
    if (Input.isRepeated('up') || Input.isRepeated('left')) amount = -1;
    if (amount === 0) return;

    var previousRow = this._attackScrollRow || 0;
    this.scrollAttackRows(amount);
    if ((this._attackScrollRow || 0) !== previousRow) {
      SoundManager.playCursor();
    }
  };

  Window_StatusInfo.prototype.scrollAttackRows = function(amount) {
    var pageRows = Math.max(1, Math.floor(this.contents.height /
      this.lineHeight()));
    var maxScroll = Math.max(0, this.attackDetailRows().length - pageRows);
    var nextRow = ((this._attackScrollRow || 0) + amount).clamp(0, maxScroll);
    if (this._attackScrollRow === nextRow) return;
    this._attackScrollRow = nextRow;
    this.refresh();
    this.updateCursor();
  };

  var _Scene_Status_setCommandWindowHandlers =
    Scene_Status.prototype.setCommandWindowHandlers;
  Scene_Status.prototype.setCommandWindowHandlers = function() {
    _Scene_Status_setCommandWindowHandlers.call(this);
    this._commandWindow.setHandler(ELEMENT_SYMBOL,
      this.commandElements.bind(this));
    this._commandWindow.setHandler(STATE_SYMBOL, this.commandStates.bind(this));
    this._commandWindow.setHandler(ATTACK_SYMBOL, this.commandAttack.bind(this));
  };

  var _Scene_Status_createInfoWindow = Scene_Status.prototype.createInfoWindow;
  Scene_Status.prototype.createInfoWindow = function() {
    _Scene_Status_createInfoWindow.call(this);
    this._infoWindow.setHelpWindow(this._helpWindow);
  };

  Scene_Status.prototype.commandElements = function() {
    this._commandWindow.deactivate();
    this._infoWindow.activate();
    this._infoWindow.select(0);
  };

  Scene_Status.prototype.commandStates = function() {
    this._commandWindow.deactivate();
    this._infoWindow.activate();
    this._infoWindow.select(0);
  };

  Scene_Status.prototype.commandAttack = function() {
    this._commandWindow.deactivate();
    this._infoWindow.activate();
    this._infoWindow.deselect();
  };

  var _Scene_Status_onInfoCancel = Scene_Status.prototype.onInfoCancel;
  Scene_Status.prototype.onInfoCancel = function() {
    _Scene_Status_onInfoCancel.call(this);
    this._helpWindow.setText(this.actor().profile());
  };

  var _Window_StatusCommand_makeCommandList =
    Window_StatusCommand.prototype.makeCommandList;
  Window_StatusCommand.prototype.makeCommandList = function() {
    _Window_StatusCommand_makeCommandList.call(this);
    if (this.findSymbol(ATTACK_SYMBOL) >= 0) return;

    var elementIndex = this.findSymbol(ELEMENT_SYMBOL);
    var insertIndex = elementIndex >= 0 ? elementIndex : this._list.length;
    this._list.splice(insertIndex, 0, {
      name: 'Equipment Effects', symbol: ATTACK_SYMBOL, enabled: true, ext: null
    });
  };
})();
