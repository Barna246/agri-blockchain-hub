const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const read = file => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', file), 'utf8');
// Fixed fixtures keep the tests independent of editorial additions and expiry.
const common = {region: 'Nigeria / Africa', amount: 'See source', review: '2026-12-30',
  eligibility: 'Agriculture', source: 'Publisher', url: 'https://example.org/'};
const original = [
  {...common, title: 'Funding round', type: 'Funding', deadline: '2026-12-31'},
  {...common, title: 'Bayer', type: 'Accelerator', deadline: '2027-01-25',
    region: 'Nigeria / Africa / International', url: 'https://example.org/award'},
  {...common, title: 'Fund for Innovation', type: 'Grant', deadline: null}
];
const tick = () => new Promise(resolve => setImmediate(resolve));

async function board(t, file = 'index.html', data = original) {
  const dom = new JSDOM(read(file), {runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window;
  t.after(() => w.close());
  let day = '2026-12-30';
  w.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [day + 'T12:00:00Z'])); }
  };
  w.AbortSignal = AbortSignal;
  w.setInterval = () => 0;
  w.fetch = async () => ({ ok: true, json: async () => data });
  w.eval(read('opportunities.js'));
  await tick();
  const $ = id => w.document.getElementById(id);
  return {
    w, $, count: () => $('oppCards').children.length,
    date: d => { day = d; },
    change(id, value) {
      $(id).value = value;
      $(id).dispatchEvent(new w.Event(id === 'oppSearch' ? 'input' : 'change'));
    },
    refresh: () => $('oppRefresh').onclick()
  };
}

for (const file of ['index.html', 'opportunities.html']) {
  test(file + ' combines Nigeria, type and search filters inline', async t => {
    const { $, change, count } = await board(t, file);
    change('oppRegion', 'Nigeria');
    assert.equal(count(), 3);
    assert.equal($('oppCards').querySelectorAll(file === 'index.html' ? 'h3' : 'h2').length, 3);
    change('oppType', 'Accelerator');
    change('oppSearch', ' bAyEr ');
    assert.equal(count(), 1);
    assert.equal($('oppCards').querySelector('a').href, 'https://example.org/award');
    change('oppSearch', 'no-match');
    assert.match($('oppStatus').textContent, /No matches/);
    change('oppSearch', '');
    assert.equal(count(), 1);
  });
}

test('Keeps the deadline day, expires offline and retains the rolling call', async t => {
  const { $, w, count, date, refresh } = await board(t);
  date('2026-12-31');
  await refresh();
  assert.equal(count(), 3);
  w.fetch = async () => { throw Error('offline'); };
  date('2027-01-01');
  await refresh();
  assert.equal(count(), 2);
  assert.match($('oppStatus').textContent, /stale/);
  date('2027-01-26');
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.equal(count(), 1);
  assert.match($('oppCards').textContent, /Fund for Innovation/);
});

test('Skips malformed dates and broken links and renders titles as text', async t => {
  const item = original[0];
  const { $, count } = await board(t, 'index.html', [
    null, {...item, deadline: '2026-02-30'}, {...item, url: 'not a URL'},
    {...item, review: ''}, {...item, title: '<b>Test</b>'}
  ]);
  assert.equal(count(), 1);
  assert.equal($('oppCards').querySelector('b'), null);
  assert.equal($('oppCards').querySelector('h3').textContent, '<b>Test</b>');
});

test('Poll retains focus and an invalid response does not wipe the last good list', async t => {
  const { $, w, refresh, count } = await board(t);
  const link = $('oppCards').querySelector('a');
  link.focus();
  await refresh();
  assert.equal(w.document.activeElement, link);
  w.fetch = async () => ({ok: true, json: async () => [{}]});
  await refresh();
  assert.equal(count(), 3);
  assert.equal(w.document.activeElement, link);
  assert.match($('oppStatus').textContent, /stale/);
});

test('Refresh is single-flight and recovers after failure', async t => {
  const { $, w, refresh } = await board(t);
  let calls = 0, resolve;
  w.fetch = () => { calls++; return new Promise(r => { resolve = r; }); };
  const first = refresh();
  await refresh();
  assert.equal(calls, 1);
  resolve({ok: false});
  await first;
  assert.equal($('oppRefresh').hasAttribute('aria-disabled'), false);
  w.fetch = async () => ({ok: true, json: async () => original});
  await refresh();
  assert.equal($('oppStatus').textContent, '3 listings.');
});
