/*:
 * @plugindesc v1.0 Lets Character Creator EX read RPG Maker generator folders directly.
 * @author Hero
 * @help Place below SRD_CharacterCreatorEX. Reads img/SumRndmDde/character-creator-ex/{TV,TVD,Face,SV}/<age-or-gender>/ in place.
 * Source folders are not moved or renamed. Subfolders are merged into each section.
 */
(function() {
  'use strict';
  var cce = SRD && SRD.CharacterCreatorEX;
  if (!cce || !cce.getFileListNodeJs || !Utils.isNwjs()) return;
  var fs = require('fs');
  var path = require('path');
  var root = path.join(path.dirname(process.mainModule.filename), cce.path);
  var groups = { 'Rear Hair':'RearHair', 'Front Hair':'FrontHair', 'Clothing':'Clothing',
    'Body':'Body', 'Eyes':'Eyes', 'Eyebrows':'Eyebrows', 'Ears':'Ears', 'Nose':'Nose',
    'Mouth':'Mouth', 'Beard':'Beard', 'Accessory A':'AccA', 'Accessory B':'AccB',
    'Glasses':'Glasses', 'Beast Ears':'BeastEars', 'Tail':'Tail', 'Wing':'Wing' };
  var routes = {};
  var files = {};
  function walk(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).reduce(function(out, name) {
      var full = path.join(dir, name), st = fs.statSync(full);
      if (st.isDirectory()) return out.concat(walk(full));
      if (/\.png$/i.test(name)) out.push(full);
      return out;
    }, []);
  }
  function family(file) {
    var name = path.basename(file), prefix = name.match(/^(TV|TVD|FG|SV)_/i);
    if (!prefix || /_c\.png$/i.test(name)) return null;
    var part = name.match(/_(RearHair|FrontHair|Clothing|Body|Eyes|Eyebrows|Ears|Nose|Mouth|Beard|AccA|AccB|Glasses|BeastEars|Tail|Wing)/i);
    var index = name.match(/_p(\d+)/i);
    if (!part || !index) return null;
    var section = Object.keys(groups).filter(function(k) { return groups[k].toLowerCase() === part[1].toLowerCase(); })[0];
    return section ? { section:section, kind:prefix[1].toUpperCase(), part:part[1].toLowerCase(), index:index[1] } : null;
  }
  var all = ['TV','TVD','Face','SV'].reduce(function(a, dir) { return a.concat(walk(path.join(root, dir))); }, []);
  var lookup = {};
  all.forEach(function(f) {
    var x = family(f); if (!x) return;
    var kind = x.kind === 'FG' ? 'Face' : x.kind;
    var key = [x.section, x.part, x.index, kind].join('|');
    (lookup[key] = lookup[key] || []).push(f);
  });
  var baseFiles = all.filter(function(f) { var x = family(f); return x && x.kind === 'TV'; });
  baseFiles.forEach(function(f, n) {
    var x = family(f), id = 'G' + n + '_' + path.basename(f).replace(/\.png$/i,'');
    files[x.section] = files[x.section] || [];
    files[x.section].push(id);
    ['TV','TVD','Face','SV'].forEach(function(k) {
      var candidates = lookup[[x.section,x.part,x.index,k].join('|')] || [];
      // Some generator layers have no exact counterpart in every format.
      // Fall back to the source tile rather than leaving CCEX with a missing
      // URL (which aborts the creator scene).
      routes[id + '|' + k] = candidates.length ? candidates[0] : f;
    });
    routes[id + '|TV'] = f;
  });
  if (!baseFiles.length) return;
  var sections = Object.keys(files);
  cce.fileInfoStuff = { folders:sections };
  sections.forEach(function(s) { cce.fileInfoStuff[s + '/'] = files[s]; });
  var oldLoad = cce.loadImageWPath;
  cce.loadImageWPath = function(dir, name, hue, smooth) {
    var k = /\/walk\//i.test(dir) ? 'TV' : /\/dead\//i.test(dir) ? 'TVD' : /\/face\//i.test(dir) ? 'Face' : /\/sv\//i.test(dir) ? 'SV' : '';
    var file = routes[name + '|' + k];
    if (file) return ImageManager.loadBitmap(path.dirname(file).replace(/\\/g,'/') + '/', path.basename(file,'.png'), hue || 0, true);
    return oldLoad.call(this, dir, name, hue, smooth);
  };
  function configureSections() {
    if (typeof $dataCharacterCreator === 'undefined' || !$dataCharacterCreator) return;
    sections.forEach(function(s) {
      if (!$dataCharacterCreator[s]) $dataCharacterCreator[s] = { label:s, direction:0, source:'Walk', color:false, condition:'true', colors:[] };
    });
  }
  cce.getFolderList = function() { configureSections(); return sections; };
  cce.getFileList = function(folder) { return cce.fileInfoStuff[folder] || []; };
  cce.priorities = sections.slice();
  cce.order = sections.slice();
})();
