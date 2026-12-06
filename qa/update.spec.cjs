// Run: node qa/update.spec.cjs
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const handlers = {}, navigated = [], deleted = [];
const scope = 'https://kairi-studio.github.io/cactus-factory/';
function client(id, version, url = scope) {
  return { id, url, postMessage(message, ports) {
    assert.equal(message.type, 'CACTUS_CHECK_PAGE_VERSION');
    if (version) ports[0].reply({ data: { version } });
  }, navigate(url) { navigated.push({ id, url }); return Promise.resolve(); } };
}
class TestChannel {
  constructor() {
    this.port1 = { onmessage: null, close() {} };
    this.port2 = { reply: event => this.port1.onmessage(event) };
  }
}
const swSource = fs.readFileSync(require('node:path').join(__dirname, '../sw.js'), 'utf8');
const currentVersion = swSource.match(/const APP_VERSION = "(\d+)"/)[1];
const currentCache = swSource.match(/const CACHE_NAME = "([^"]+)"/)[1];
const context = vm.createContext({
  Promise, MessageChannel: TestChannel, clearTimeout,
  setTimeout: fn => setTimeout(fn, 5),
  self: { registration: { scope }, addEventListener: (name, fn) => handlers[name] = fn,
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([
      client('legacy', null), client('outdated', '305'), client('current', currentVersion),
      client('other-game', null, 'https://kairi-studio.github.io/kanji-quest/')
    ]) } },
  caches: { keys: () => Promise.resolve(['cactus-factory-old',currentCache,'other-game']),
    delete: key => { deleted.push(key); return Promise.resolve(true); } }
});
vm.runInContext(swSource, context);
let activation;
handlers.activate({ waitUntil: promise => activation = promise });
activation.then(() => {
  assert.deepEqual(navigated.map(x => x.id).sort(), ['legacy', 'outdated']);
  assert.ok(navigated.every(x => x.url === scope), 'reload original URL only');
  assert.deepEqual(deleted, ['cactus-factory-old']);
  console.log('PASS: old pages reload, current pages do not loop, other apps untouched, only old app caches removed');
}).catch(error => { console.error(error); process.exitCode = 1; });
