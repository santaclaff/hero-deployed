/*:
 * @plugindesc v0.1 Rotating board quests generated from map encounters, drops, and synthesis recipes.
 * @author Hero
 *
 * @param Rotation Minutes
 * @type number
 * @min 1
 * @default 30
 *
 * @param Quest ID Start
 * @type number
 * @min 1
 * @default 1000
 *
 * @param Quests Per Board
 * @type number
 * @min 1
 * @default 3
 *
 * @param Gold Scale
 * @type number
 * @decimals 2
 * @default 1
 *
 * @param EXP Scale
 * @type number
 * @decimals 2
 * @default 1
 *
 * @param Quest Level
 * @type string
 * @desc Level/difficulty label shown in Yanfly's quest journal.
 * @default Noob
 *
 * @param Quest Points Variable
 * @type variable
 * @default 27
 *
 * @param Board Definitions
 * @type struct<RotatingBoard>[]
 * @default []
 *
 * @help
 * Configure each board's Maps field as a JavaScript condition evaluated for every map.
 * Available names: mapId, mapName, boardName. Example: mapId >= 2 && mapId <= 20
 * Plugin command: RotatingQuests Open <boardId>
 * Script calls: $gameSystem.rqForceRefresh(boardId) / $gameSystem.rqForceRefresh()
 *               $gameSystem.rqForceFinish(boardId) / $gameSystem.rqForceFinish()
 * boardId is the 1-based order in Board Definitions. Omitting it affects all boards.
 *
 * Quests refresh on a gameplay timer. Only accepted quests appear in Yanfly's journal.
 *
 */

/*~struct~RotatingBoard:
 * @param Name
 * @type string
 * @default Starting Town
 *
 * @param Maps
 * @type string
 * @desc JavaScript condition selecting maps. Names: mapId, mapName, boardName.
 * @default mapId >= 2 && mapId <= 20
 *
 * @param Gold Scale
 * @type number
 * @decimals 2
 * @default 1
 *
 * @param EXP Scale
 * @type number
 * @decimals 2
 * @default 1
 *
 * @param Quest Level
 * @type string
 * @default Noob
 *
 * @param Minimum Gold
 * @type number
 * @min 0
 * @default 10
 *
 * @param Minimum EXP
 * @type number
 * @min 0
 * @default 20
 *
 * @param Quest Points
 * @type number
 * @decimals 2
 * @min 0
 * @default 0
 *
 * @param Refresh Cost
 * @type number
 * @min 0
 * @default 50
 *
 * @param Craft Item Rarity
 * @type number
 * @min 0
 * @desc Minimum itemRarity metadata required for a craft request.
 * @default 1
 *
 * @param Item Reward IDs
 * @type string
 * @desc JSON list of item IDs that can be randomly rewarded, e.g. [37,38,39].
 * @default []
 */

(function() {
  'use strict';
  var p = PluginManager.parameters('HERO_RotatingQuests');
  // Yanfly stores quest data in a sparse array and does not impose a 100-ID runtime limit.
  var idStart = Math.max(1000, Number(p['Quest ID Start'] || 1000));
  var perBoard = Math.max(1, Number(p['Quests Per Board'] || 3));
  var goldScale = Number(p['Gold Scale'] || 1);
  var expScale = Number(p['EXP Scale'] || 1);
  var questPointsVariable = Number(p['Quest Points Variable'] || 27);
  // RPG Maker normally floors numeric game variables. Preserve decimal points
  // for the quest-points variable while keeping the default behavior elsewhere.
  var _Game_Variables_setValue = Game_Variables.prototype.setValue;
  Game_Variables.prototype.setValue = function(variableId, value) {
    if (variableId === questPointsVariable && typeof value === 'number' &&
        variableId > 0 && variableId < $dataSystem.variables.length) {
      this._data[variableId] = value;
      this.onChange();
      return;
    }
    _Game_Variables_setValue.apply(this, arguments);
  };
  var intervalSeconds = Math.max(1, Number(p['Rotation Minutes'] || 30)) * 60;
  var rawBoards = JSON.parse(p['Board Definitions'] || '[]');
  var boards = rawBoards.map(function(raw, i) {
    var b = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      id: i + 1,
      name: b.Name || ('Board ' + (i + 1)),
      mapCondition: String(b.Maps || 'false'),
      gold: Number(b['Gold Scale'] || 1),
      exp: Number(b['EXP Scale'] || 1),
      level: b['Quest Level'] || 'Noob',
      minGold: Number(b['Minimum Gold'] || 10),
      minExp: Number(b['Minimum EXP'] || 20),
      questPoints: Number(b['Quest Points'] !== undefined ? b['Quest Points'] : (i === 0 ? 0.5 : 0))
      ,refreshCost: Number(b['Refresh Cost'] !== undefined ? b['Refresh Cost'] : 50),
      craftRarity: Number(b['Craft Item Rarity'] !== undefined ? b['Craft Item Rarity'] : (i === 1 ? 2 : 1)),
      itemRewardIds: parseItemRewardIds(b['Item Reward IDs'])
    };
  });
  var pluginName = 'HERO_RotatingQuests';
  var questType = 'Rotating Quests';
  var lightingParams = PluginManager.parameters('Community_Lighting');
  var useWorldClock = lightingParams['Daynight Cycle'] === 'true';

  function parseItemRewardIds(value) {
    if (!value) return [];
    try {
      var ids = JSON.parse(value);
      return Array.isArray(ids) ? ids.map(Number).filter(function(id) {
        return id > 0 && $dataItems && $dataItems[id] && $dataItems[id].itypeId !== 2;
      }) : [];
    } catch (e) { console.warn(pluginName + ': invalid Item Reward IDs list', e); return []; }
  }

  if (window.Yanfly && Yanfly.Param && Yanfly.Param.QuestListWindow) {
    var order = JSON.parse(Yanfly.Param.QuestListWindow['Type Order'] || '[]');
    if (!order.some(function(x) { return x.replace(/\\[cCiI]\[\d+\]/g, '').trim() === questType; })) {
      order.unshift('\\c[6]' + questType);
      Yanfly.Param.QuestListWindow['Type Order'] = JSON.stringify(order);
    }
  }

  function state() {
    if (!$gameSystem._heroRotatingQuests) $gameSystem._heroRotatingQuests = {
      gameSeconds: 0,
      lastClock: window.$gameVariables && $gameVariables.GetDaynightSeconds ? $gameVariables.GetDaynightSeconds() : 0,
      boards: {}
    };
    return $gameSystem._heroRotatingQuests;
  }
  function updateGameClock() {
    var s = state();
    if (!useWorldClock || !$gameVariables || !$gameVariables.GetDaynightSeconds) {
      s.gameSeconds += 1 / 60;
      return;
    }
    var now = $gameVariables.GetDaynightSeconds();
    var delta = now - s.lastClock;
    if (delta < 0) delta += $gameVariables.GetDaynightHoursinDay() * 3600;
    if (delta > 0) s.gameSeconds += delta;
    s.lastClock = now;
  }
  function boardData(boardId) {
    return boards.filter(function(b) { return !boardId || b.id === Number(boardId); });
  }
  function databaseTargets(board) {
    var enemyIds = {};
    function selectedMap(mapId) {
      var info = $dataMapInfos[mapId];
      var mapName = info ? info.name : '';
      try { return !!Function('mapId', 'mapName', 'boardName', 'return (' + board.mapCondition + ');')(mapId, mapName, board.name); }
      catch (e) { console.warn(pluginName + ': invalid Maps condition for ' + board.name, e); return false; }
    }
    for (var mapId = 1; mapId < $dataMapInfos.length; mapId++) {
      if (!selectedMap(mapId)) continue;
      var data = null;
      if (mapId === $gameMap.mapId() && window.$dataMap) data = $dataMap;
      if (!data) {
        try {
          var filename = 'data/Map' + String(mapId).padZero(3) + '.json';
          if (Utils.isNwjs()) {
            var fs = require('fs');
            var path = require('path');
            data = JSON.parse(fs.readFileSync(path.join(process.cwd(), filename), 'utf8'));
          } else {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', filename, false);
            xhr.overrideMimeType('application/json'); xhr.send();
            if (xhr.status === 0 || xhr.status < 400) data = JSON.parse(xhr.responseText);
          }
        } catch (e) { console.warn(pluginName + ': could not read map ' + mapId, e); }
      }
      if (data && data.encounterList) data.encounterList.forEach(function(e) {
        var troop = $dataTroops[e.troopId];
        if (troop) troop.members.forEach(function(m) { enemyIds[m.enemyId] = true; });
      });
    }
    var enemies = Object.keys(enemyIds).map(Number).map(function(id) { return $dataEnemies[id]; }).filter(Boolean);
    var dropped = {};
    enemies.forEach(function(e) {
      e.dropItems.forEach(function(d) {
        if (d.kind > 0 && d.dataId > 0) {
          var item = d.kind === 1 ? $dataItems[d.dataId] : d.kind === 2 ? $dataWeapons[d.dataId] : $dataArmors[d.dataId];
          if (item) {
            var key = d.kind + ':' + d.dataId;
            dropped[key] = dropped[key] || { kind: d.kind, id: d.dataId, item: item, sources: [] };
            dropped[key].sources.push({ enemyExp: e.exp || 0, rate: 1 / Math.max(1, d.denominator || 1) });
          }
        }
      });
    });
    function hasRecipe(item) { return /<Synthesis Ingredients>/i.test(item.note || ''); }
    var gather = Object.keys(dropped).map(function(k) { return dropped[k]; }).filter(function(x) {
      return !(x.kind === 1 && x.item.itypeId === 2) && !hasRecipe(x.item);
    });
    var craft = [];
    [$dataItems, $dataWeapons, $dataArmors].forEach(function(arr, kind) {
      arr.forEach(function(item) {
        if (!item || !hasRecipe(item) || (kind === 0 && item.itypeId === 2)) return;
        if (Number(item.meta && item.meta.itemRarity || 0) < board.craftRarity) return;
        var match = (item.note || '').match(/<Synthesis Ingredients>([\s\S]*?)<\/Synthesis Ingredients>/i);
        if (!match) return;
        var usesDrop = false;
        match[1].split(/\r?\n/).forEach(function(line) {
          var name = line.replace(/:\s*\d+\s*$/, '').trim();
          if (name && Object.keys(dropped).some(function(k) { return dropped[k].item.name === name; })) usesDrop = true;
        });
        if (usesDrop) craft.push({ kind: kind + 1, id: item.id, item: item });
      });
    });
    if (window.Scene_Synthesis) {
      var knownRecipes = Scene_Synthesis.availableItems().concat(Scene_Synthesis.availableWeapons(), Scene_Synthesis.availableArmors());
      craft = craft.filter(function(entry) {
        var item = entry.kind === 1 ? $dataItems[entry.id] : entry.kind === 2 ? $dataWeapons[entry.id] : $dataArmors[entry.id];
        return knownRecipes.indexOf(item) >= 0;
      });
    } else craft = [];
    return { enemies: enemies, gather: gather, craft: craft };
  }
  function choose(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function makeQuest(board, n, targets) {
    var candidates = [];
    if (targets.enemies.length) candidates.push('hunt');
    if (targets.gather.length) candidates.push('gather');
    if (targets.craft.length) candidates.push('craft');
    var type = choose(candidates);
    var target, amount, rewardGold, rewardExp, objective, title;
    if (type === 'hunt') {
      target = choose(targets.enemies); amount = 3 + Math.floor(Math.random() * 5);
      rewardGold = Math.max(5, target.exp * amount * 0.06); rewardExp = Math.max(5, target.exp * amount * 0.5);
      title = 'Hunt: ' + target.name; objective = 'Defeat ' + amount + ' ' + target.name + (amount === 1 ? '' : ' enemies');
    } else if (type === 'gather') {
      target = choose(targets.gather);
      var baseAmount = 2 + Math.floor(Math.random() * 4);
      var averageDropRate = target.sources.reduce(function(sum, source) { return sum + source.rate; }, 0) / Math.max(1, target.sources.length);
      amount = Math.max(1, Math.round(baseAmount * Math.sqrt(averageDropRate)));
      var averageEnemyExp = target.sources.reduce(function(sum, source) { return sum + source.enemyExp; }, 0) / Math.max(1, target.sources.length);
      var sourceFactor = 1 + Math.min(0.35, averageEnemyExp / 2000);
      rewardGold = target.item.price * amount * 0.2 * sourceFactor; rewardExp = target.item.price * amount * 0.35 * sourceFactor;
      title = 'Gather: ' + target.item.name; objective = 'Bring ' + amount + ' ' + target.item.name;
    } else {
      target = choose(targets.craft); amount = 1;
      rewardGold = Math.max(5, target.item.price * 0.2); rewardExp = Math.max(5, target.item.price * 0.3);
      title = 'Craft: ' + target.item.name; objective = 'Craft ' + amount + ' ' + target.item.name;
    }
    var finalGold = Math.max(board.minGold, Math.floor(rewardGold * goldScale * board.gold));
    var finalExp = Math.max(board.minExp, Math.floor(rewardExp * expScale * board.exp));
    // Items are an occasional bonus. Better-paying quests get a higher chance,
    // based on both reward types relative to this board's minimums.
    var rewardTier = Math.sqrt((finalGold / Math.max(1, board.minGold)) * (finalExp / Math.max(1, board.minExp)));
    var itemRewardChance = Math.min(0.45, 0.08 + 0.07 * Math.log(rewardTier) / Math.LN2);
    var itemReward = null;
    if (board.itemRewardIds.length && Math.random() < itemRewardChance) {
      var itemId = choose(board.itemRewardIds);
      itemReward = { id: itemId, amount: itemId === 163 ? 1 : (rewardTier >= 4 && Math.random() < 0.35 ? 2 : 1) };
    }
    var finalQuestPoints = board.questPoints;
    if (finalGold <= board.minGold * 2 && finalExp <= board.minExp * 2) finalQuestPoints /= 2;
    return { uid: board.id + ':' + n + ':' + Date.now() + ':' + Math.random(), boardId: board.id,
      type: type, targetId: target.id, targetKind: target.kind || 0,
      targetName: type === 'hunt' ? target.name : target.item.name, amount: amount, progress: 0,
      gold: finalGold, exp: finalExp, itemReward: itemReward,
      title: title, objective: objective, level: board.level, boardQuestPoints: finalQuestPoints, accepted: false, complete: false, claimed: false };
  }
  function boardState(board) {
    var s = state();
    var b = s.boards[board.id];
    if (!b) {
      b = s.boards[board.id] = { offers: [], lastFrame: s.gameSeconds };
      refreshBoard(board, b);
    }
    // Older saves keep the point reward on each generated offer. If a board's
    // configured reward changes, migrate zero-point offers to the new value.
    (b.offers || []).forEach(function(q) {
      if (!q || Number(q.boardQuestPoints || 0) !== 0 || board.questPoints <= 0) return;
      q.boardQuestPoints = board.questPoints;
      if (q.gold <= board.minGold * 2 && q.exp <= board.minExp * 2) q.boardQuestPoints /= 2;
    });
    return b;
  }
  function releaseId(id) {
    if (!$gameSystem || !$gameSystem._questsKnown) return;
    $gameSystem.questRemove(id);
    ['_questsDescription','_questsObjectives','_questsObjectivesCompleted','_questsObjectivesFailed','_questsRewards','_questsRewardsClaimed','_questsRewardsDenied','_questsSubtext'].forEach(function(key) { if ($gameSystem[key]) delete $gameSystem[key][id]; });
    ['_questsCompleted','_questsFailed','_questsAvailable'].forEach(function(key) { if ($gameSystem[key]) $gameSystem[key] = $gameSystem[key].filter(function(v) { return v !== id; }); });
  }
  function yanflyData(q) {
    var rewards = [JSON.stringify(q.gold + ' Gold'), JSON.stringify(q.exp + ' EXP')];
    if (q.itemReward) {
      var rewardItem = $dataItems[q.itemReward.id];
      if (rewardItem) rewards.push(JSON.stringify((q.itemReward.amount > 1 ? q.itemReward.amount + ' ' : '') + rewardItem.name));
    }
    return { 'Title': q.title, 'Type': questType, 'Difficulty': q.level || boards[q.boardId - 1].level,
      'From': boards[q.boardId - 1].name,
      'Location': 'Quest Board', 'Description': JSON.stringify([JSON.stringify('A rotating board request.')]),
      'Objectives List': JSON.stringify([JSON.stringify(q.objective)]), 'Visible Objectives': '["1"]',
      'Rewards List': JSON.stringify(rewards),
      'Visible Rewards': JSON.stringify(rewards.map(function(_, i) { return String(i + 1); })), 'Subtext': '[]' };
  }
  function installJournalQuest(q, slot) {
    var id = idStart + slot;
    releaseId(id);
    if ($dataQuests[id] && Yanfly.Quest) Yanfly.Quest.totalCount--;
    DataManager.questDatabaseAdd(id, yanflyData(q));
    q.journalId = id;
    if (q.accepted) $gameSystem.questAdd(id);
    if (q.complete && $gameSystem._questsKnown && $gameSystem._questsKnown.contains(id)) {
      $gameSystem.questObjectivesCompleteAll(id); $gameSystem.questSetCompleted(id);
    }
  }
  function refreshBoard(board, saved) {
    saved = saved || state().boards[board.id];
    if (!saved) saved = state().boards[board.id] = { offers: [], lastFrame: state().gameSeconds };
    (saved.offers || []).forEach(function(q, i) { releaseId(idStart + (board.id - 1) * perBoard + i); });
    var targets = databaseTargets(board);
    saved.offers = [];
    for (var i = 0; i < perBoard; i++) {
      if (!targets.enemies.length && !targets.gather.length && !targets.craft.length) break;
      var q = makeQuest(board, i, targets);
      saved.offers.push(q);
      installJournalQuest(q, (board.id - 1) * perBoard + i);
    }
    saved.lastFrame = state().gameSeconds;
  }
  function syncJournal(q) {
    if (!q.journalId) return;
    var d = $dataQuests[q.journalId];
    if (!d) return;
    var progress = q.progress;
    if (q.type === 'gather') {
      var item = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId];
      progress = item ? $gameParty.numItems(item) : 0;
    }
    var objective = q.objective + ' (' + Math.min(progress, q.amount) + '/' + q.amount + ')';
    d.objectives[1] = JSON.stringify(objective);
    d.description[1] = JSON.stringify(q.complete ? q.objective + '.' : q.objective + '. \\c[2]Expires in ' + formatRemaining(q) + '.\\c[0] \\c[6]Return to the ' + boards[q.boardId - 1].name + ' Quest Board before time runs out to redeem your reward.\\c[0]');
    if (q.complete && $gameSystem._questsKnown.contains(q.journalId)) {
      $gameSystem.questObjectivesCompleteAll(q.journalId);
    }
  }
  function formatRemaining(q) {
    var bs = state().boards[q.boardId];
    var seconds = Math.max(0, intervalSeconds - (state().gameSeconds - (bs ? bs.lastFrame : state().gameSeconds)));
    var minutes = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    return minutes + ':' + String(secs).padZero(2);
  }
  function complete(q) {
    if (q.complete) return;
    q.complete = true;
    q.progress = q.amount;
    syncJournal(q);
  }
  function claim(q) {
    if (!q || !q.complete || q.claimed) return false;
    if (q.type === 'gather' || q.type === 'craft') {
      var item = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId];
      if (!item || $gameParty.numItems(item) < q.amount) return false;
      $gameParty.loseItem(item, q.amount, false);
    }
    q.claimed = true;
    if (q.journalId && $gameSystem._questsKnown.contains(q.journalId)) $gameSystem.questSetCompleted(q.journalId);
    var board = boards[q.boardId - 1];
    if (board && q.boardQuestPoints) {
      $gameVariables.setValue(questPointsVariable,
        Number($gameVariables.value(questPointsVariable) || 0) + q.boardQuestPoints);
    }
    $gameParty.gainGold(q.gold);
    $gameParty.members().forEach(function(actor) { actor.gainExp(q.exp); });
    if (q.itemReward) {
      var rewardItem = $dataItems[q.itemReward.id];
      if (rewardItem) $gameParty.gainItem(rewardItem, q.itemReward.amount, false);
    }
    if ($gameTemp && $gameTemp.queuePopup) {
      $gameTemp.queuePopup({ type: 'gold', amount: q.gold });
      $gameTemp.queuePopup({ type: 'exp', amount: q.exp });
    }
    return true;
  }
  function activeQuests() {
    var s = state();
    return boards.reduce(function(all, b) { var x = s.boards[b.id]; return all.concat(x ? x.offers.filter(function(q) { return q.accepted && !q.complete; }) : []); }, []);
  }

  Game_System.prototype.rqForceRefresh = function(boardId) {
    boardData(boardId).forEach(function(b) { refreshBoard(b, state().boards[b.id]); });
  };
  Game_System.prototype.rqForceFinish = function(boardId) {
    boardData(boardId).forEach(function(b) {
      var bs = boardState(b);
      bs.offers.forEach(function(q, i) {
        q.accepted = true;
        installJournalQuest(q, (b.id - 1) * perBoard + i);
        complete(q); claim(q);
      });
    });
  };
  Game_System.prototype.rqOpenBoard = function(boardId) {
    SceneManager.push(Scene_RotatingQuestBoard);
    SceneManager.prepareNextScene(Number(boardId));
  };

  var _extractSaveContents = DataManager.extractSaveContents;
  DataManager.extractSaveContents = function(contents) {
    _extractSaveContents.call(this, contents);
    if (!$gameSystem) return;
    var s = state();
    s.lastClock = $gameVariables && $gameVariables.GetDaynightSeconds ? $gameVariables.GetDaynightSeconds() : 0;
    boards.forEach(function(b) {
      var bs = s.boards[b.id];
      if (!bs) return;
      bs.offers.forEach(function(q, i) {
        installJournalQuest(q, (b.id - 1) * perBoard + i);
        syncJournal(q);
      });
    });
  };

  var _sceneUpdate = SceneManager.updateScene;
  SceneManager.updateScene = function() {
    _sceneUpdate.call(this);
    if (!$gameSystem || !$gameParty) return;
    var scene = this._scene;
    if (!scene || scene instanceof Scene_Title) return;
    var s = state(); updateGameClock();
    if (Math.floor(s.gameSeconds) !== s._journalSecond) {
      s._journalSecond = Math.floor(s.gameSeconds);
      activeQuests().forEach(syncJournal);
    }
    boards.forEach(function(b) {
      var bs = s.boards[b.id];
      if (bs && s.gameSeconds - bs.lastFrame >= intervalSeconds) {
        refreshBoard(b, bs);
        if (scene instanceof Scene_RotatingQuestBoard && scene._board && scene._board.id === b.id) scene.onRotationRefresh();
      }
    });
    boards.forEach(function(b) { var bs = s.boards[b.id]; if (!bs) return; bs.offers.forEach(function(q) {
      if (!q.accepted || q.complete) return;
      if (q.type === 'gather' && $gameParty.numItems($dataItems[q.targetId]) >= q.amount) complete(q);
    }); });
  };

  var _enemyDie = Game_Enemy.prototype.die;
  Game_Enemy.prototype.die = function() {
    _enemyDie.call(this);
    activeQuests().forEach(function(q) { if (q.type === 'hunt' && q.targetId === this.enemyId()) { q.progress++; if (q.progress >= q.amount) complete(q); else syncJournal(q); } }, this);
  };
  var _gainItem = Game_Party.prototype.gainItem;
  Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
    _gainItem.call(this, item, amount, includeEquip);
    if (amount > 0) activeQuests().forEach(function(q) {
      var obj = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId];
      if (q.type === 'gather' && obj === item && this.numItems(item) >= q.amount) complete(q);
    }, this);
  };
  if (window.Scene_Synthesis) {
    var _synthOk = Scene_Synthesis.prototype.onNumberOk;
    Scene_Synthesis.prototype.onNumberOk = function() {
      var made = this._item;
      _synthOk.call(this);
      activeQuests().forEach(function(q) {
        var target = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId];
        if (q.type === 'craft' && target === made) complete(q);
      });
    };
  }

  var _pluginCommand = Game_Interpreter.prototype.pluginCommand;
  Game_Interpreter.prototype.pluginCommand = function(command, args) {
    _pluginCommand.call(this, command, args);
    if (command === 'RotatingQuests' && args[0] && args[0].toLowerCase() === 'open') $gameSystem.rqOpenBoard(args[1] || 1);
  };

  function Window_RQTitle() { this.initialize.apply(this, arguments); }
  Window_RQTitle.prototype = Object.create(Window_Base.prototype); Window_RQTitle.prototype.constructor = Window_RQTitle;
  Window_RQTitle.prototype.initialize = function(board) { Window_Base.prototype.initialize.call(this, 0, 0, Graphics.boxWidth, this.fittingHeight(1)); this._board = board; this.refresh(); };
  Window_RQTitle.prototype.refresh = function() {
    this.contents.clear();
    var left = this._board.name + ' Quest Board • ';
    var right = 'Resets in ' + formatRemaining({boardId:this._board.id});
    this.changeTextColor(this.systemColor());
    var x = (this.contentsWidth() - this.textWidth(left + right)) / 2;
    this.drawText(left, x, 0, this.textWidth(left));
    this.resetTextColor();
    this.drawText(right, x + this.textWidth(left), 0, this.textWidth(right));
  };
  function Window_RQList(board) { this.initialize.apply(this, arguments); }
  Window_RQList.prototype = Object.create(Window_Selectable.prototype); Window_RQList.prototype.constructor = Window_RQList;
  Window_RQList.prototype.initialize = function(board, y, h) { this._board = board; Window_Selectable.prototype.initialize.call(this, 0, y, Math.floor(Graphics.boxWidth * 0.42), h); this.refresh(); this.select(0); this.activate(); };
  Window_RQList.prototype.maxItems = function() { return boardState(this._board).offers.length + 1; };
  Window_RQList.prototype.itemHeight = function() { return this.lineHeight() * 2; };
  Window_RQList.prototype.drawItem = function(index) { var offers = boardState(this._board).offers; var r = this.itemRectForText(index); if (index === offers.length) { this.resetTextColor(); this.drawText('Refresh Board', r.x, r.y, r.width); this.changeTextColor(this.systemColor()); this.drawText(this._board.refreshCost + ' G', r.x, r.y + this.lineHeight(), r.width); this.resetTextColor(); return; } var q = offers[index]; if (!q) return; this.changeTextColor(q.complete ? this.textColor(3) : this.normalColor()); this.drawText(q.title, r.x, r.y, r.width); this.changeTextColor(this.systemColor()); this.drawText(q.claimed ? 'Redeemed' : q.complete ? 'Ready to redeem' : q.accepted ? 'In journal' : 'Available', r.x, r.y + this.lineHeight(), r.width); this.resetTextColor(); };
  Window_RQList.prototype.refresh = function() { this.createContents(); this.drawAllItems(); };
  Window_RQList.prototype.playOkSound = function() {
    var offers = boardState(this._board).offers;
    if (this.index() === offers.length && $gameParty.gold() < this._board.refreshCost) SoundManager.playBuzzer();
    else Window_Selectable.prototype.playOkSound.call(this);
  };
  function Window_RQDetail() { this.initialize.apply(this, arguments); }
  Window_RQDetail.prototype = Object.create(Window_Base.prototype); Window_RQDetail.prototype.constructor = Window_RQDetail;
  Window_RQDetail.prototype.initialize = function(x, y, w, h) { Window_Base.prototype.initialize.call(this, x, y, w, h); this._quest = null; };
  Window_RQDetail.prototype.setQuest = function(q) { this._quest = q; this.refresh(); };
  Window_RQDetail.prototype.showRefreshText = function(cost) {
    this._quest = null;
    this.contents.clear();
    var wrap = function(text, width, measure) { var words = text.split(' '), lines = [], line = ''; for (var i = 0; i < words.length; i++) { var next = line ? line + ' ' + words[i] : words[i]; if (line && measure(next) > width) { lines.push(line); line = words[i]; } else line = next; } if (line) lines.push(line); return lines; };
    var first = wrap('Pay ' + cost + ' Gold to replace this board’s requests.', this.contentsWidth(), this.textWidth.bind(this));
    first.forEach(function(line, i) { this.drawText(line, 0, this.lineHeight() * i, this.contentsWidth()); }, this);
    var warning = wrap('All board quests, including accepted requests, will be deleted.', this.contentsWidth(), this.textWidth.bind(this));
    this.changeTextColor(this.textColor(2));
    warning.forEach(function(line, i) { this.drawText(line, 0, this.lineHeight() * (first.length + i), this.contentsWidth()); }, this);
    this.resetTextColor();
    var goldY = this.lineHeight() * (first.length + warning.length);
    var label = 'You have ';
    this.drawText(label, 0, goldY, this.textWidth(label));
    var iconX = this.textWidth(label);
    this.drawIcon(313, iconX, goldY);
    this.drawText(' ' + $gameParty.gold() + ' G.', iconX + Window_Base._iconWidth, goldY, this.contentsWidth() - iconX - Window_Base._iconWidth);
  };
  function Window_RQConfirm() { this.initialize.apply(this, arguments); }
  Window_RQConfirm.prototype = Object.create(Window_Command.prototype); Window_RQConfirm.prototype.constructor = Window_RQConfirm;
  Window_RQConfirm.prototype.windowWidth = function() { return 360; };
  Window_RQConfirm.prototype.numVisibleRows = function() { return 2; };
  Window_RQConfirm.prototype.makeCommandList = function() { this.addCommand('Pay and refresh', 'yes'); this.addCommand('Cancel', 'no'); };
  Window_RQDetail.prototype.refresh = function() {     this.contents.clear();     var q = this._quest;     if (!q) { this.drawText('Select a request to see the details.', 0, 0, this.contentsWidth()); return; }     this.changeTextColor(this.systemColor()); this.drawText(q.objective, 0, 0, this.contentsWidth()); this.resetTextColor();     var progress = q.progress;     if (q.type === 'gather' || q.type === 'craft') { var obj = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId]; progress = obj ? $gameParty.numItems(obj) : 0; }     this.drawText('Progress: ' + Math.min(progress, q.amount) + ' / ' + q.amount, 0, this.lineHeight() * 2, this.contentsWidth());     this.drawText('Rewards:', 0, this.lineHeight() * 3, this.contentsWidth());     this.drawText('• ' + q.gold + ' Gold', 8, this.lineHeight() * 4, this.contentsWidth() - 8);     this.drawText('• ' + q.exp + ' EXP', 8, this.lineHeight() * 5, this.contentsWidth() - 8);     this.drawText('• ' + q.boardQuestPoints + ' Quest Points', 8, this.lineHeight() * 6, this.contentsWidth() - 8);     var nextLine = 7;     if (q.itemReward && $dataItems[q.itemReward.id]) { var rewardItem = $dataItems[q.itemReward.id]; this.drawText('• ' + (q.itemReward.amount > 1 ? q.itemReward.amount + ' ' : '') + rewardItem.name, 8, this.lineHeight() * nextLine, this.contentsWidth() - 8); nextLine++; }     this.drawText(q.claimed ? 'Reward redeemed.' : q.complete ? 'Press OK to redeem your reward.' : q.accepted ? 'In your journal' : 'Press OK to accept this request.', 0, this.lineHeight() * (nextLine + 1), this.contentsWidth());   };
  function Scene_RotatingQuestBoard() { this.initialize.apply(this, arguments); }
  Scene_RotatingQuestBoard.prototype = Object.create(Scene_MenuBase.prototype); Scene_RotatingQuestBoard.prototype.constructor = Scene_RotatingQuestBoard;
  Scene_RotatingQuestBoard.prototype.prepare = function(boardId) { this._boardId = boardId; };
  Scene_RotatingQuestBoard.prototype.create = function() { Scene_MenuBase.prototype.create.call(this); this._board = boards[this._boardId - 1] || boards[0]; if (!this._board) return; boardState(this._board); var h = this.calcWindowHeight ? this.calcWindowHeight(1, false) : 72; this._title = new Window_RQTitle(this._board); this.addWindow(this._title); var y = this._title.height; var bottomH = this.calcWindowHeight ? this.calcWindowHeight(1, false) : 72; this._list = new Window_RQList(this._board, y, Graphics.boxHeight - y - bottomH); this._detail = new Window_RQDetail(this._list.width, y, Graphics.boxWidth - this._list.width, this._list.height); this._hint = new Window_Base(0, Graphics.boxHeight - bottomH, Graphics.boxWidth, bottomH); this._hint.drawText('OK: Accept / Redeem / Refresh    Cancel: Close', 0, 0, this._hint.contentsWidth(), 'center'); this.addWindow(this._list); this.addWindow(this._detail); this.addWindow(this._hint); this._list.setHandler('ok', this.onQuestOk.bind(this)); this._list.setHandler('cancel', this.popScene.bind(this)); this._list.setHandler('cursor-move', this.onCursorMove.bind(this)); this.onCursorMove(); };
  var _rqBoardUpdate = Scene_RotatingQuestBoard.prototype.update;
  Scene_RotatingQuestBoard.prototype.update = function() { _rqBoardUpdate.call(this); if (this._title && Math.floor(state().gameSeconds) !== this._lastShownSecond) { this._lastShownSecond = Math.floor(state().gameSeconds); this._title.refresh(); if (this._detail && this._list && this._list.index() === boardState(this._board).offers.length) this._detail.showRefreshText(this._board.refreshCost); else if (this._detail && this._detail._quest) this._detail.refresh(); } if (this._rqNotice && --this._rqNoticeFrames <= 0) { this._rqNotice.close(); this._rqNotice = null; } };
  Scene_RotatingQuestBoard.prototype.openRefreshConfirm = function() {
    if ($gameParty.gold() < this._board.refreshCost) { this._list.activate(); this.showBoardNotice('Not enough Gold to refresh.'); return; }
    var self = this;
    this._rqConfirmText = new Window_Base(Math.floor((Graphics.boxWidth - 520) / 2), Math.floor(Graphics.boxHeight / 2) - 125, 520, 126);
    this._rqConfirmText.drawText('Refresh for ' + this._board.refreshCost + ' Gold?', 0, 0, this._rqConfirmText.contentsWidth(), 'center');
    this._rqConfirmText.drawText('This deletes all accepted quests on this board.', 0, this._rqConfirmText.lineHeight(), this._rqConfirmText.contentsWidth(), 'center');
    this._rqConfirm = new Window_RQConfirm(Math.floor((Graphics.boxWidth - 360) / 2), Math.floor(Graphics.boxHeight / 2) + 12);
    this._rqConfirm.setHandler('yes', function() { if ($gameParty.gold() < self._board.refreshCost) { self.closeRefreshConfirm(); self.showBoardNotice('Not enough Gold to refresh.'); return; } $gameParty.loseGold(self._board.refreshCost); refreshBoard(self._board, boardState(self._board)); self.closeRefreshConfirm(); self.onRotationRefresh(); });
    this._rqConfirm.setHandler('no', function() { self.closeRefreshConfirm(); });
    this._rqConfirm.setHandler('cancel', function() { self.closeRefreshConfirm(); });
    this.addWindow(this._rqConfirm); this.addWindow(this._rqConfirmText); this._list.deactivate(); this._rqConfirm.activate(); this._rqConfirm.select(0);
  };
  Scene_RotatingQuestBoard.prototype.closeRefreshConfirm = function() { if (this._rqConfirm) this._rqConfirm.close(); if (this._rqConfirmText) this._rqConfirmText.close(); this._rqConfirm = null; this._rqConfirmText = null; this._list.activate(); };
  Scene_RotatingQuestBoard.prototype.showBoardNotice = function(text) {
    if (!this._rqNotice) { this._rqNotice = new Window_Base(Math.floor((Graphics.boxWidth - 380) / 2), 82, 380, 82); this.addWindow(this._rqNotice); }
    this._rqNotice.contents.clear(); this._rqNotice.drawText(text, 0, 0, this._rqNotice.contentsWidth(), 'center'); this._rqNotice.open(); this._rqNoticeFrames = 150;
  };
  Scene_RotatingQuestBoard.prototype.onRotationRefresh = function() {
    if (!this._list) return;
    this._list.refresh();
    this._list.select(0);
    this.onCursorMove();
    this.showBoardNotice('Rotating quests updated!');
  };
  Scene_RotatingQuestBoard.prototype.onCursorMove = function() { var offers = boardState(this._board).offers; if (this._list.index() === offers.length) this._detail.showRefreshText(this._board.refreshCost); else this._detail.setQuest(offers[this._list.index()]); };
  Scene_RotatingQuestBoard.prototype.onQuestOk = function() { var offers = boardState(this._board).offers; if (this._list.index() === offers.length) { this.openRefreshConfirm(); return; } var q = offers[this._list.index()]; if (q && q.complete) claim(q); else if (q && !q.accepted) { var slot = (this._board.id - 1) * perBoard + this._list.index(); q.accepted = true; installJournalQuest(q, slot); syncJournal(q); if (q.type === 'gather' || q.type === 'craft') { var obj = q.targetKind === 1 ? $dataItems[q.targetId] : q.targetKind === 2 ? $dataWeapons[q.targetId] : $dataArmors[q.targetId]; if ($gameParty.numItems(obj) >= q.amount) complete(q); } } this._list.refresh(); this._detail.setQuest(q); this._list.activate(); };
  var _rqUpdate = Window_RQList.prototype.update;
  Window_RQList.prototype.update = function() { _rqUpdate.call(this); if (this.active && this._lastIndex !== this.index()) { this._lastIndex = this.index(); if (SceneManager._scene.onCursorMove) SceneManager._scene.onCursorMove(); } };

  if (window.Window_QuestData) {
    var _rqDrawQuestData = Window_QuestData.prototype.drawQuestData;
    Window_QuestData.prototype.drawQuestData = function() {
      var data = $dataQuests[this._questId];
      if (data && data.type === questType) {
        var id = this._questId;
        var found = boards.some(function(b) {
          var bs = state().boards[b.id];
          return bs && bs.offers.some(function(q) { return q.journalId === id; });
        });
        if (!found) {
          this.contents.clear();
          this.resetTextColor();
          this.drawText('This quest has expired.', 0, 0, this.contentsWidth());
          this._allTextHeight = this.lineHeight();
          return;
        }
      }
      _rqDrawQuestData.call(this);
    };
    var _rqGetQuestSubtext = Window_QuestData.prototype.getQuestSubtext;
    Window_QuestData.prototype.getQuestSubtext = function() {
      var data = $dataQuests[this._questId];
      if (data && data.type === questType) {
        var value = data.subtext[$gameSystem.getQuestSubtextIndex(this._questId)];
        if (value === undefined || value === null || value === '') return '';
        try { return JSON.parse(value); } catch (e) { return String(value); }
      }
      return _rqGetQuestSubtext.call(this);
    };
    var _rqRewardStatus = Game_System.prototype.getQuestRewardStatus;
    Game_System.prototype.getQuestRewardStatus = function(questId, rewardId) {
      this.initQuestSettings();
      this._questsRewardsClaimed[questId] = this._questsRewardsClaimed[questId] || [];
      this._questsRewardsDenied[questId] = this._questsRewardsDenied[questId] || [];
      return _rqRewardStatus.call(this, questId, rewardId);
    };
    var _rqObjectiveStatus = Game_System.prototype.getQuestObjectiveStatus;
    Game_System.prototype.getQuestObjectiveStatus = function(questId, objectiveId) {
      this.initQuestSettings();
      this._questsObjectivesCompleted[questId] = this._questsObjectivesCompleted[questId] || [];
      this._questsObjectivesFailed[questId] = this._questsObjectivesFailed[questId] || [];
      return _rqObjectiveStatus.call(this, questId, objectiveId);
    };
    var _rqGetQuestDescription = Window_QuestData.prototype.getQuestDescription;
    Window_QuestData.prototype.getQuestDescription = function() {
      var data = $dataQuests[this._questId];
      if (data && data.type === questType) {
        var index = $gameSystem.getQuestDescriptionIndex(this._questId);
        var value = data.description[index];
        if (value === undefined || value === null || value === '') return '';
        try { return JSON.parse(value); } catch (e) { return String(value); }
      }
      return _rqGetQuestDescription.call(this);
    };
    var _rqQuestDataUpdate = Window_QuestData.prototype.update;
    Window_QuestData.prototype.update = function() {
      _rqQuestDataUpdate.call(this);
      var id = this._questId;
      if (id && $dataQuests[id] && $dataQuests[id].type === questType) {
        var second = Math.floor(state().gameSeconds);
        if (this._heroRqSecond !== second) { this._heroRqSecond = second; this.refresh(); }
      }
    };
  }
  window.Scene_RotatingQuestBoard = Scene_RotatingQuestBoard;
})();
