const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const axe = require('axe-core');
const root = require('node:path').resolve(__dirname, '..') + '/';
const read = file => fs.readFileSync(root + file, 'utf8');

async function scan(file) {
  const dom = new JSDOM(read(file), {
    url: 'https://field.test/' + file, runScripts: 'outside-only', pretendToBeVisual: true
  });
  try {
    const w = dom.window;
    const local = ['content.json', 'sources.json', 'reviewed-updates.json', 'opportunities.json'];
    w.fetch = async u => {
      const data = local.includes(u) ? JSON.parse(read(u)) : {};
      // Keep the scan populated when all current calls have expired.
      if (u === 'opportunities.json') data.push({
        title: 'Test opportunity', type: 'Grant', region: 'Africa', amount: 'Funding',
        eligibility: 'Test', deadline: null, url: 'https://example.org/', source: 'Test', review: '2026-12-30'
      });
      return {ok: true, json: async () => data};
    };
    w.AbortController = global.AbortController;
    w.AbortSignal = global.AbortSignal;
    w.CSS = {escape: x => x};
    w.setInterval = () => 0;
    // Exercise each page's own scripts, including both copies of the opportunity board.
    for (const script of w.document.querySelectorAll('script[src]')) {
      w.eval(read(script.getAttribute('src')));
    }
    await new Promise(resolve => setImmediate(resolve));
    if (w.document.getElementById('oppCards') && !w.document.querySelector('#oppCards article')) {
      throw Error(file + ' did not render any opportunity cards for the scan');
    }
    w.eval(axe.source);
    const result = await w.axe.run(w.document, {
      rules: {'color-contrast': {enabled: false}},
      runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}
    });
    return {
      page: file,
      violations: result.violations.map(v => ({
        id: v.id, impact: v.impact, description: v.description, nodes: v.nodes.map(n => n.target)
      })),
      passedRules: result.passes.length,
      incomplete: result.incomplete.map(v => v.id)
    };
  } finally { dom.window.close(); }
}

(async () => {
  const report = [];
  for (const file of ['index.html','opportunities.html','watch.html','editor.html']) {
    report.push(await scan(file));
  }
  if (report.some(p => p.violations.length)) process.exitCode = 1;
  console.log(JSON.stringify(report, null, 2));
})();
