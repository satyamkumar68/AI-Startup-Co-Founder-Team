import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchRun } from '../src/services/runSocket.ts';

function setup(t) {
  const timers = new Map();
  const sockets = [];
  let seq = 0;
  globalThis.window = {
    setTimeout(fn, delay) { timers.set(++seq, { fn, delay }); return seq; },
    clearTimeout(id) { timers.delete(id); },
  };
  const original = globalThis.WebSocket;
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() { sockets.push(this); }
    send(data) { this.sent = data; }
    close() { this.closed = true; }
    emit(event) { this.onmessage({ data: JSON.stringify(event) }); }
  };
  const events = [];
  const sync = t.mock.fn();
  const stop = watchRun('ws://localhost/run', 'run', {
    onOpen() {}, onEvent(event) { events.push(event); }, reconcile: sync,
  });
  t.after(() => {
    stop();
    globalThis.WebSocket = original;
    delete globalThis.window;
  });
  function tick(delay) {
    assert.equal(timers.size, 1);
    const [id, timer] = timers.entries().next().value;
    assert.equal(timer.delay, delay);
    timers.delete(id);
    timer.fn();
  }
  return { sockets, timers, tick, stop, sync, events };
}

test('healthy heartbeats do not poll, missed pong triggers recovery', (t) => {
  const { sockets, tick, sync } = setup(t);
  sockets[0].onopen();
  tick(20000);
  assert.equal(sockets[0].sent, 'ping');
  sockets[0].emit({ type: 'pong', status: 'running' });
  assert.equal(sync.mock.callCount(), 1);
  tick(20000);
  tick(10000);
  assert.equal(sync.mock.callCount(), 2);
  tick(1000);
  sockets[1].onopen();
  assert.equal(sync.mock.callCount(), 3);
  sockets[1].emit({ type: 'pong', status: 'completed' });
  assert.equal(sync.mock.callCount(), 4);
});

test('drop stale sockets, other runs and duplicate terminal messages', (t) => {
  const { sockets, events, stop, timers, tick } = setup(t);
  const event = { type: 'run_completed', stream_id: 'worker', event_id: 8, run_id: 'run' };
  sockets[0].onopen();
  sockets[0].emit(event);
  sockets[0].onclose();
  tick(1000);
  sockets[1].onopen();
  sockets[0].emit({ ...event, event_id: 9 });
  sockets[1].emit(event);
  sockets[1].emit({ ...event, run_id: 'other', event_id: 10 });
  assert.deepEqual(events, [event]);
  stop();
  sockets[1].onclose();
  assert.equal(timers.size, 0);
});

test('repeated disconnects back off and cleanup cancels retries', (t) => {
  const { sockets, stop, timers, tick } = setup(t);
  for (const delay of [1000, 2000, 4000, 8000, 15000, 15000]) {
    sockets.at(-1).onerror();
    sockets.at(-1).onclose();
    tick(delay);
  }
  sockets.at(-1).onclose();
  stop();
  assert.equal(timers.size, 0);
});
