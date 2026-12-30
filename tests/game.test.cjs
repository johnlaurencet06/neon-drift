const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = ['settings.js', 'game.js']
  .map(file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8'))
  .join('\n');

// Run the actual game loop with a controllable clock and a renderer that records state.
function loadGame(storage = {}) {
  const elements = {};
  const listeners = {};
  const listen = (name, handler) => { listeners[name] = handler; };
  let now = 0;
  let nextFrame;
  const context = {
    document: {
      body: {dataset: {}},
      documentElement: {},
      addEventListener: listen,
      getElementById(id) {
        return elements[id] ??= {style: {}, addEventListener() {}, setAttribute() {}};
      },
      querySelectorAll: () => []
    },
    window: {addEventListener: listen},
    performance: {now: () => now},
    requestAnimationFrame(callback) { nextFrame = callback; },
    localStorage: {
      getItem: key => storage[key],
      setItem(key, value) { storage[key] = value; }
    },
    makeWorld: () => state => { context.state = state; }
  };
  vm.runInNewContext(source, context);
  assert.equal(elements.error?.textContent, undefined);
  return {
    context, elements, listeners,
    mode: () => context.document.body.dataset.mode,
    down: code => listeners.keydown({code, target: {}, preventDefault() {}}),
    up: code => listeners.keyup({code}),
    runFrames(count) {
      for (let i = 0; i < count; i++) nextFrame(now += 1000 / 60);
    }
  };
}

test('driving straight crashes near 102 m and keeps the record after retry and reload', () => {
  const storage = {};
  const game = loadGame(storage);
  assert.equal(game.mode(), 'menu');
  game.down('Enter');
  game.runFrames(240);
  assert.equal(game.mode(), 'over');
  assert.equal(Math.floor(game.context.state.distance), 102);
  game.elements.action.onclick();
  assert.equal(game.mode(), 'run');
  assert.equal(game.context.state.distance, 0);
  assert.equal(game.elements.meters.textContent, '0 m');
  assert.equal(loadGame(storage).elements.best.textContent, '102 m');
});

test('either outer lane clears the first vehicle and steering stops at the edge', () => {
  for (const [key, edge] of [['ArrowLeft', -4.07], ['KeyD', 4.07]]) {
    const game = loadGame();
    game.down('Enter');
    game.down(key);
    game.runFrames(240);
    assert.equal(game.mode(), 'run');
    assert.equal(game.context.state.x, edge);
    assert.ok(game.context.state.distance > 120);
  }
});

test('P freezes the run, resuming clears held keys, and losing focus pauses again', () => {
  const game = loadGame();
  game.down('Enter');
  game.down('KeyA');
  game.runFrames(10);
  game.down('KeyP');
  const distance = game.context.state.distance;
  game.runFrames(90);
  assert.equal(game.context.state.distance, distance);
  game.down('KeyP');
  game.runFrames(60);
  assert.ok(game.context.state.distance > distance);
  assert.ok(Math.abs(game.context.state.vx) < 0.01);
  game.listeners.blur();
  assert.equal(game.mode(), 'paused');
  game.elements.home.onclick();
  assert.equal(game.mode(), 'menu');
});

test('nitro drains, requires release after exhaustion and recharges', () => {
  const {context} = loadGame();
  const state = context.newRun();
  const held = new Set(['Space']);
  function advance(steps) {
    for (let i = 0; i < steps; i++) context.update(state, held, 1 / 120);
  }
  advance(120);
  assert.ok(state.speed > 170 && state.fuel < 0.65);
  advance(240);
  assert.ok(state.exhausted);
  held.clear();
  advance(120);
  assert.ok(state.fuel > 0.1 && !state.exhausted);
  const before = state.fuel;
  held.add('Space');
  advance(12);
  assert.ok(state.fuel < before);
});

test('each traffic group has distinct vehicles, an open lane and at least 88 m spacing', () => {
  const {context} = loadGame();
  const state = context.newRun();
  state.distance = 1000;
  for (let i = 0; i < 1000; i++) {
    state.traffic = [];
    const start = state.nextGroup;
    context.spawnGroup(state);
    const lanes = new Set(state.traffic.map(car => car.x));
    assert.ok(lanes.size === 1 || lanes.size === 2);
    assert.equal(lanes.size, state.traffic.length);
    assert.ok(state.nextGroup - start >= 88);
  }
});
