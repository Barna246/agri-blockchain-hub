(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const cards = $('oppCards'), refreshButton = $('oppRefresh');
  const heading = $('opportunities') ? 'h3' : 'h2';
  const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  const format = day => dateFormat.format(new Date(day));
  let items = [], loaded = false, busy = false, warning = '', lastView;

  function validDay(day) {
    return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  }

  function valid(item) {
    if (!item || !['title','type','region','amount','eligibility','url','source'].every(
      key => typeof item[key] === 'string' && item[key].trim())) return false;
    if (!validDay(item.review) || (item.deadline !== null && !validDay(item.deadline))) return false;
    try {
      const url = new URL(item.url);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch { return false; }
  }

  function card(item) {
    const article = document.createElement('article');
    article.className = 'update-card';
    const fields = [
      ['span', item.type + ' · ' + item.region],
      [heading, item.title],
      ['p', item.amount],
      ['p', item.eligibility],
      ['strong', item.deadline ? 'Deadline · ' + format(item.deadline) : 'Rolling applications'],
      ['small', item.source + ' · Reviewed ' + format(item.review)]
    ];
    for (const [tag, text] of fields) {
      const el = document.createElement(tag);
      el.textContent = text;
      article.append(el);
    }
    const link = document.createElement('a');
    link.href = item.url;
    link.textContent = 'Visit organizer ↗';
    link.setAttribute('aria-label', 'Visit organizer for ' + item.title);
    article.append(link);
    return article;
  }

  function render() {
    if (!loaded && !warning) return;
    const query = $('oppSearch').value.trim().toLowerCase();
    const type = $('oppType').value, region = $('oppRegion').value;
    // Keep the existing inclusive UTC date rule. Publishers set actual closing times.
    const today = new Date().toISOString().slice(0, 10);
    const active = items.filter(i => !i.deadline || i.deadline >= today);
    const list = active.filter(i => (!type || type === i.type) &&
      (!region || i.region.split(' / ').includes(region)) &&
      [i.title, i.amount, i.type, i.region, i.eligibility, i.source, i.deadline, i.review, i.url]
        .join(' ').toLowerCase().includes(query));
    const summary = list.length ? list.length + (list.length === 1 ? ' listing.' : ' listings.') :
      active.length ? 'No matches. Try another filter.' : 'No current listings. Check the sources below.';
    const status = [loaded ? summary : '', warning].filter(Boolean).join(' ');
    if ($('oppStatus').textContent !== status) $('oppStatus').textContent = status;

    // Leave focused links intact on the five-minute poll.
    const view = JSON.stringify(list);
    if (view === lastView) return;
    lastView = view;
    const focused = cards.contains(document.activeElement) ? document.activeElement.href : null;
    cards.replaceChildren(...list.map(card));
    if (focused) {
      const target = [...cards.querySelectorAll('a')].find(a => a.href === focused);
      (target || refreshButton).focus();
    }
  }

  async function refresh(manual = false) {
    if (busy) return;
    busy = true;
    refreshButton.setAttribute('aria-disabled', 'true');
    if (manual) $('oppStatus').textContent = 'Refreshing listings…';
    try {
      const res = await fetch('opportunities.json', {cache: 'no-cache', signal: AbortSignal.timeout(12000)});
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!Array.isArray(data)) throw Error();
      const checked = data.filter(valid);
      if (data.length && !checked.length) throw Error();
      items = checked;
      loaded = true;
      warning = checked.length === data.length ? '' : 'Some invalid listings were omitted.';
    } catch {
      warning = loaded ? 'Refresh failed. Saved details may be stale. Check the organizer.' :
        'Unable to load listings. Retry or check the sources below.';
    } finally {
      busy = false;
      refreshButton.removeAttribute('aria-disabled');
      render();
    }
  }

  for (const id of ['oppSearch','oppType','oppRegion']) {
    $(id).addEventListener(id === 'oppSearch' ? 'input' : 'change', render);
  }
  refreshButton.onclick = () => refresh(true);
  setInterval(() => { if (!document.hidden) { render(); refresh(); } }, 300000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  refresh();
})();
