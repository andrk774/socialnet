// Observational audit, not regression expectations: PASS means the current defect
// was reproduced. Run explicitly; after fixes these assertions should change/fail.
// Executes the real importer/history code with fake services; no accounts/network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const observations = [];
const sample = (key, extra = {}) => ({key, title: key, artist: 'Audit fixture', available: true,
  has_cover: false, playlists: [], playlistOrder: {}, ...extra});

async function importer(items) {
  const storage = new Map(), elements = [], uploads = [], posts = [], audioAttempts = [], timers = new Map();
  const fault = {cover: false, audio: false, playlist: false, uploadStatus: 0};
  let serial = 0, audioSerial = 0;
  const create = tag => {
    const e = {tag, style: {}, children: [], append(...a) {this.children.push(...a);},
      setAttribute() {}, removeAttribute() {}, replaceChildren() {this.children = [];}, pause() {}, remove() {}};
    elements.push(e); return e;
  };
  const ctx = vm.createContext({Date, AbortController, Error, JSON, Map, Set, Object, Number,
    URL: {createObjectURL: () => 'blob:audit', revokeObjectURL() {}},
    setTimeout(fn) {const id = ++serial; timers.set(id, fn); return id;}, clearTimeout(id) {timers.delete(id);},
    location: {origin: 'https://social.example', protocol: 'https:', hostname: 'social.example'},
    window: {addEventListener() {}}, document: {createElement: create, body: create('body')},
    navigator: {locks: {request: async (name, options, fn) => fn({})}},
    me: () => ({id: 7}), confirm: () => true, prompt: () => null,
    localStorage: {getItem: k => storage.get(k) || null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k)},
    bridge: async (op, key) => {
      if (op === 'catalogue') return items.map(t => ({...t}));
      if (op === 'audio') {audioAttempts.push(key); if (fault.audio) throw Error('HTTP 403');}
      return {size: 100, type: op === 'cover' ? 'image/jpeg' : 'audio/mpeg'};
    },
    get: async () => ({uploader_id: 7}),
    post: async (url, body) => {posts.push({url, body}); if (fault.playlist) throw Error('HTTP 503'); return {id: 9};},
    upload: async (url, file, fields) => {
      uploads.push({url, fields});
      if (url === '/tracks' && fault.uploadStatus) {const e = Error(`HTTP ${fault.uploadStatus}`); e.status = fault.uploadStatus; throw e;}
      if (url.endsWith('/cover') && fault.cover) throw Error('HTTP 503');
      return {id: `11111111-1111-1111-1111-${String(++audioSerial).padStart(12, '0')}`};
    }});
  const body = fs.readFileSync(path.join(__dirname, 'auto-import-body.js'), 'utf8')
    .replace(/^  const .*await import.*\r?\n/gm, '');
  await vm.runInContext(`(async()=>{${body}})()`, ctx);
  return {storage, elements, uploads, posts, fault, audioAttempts,
    click: async name => {const b = elements.find(e => e.tag === 'button' && e.textContent === name); assert(b, name); await b.onclick();},
    tick: async () => {const next = timers.entries().next().value; assert(next, 'automatic tick scheduled'); timers.delete(next[0]); await next[1]();}};
}

async function observe(id, name, fn) {
  const evidence = await fn();
  observations.push({id, name, reproduced: true, evidence});
  console.log(`REPRODUCED ${id}: ${name}`);
}

(async () => {
  await observe('A1', 'Automatic mode does not recover a failed cover, including after restart', async () => {
    const s = await importer([sample('2_1', {has_cover: true})]); s.fault.cover = true;
    await s.click('Включить автоперенос'); s.fault.cover = false; await s.tick();
    await s.click('Остановить автоперенос'); await s.click('Включить автоперенос');
    assert.equal(s.uploads.filter(x => x.url.endsWith('/cover')).length, 1);
    assert(s.elements.some(x => x.textContent === 'Ошибка: HTTP 503'));
    await s.click('Повторить ошибки');
    assert.equal(s.uploads.filter(x => x.url.endsWith('/cover')).length, 2);
    assert.equal(s.uploads.filter(x => x.url === '/tracks').length, 1);
    return {automaticCoverAttempts: 1, afterManualRetry: 2, audioUploads: 1};
  });
  await observe('A2', 'Updated working source is not retried after an initial 403', async () => {
    const items = [sample('2_1')], s = await importer(items); s.fault.audio = true;
    await s.click('Включить автоперенос'); s.fault.audio = false; items[0] = sample('2_1', {url: 'https://audio.vkuseraudio.ru/refreshed.mp3'});
    await s.tick(); assert.equal(s.audioAttempts.length, 1); assert.equal(s.uploads.length, 0);
    await s.click('Остановить автоперенос'); await s.click('Включить автоперенос'); assert.equal(s.uploads.length, 1);
    return {attemptsBeforeRestart: 1, uploadsBeforeRestart: 0, uploadsAfterRestart: 1};
  });
  await observe('A3', 'Playlist memberships discovered after audio import are not synchronized', async () => {
    const items = [sample('2_1')], s = await importer(items); await s.click('Включить автоперенос');
    items[0] = sample('2_1', {playlists: ['Later'], playlistOrder: {Later: 0}}); await s.tick();
    assert.equal(s.posts.length, 0); assert.equal(s.uploads.length, 1);
    return {audioUploads: 1, playlistRequestsAfterDiscovery: 0};
  });
  await observe('A4', 'A temporarily unavailable first song is appended after the second song', async () => {
    const items = [sample('2_1', {available: false, playlists: ['List'], playlistOrder: {List: 0}}),
      sample('2_2', {playlists: ['List'], playlistOrder: {List: 1}})], s = await importer(items);
    await s.click('Включить автоперенос'); items[0].available = true; await s.tick();
    const mapping = JSON.parse(s.storage.get('sn-vk-import-7')).tracks;
    const actual = s.posts.filter(x => x.url === '/playlists/9/tracks').map(x =>
      Object.keys(mapping).find(k => mapping[k] === x.body.track_id));
    assert.deepEqual(actual, ['2_2', '2_1']);
    return {expectedOrder: ['2_1', '2_2'], appendRequestOrder: actual};
  });
  await observe('A5', 'Playlist creation failure is skipped on automatic restart after saved audio', async () => {
    const s = await importer([sample('2_1', {playlists: ['List'], playlistOrder: {List: 0}})]); s.fault.playlist = true;
    await s.click('Включить автоперенос'); s.fault.playlist = false; await s.click('Включить автоперенос');
    assert.equal(s.posts.length, 1); assert.equal(s.posts[0].url, '/playlists');
    assert.equal(s.uploads.length, 1);
    return {failedPlaylistRequests: 1, retryRequests: 0, audioUploads: 1};
  });
  await observe('A6', 'A download recorded as complete but deleted from disk is still skipped', async () => {
    const local = {}, files = [{id: 9, filename: 'C:\\Downloads\\socialnet-vk\\Fixture_2_1.mp3', state: 'complete', exists: false}];
    let downloadCalls = 0;
    const ctx = vm.createContext({chrome: {storage: {local: {get: async () => local, set: async x => Object.assign(local, x)}},
      downloads: {search: async () => files, onChanged: {addListener() {}}, download: async () => ++downloadCalls}},
      navigator: {locks: {request: async (key, fn) => fn()}}});
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'download-history.js'), 'utf8'), ctx);
    const first = await ctx.AudioDownloadHistory.check('2_1'); assert.equal(first, 'complete');
    files.length = 0; // now even browser history is gone: receipt remains authoritative.
    const next = await ctx.AudioDownloadHistory.start('2_1', {}); assert.equal(next.skipped, true); assert.equal(downloadCalls, 0);
    return {existsOnDisk: false, returnedState: first, downloadCalls};
  });
  await observe('A7', 'An explicit upload rejection (429) is treated as an unknown committed upload', async () => {
    const s = await importer([sample('2_1')]); s.fault.uploadStatus = 429;
    await s.click('Включить автоперенос');
    assert.equal(s.storage.get('sn-vk-auto-pending-7'), '2_1');
    assert(s.elements.some(x => x.textContent === 'Результат неизвестен: HTTP 429'));
    s.fault.uploadStatus = 0; await s.click('Включить автоперенос');
    assert.equal(s.uploads.length, 1);
    return {serverExplicitlyRejected: 429, pendingMarker: '2_1', automaticRetryAfterRecovery: false};
  });
  const output = path.resolve(__dirname, '../../artifacts/vk-audit-20261205'); fs.mkdirSync(output, {recursive: true});
  fs.writeFileSync(path.join(output, 'observations.json'), JSON.stringify({date: new Date().toISOString(),
    meaning: 'Reproduced defects, not a passing release gate. Mocked APIs, actual importer/history code.', observations}, null, 2));
})().catch(e => {console.error(e); process.exitCode = 1;});
