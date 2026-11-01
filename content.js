(() => {
  'use strict';

  // YouTube replaces page contents during navigation. Keep our controls outside
  // its render tree and change only our own root classes, never YouTube data.
  if (document.getElementById('intent-learning-dock')) return;

  const DEFAULT_FOCUS = Object.freeze({
    enabled: true,
    hideHome: true,
    hideRelated: true,
    hideShorts: true,
    hideComments: false,
    hideEndScreens: true
  });
  const CLASS_SETTINGS = {
    hideRelated: 'intent-hide-related',
    hideShorts: 'intent-hide-shorts',
    hideComments: 'intent-hide-comments',
    hideEndScreens: 'intent-hide-end-screens'
  };
  let focus = { ...DEFAULT_FOCUS };
  let plan = null;
  let collapsed = false;
  let lastLocation = '';
  let scheduled = false;
  let saving = false;
  let status = '';
  let active = true;
  let guideMode = '';

  const dock = document.createElement('div');
  dock.id = 'intent-learning-dock';
  const dockRoot = dock.attachShadow({ mode: 'open' });
  const home = document.createElement('div');
  home.id = 'intent-home-guide';
  const homeRoot = home.attachShadow({ mode: 'open' });

  const styles = `
    :host { all: initial; color-scheme: light; font: 14px/1.5 system-ui, sans-serif; color: #222b24; }
    *, *::before, *::after { box-sizing: border-box; }
    button, a { -webkit-tap-highlight-color: transparent; }
    button, a.button { font: inherit; cursor: pointer; border-radius: 10px; padding: 10px 14px; }
    button { border: 1px solid #d9dfd5; background: #fff; color: #344c39; }
    button:hover { background: #eef3e9; }
    button:disabled { opacity: .6; cursor: wait; }
    button:focus-visible, a:focus-visible { outline: 3px solid #82a985; outline-offset: 3px; }
    a { color: #31583b; text-decoration: none; }
    a:hover { text-decoration: underline; }
    a.button { display: inline-block; text-align: center; background: #31583b; color: #fff; text-decoration: none; }
    a.button:hover { background: #24432c; }
    h2, h3, p { margin: 0; }
    .eyebrow { color: #63806b; font-size: 10px; letter-spacing: .14em; font-weight: 700; text-transform: uppercase; }
    .muted { color: #687467; font-size: 12px; }
    .card { background: #fbfcf7; border: 1px solid #d9dfd5; border-radius: 18px; box-shadow: 0 8px 35px #17201a18; }
    .dock { width: min(320px, calc(100vw - 32px)); overflow: hidden; }
    .header { display: flex; gap: 10px; align-items: center; padding: 13px 16px; }
    .logo { width: 27px; height: 27px; border-radius: 9px; display: grid; place-items: center; background: #31583b; color: white; font-weight: 700; }
    .brand { flex: 1; font-size: 14px; font-weight: 650; letter-spacing: -.02em; }
    .collapse { border: 0; padding: 2px 8px; background: transparent; font-size: 18px; }
    .body { padding: 0 16px 16px; display: grid; gap: 11px; }
    .lesson { font-size: 14px; line-height: 1.45; font-weight: 600; overflow-wrap: anywhere; }
    .progress { height: 4px; border-radius: 10px; background: #e2e8dc; overflow: hidden; }
    .progress span { display: block; height: 100%; background: #638665; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .actions > * { flex: 1; font-size: 12px; white-space: nowrap; }
    .footer { display: flex; justify-content: space-between; gap: 12px; font-size: 11px; }
    .welcome { padding: 32px; text-align: center; width: min(520px, calc(100vw - 48px)); }
    .welcome .eyebrow { margin-bottom: 12px; }
    .welcome h2 { font-size: 29px; line-height: 1.2; letter-spacing: -.04em; font-weight: 650; }
    .welcome p { margin: 14px auto 22px; color: #687467; max-width: 360px; }
    .welcome .restore { display: block; border: 0; background: transparent; margin: 12px auto 0; font-size: 12px; }
    @media (prefers-color-scheme: dark) {
      :host { color: #e3eadd; color-scheme: dark; }
      .card { background: #20281f; border-color: #3e4c3d; }
      button { background: #293328; color: #d6e2cc; border-color: #4c5b48; }
      button:hover { background: #344230; }
      .eyebrow, a { color: #adcca1; }
      .muted, .welcome p { color: #b1bca9; }
      .progress { background: #3d4a37; }
    }
  `;

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function studioLink(label, className) {
    const link = node('a', className, label);
    link.href = chrome.runtime.getURL('app.html');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.addEventListener('click', async event => {
      // Let the extension open its private page; a website-initiated navigation
      // to an extension resource can be blocked without this handoff.
      if (typeof chrome.runtime.sendMessage !== 'function') return;
      event.preventDefault();
      try {
        const response = await chrome.runtime.sendMessage({ type: 'OPEN_STUDIO' });
        if (!response?.success) throw new Error('Could not open the learning studio.');
      } catch {
        status = 'Open Intent from the browser toolbar to visit your studio.';
        renderDock();
      }
    });
    return link;
  }

  function searchLink(stage) {
    const query = String(stage.query || `${plan?.profile?.topic || ''} ${stage.title || ''}`).slice(0, 500);
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  }

  function lessons() {
    return (Array.isArray(plan?.stages) ? plan.stages : []).flatMap(stage => {
      const videos = (Array.isArray(stage.videos) ? stage.videos : [])
        .filter(video => typeof video.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(video.id));
      return videos.length
        ? videos.map(video => ({ id: video.id, title: video.title || stage.title, stage: stage.title, url: `https://www.youtube.com/watch?v=${video.id}` }))
        : [{ id: stage.id, title: stage.title, stage: stage.objective, url: searchLink(stage), search: true }];
    }).filter(lesson => typeof lesson.id === 'string');
  }

  function renderDock() {
    const style = node('style');
    style.textContent = styles;
    const card = node('section', 'card dock');
    card.setAttribute('aria-label', 'Intent learning path');
    const header = node('div', 'header');
    header.append(node('span', 'logo', 'i'), node('span', 'brand', 'Intent'));
    const collapse = node('button', 'collapse', collapsed ? '+' : '−');
    collapse.type = 'button';
    collapse.setAttribute('aria-label', collapsed ? 'Expand learning path' : 'Collapse learning path');
    collapse.setAttribute('aria-expanded', String(!collapsed));
    collapse.addEventListener('click', () => { collapsed = !collapsed; renderDock(); });
    header.append(collapse);
    card.append(header);
    if (!collapsed) {
      const body = node('div', 'body');
      const all = [...new Map(lessons().map(lesson => [lesson.id, lesson])).values()];
      const completed = new Set(Array.isArray(plan?.completedIds) ? plan.completedIds : []);
      const count = all.filter(lesson => completed.has(lesson.id)).length;
      const next = all.find(lesson => !completed.has(lesson.id));
      if (all.length) {
        body.append(node('p', 'eyebrow', `${count} of ${all.length} lessons complete`));
        const progress = node('div', 'progress');
        progress.setAttribute('role', 'progressbar');
        progress.setAttribute('aria-label', 'Learning progress');
        progress.setAttribute('aria-valuenow', String(count));
        progress.setAttribute('aria-valuemin', '0');
        progress.setAttribute('aria-valuemax', String(all.length));
        const fill = node('span');
        fill.style.width = `${Math.round(count / all.length * 100)}%`;
        progress.append(fill);
        body.append(progress);
        if (next) {
          body.append(node('p', 'lesson', next.title));
          if (next.search) body.append(node('p', 'muted', 'Choose a lesson from this focused search.'));
          const actions = node('div', 'actions');
          const watch = node('a', 'button', next.search ? 'Find a lesson ↗' : 'Watch next ↗');
          watch.href = next.url;
          const done = node('button', '', saving ? 'Saving…' : 'Mark complete');
          done.type = 'button';
          done.disabled = saving;
          done.setAttribute('aria-label', `Mark ${next.title} complete`);
          done.addEventListener('click', () => markComplete(next.id));
          actions.append(watch, done);
          body.append(actions);
        } else {
          body.append(node('p', 'lesson', 'Learning path complete. Nicely done.'));
          body.append(studioLink('Plan your next step ↗', 'button'));
        }
      } else {
        body.append(node('p', 'eyebrow', 'A little more intention'));
        body.append(node('p', 'lesson', 'Turn your curiosity into a learning path.'));
        body.append(studioLink('Open learning studio ↗', 'button'));
      }
      if (status) {
        const notice = node('p', 'muted', status);
        notice.setAttribute('role', 'status');
        body.append(notice);
      }
      const footer = node('div', 'footer');
      footer.append(node('span', 'muted', focus.enabled ? 'Focus is on' : 'Focus is paused'), studioLink('Your learning studio ↗'));
      body.append(footer);
      card.append(body);
    }
    dockRoot.replaceChildren(style, card);
  }

  async function markComplete(id) {
    if (saving) return;
    saving = true;
    status = '';
    const planId = plan?.id;
    renderDock();
    try {
      const response = await chrome.runtime.sendMessage({ type: 'SET_LESSON_COMPLETED', planId, lessonId: id, completed: true });
      if (!response?.success) throw new Error(response?.error || 'Could not save progress.');
      applyPublicState(response);
    } catch (error) {
      status = error.message || 'Could not save progress. Reload this page and try again.';
    } finally {
      saving = false;
      renderDock();
    }
  }

  function renderHome(mode) {
    guideMode = mode;
    const isShorts = mode === 'shorts';
    const style = node('style');
    style.textContent = styles;
    const card = node('section', 'card welcome');
    card.setAttribute('aria-label', 'Intent focus mode');
    card.append(node('p', 'eyebrow', 'YOUR ATTENTION, RECLAIMED'), node('h2', '', isShorts ? 'A little space to focus.' : 'Come with a question.\nLeave with an answer.'), node('p', '', isShorts ? 'The Shorts feed is tucked away. Follow your curiosity into a lesson, with a clear place to start.' : 'Your home feed is tucked away. Tell Intent what you want to understand, and take the next step on purpose.'), studioLink('Find my learning path ↗', 'button'));
    const restore = node('button', 'restore', isShorts ? 'Show Shorts' : 'Show the home feed');
    restore.type = 'button';
    restore.addEventListener('click', async () => {
      try {
        const response = await chrome.runtime.sendMessage({ type: 'SET_PUBLIC_FOCUS', focus: { [isShorts ? 'hideShorts' : 'hideHome']: false } });
        if (!response?.success) throw new Error('Could not update focus settings.');
        applyPublicState(response);
        syncFocus();
      } catch {
        restore.textContent = 'Reload this page to update focus settings';
      }
    });
    card.append(restore);
    homeRoot.replaceChildren(style, card);
  }

  function syncFocus() {
    if (!active) return;
    const root = document.documentElement;
    const isHome = location.pathname === '/';
    const isShorts = /^\/shorts(?:\/|$)/.test(location.pathname);
    root.classList.toggle('intent-focused', Boolean(focus.enabled));
    root.classList.toggle('intent-hide-home', Boolean(focus.enabled && focus.hideHome && isHome));
    for (const [setting, className] of Object.entries(CLASS_SETTINGS)) {
      root.classList.toggle(className, Boolean(focus.enabled && focus[setting]));
    }
    const nextGuide = focus.enabled && focus.hideHome && isHome ? 'home' : focus.enabled && focus.hideShorts && isShorts ? 'shorts' : '';
    if (nextGuide && nextGuide !== guideMode) renderHome(nextGuide);
    home.hidden = !nextGuide;
    if (document.body) {
      if (!dock.isConnected) document.body.append(dock);
      if (!home.isConnected) document.body.append(home);
    }
    lastLocation = location.href;
  }

  function scheduleSync() {
    if (scheduled || !active) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (lastLocation !== location.href || !dock.isConnected || !home.isConnected) syncFocus();
    });
  }

  function applyPublicState(data) {
    focus = { ...DEFAULT_FOCUS, ...data.focus };
    plan = data.learningPlan || null;
  }

  async function refreshPublicState() {
    // Content scripts receive only the public projection. API credentials stay
    // in trusted extension storage and are never exposed to this page context.
    const response = await chrome.runtime.sendMessage({ type: 'GET_PUBLIC_STATE' });
    if (!response?.success) throw new Error('Could not load Intent settings.');
    applyPublicState(response);
  }

  async function init() {
    try {
      await refreshPublicState();
      renderDock();
      syncFocus();
      chrome.runtime.onMessage.addListener(message => {
        if (message?.type !== 'PUBLIC_STATE_CHANGED') return;
        applyPublicState(message);
        status = '';
        syncFocus();
        renderDock();
      });
      document.addEventListener('yt-navigate-finish', syncFocus);
      window.addEventListener('popstate', syncFocus);
      // Shadow DOM keeps our own UI updates out of this observer. Most YouTube
      // mutations need no work; only a URL change or removed host schedules sync.
      new MutationObserver(scheduleSync).observe(document.documentElement, { childList: true, subtree: true });
    } catch {
      // An extension reload invalidates existing content-script contexts. Restore
      // YouTube's view until the user reloads, rather than leaving a hidden feed.
      active = false;
      document.documentElement.classList.remove('intent-focused', 'intent-hide-home', ...Object.values(CLASS_SETTINGS));
      dock.remove();
      home.remove();
    }
  }

  init();
})();
