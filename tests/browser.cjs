// Real DOM/browser tests with simulated extension APIs. Native extension and
// live provider authorization are separate manual checks (see README).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const engine = require('../learning-engine.js');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1080 } });
  const store = {}; let denied = false; let failBuild = false; let liveVideos = false; let builds = 0;
  const opened = []; const errors = [];
  const changed = async data => {
    for (const page of context.pages()) if (!page.isClosed()) await page.evaluate(d => {
      window.storageListeners?.forEach(fn => fn(d, 'local'));
    }, data);
  };
  await context.exposeBinding('mockGet', (_, keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(k => k in store).map(k => [k, store[k]])));
  await context.exposeBinding('mockSet', async (_, data) => {
    const changes = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { oldValue: store[k], newValue: v }]));
    Object.assign(store, structuredClone(data)); await changed(changes);
  });
  await context.exposeBinding('mockRemove', async (_, keys) => {
    const changes = {}; for (const key of Array.isArray(keys) ? keys : [keys]) { changes[key] = { oldValue: store[key] }; delete store[key]; }
    await changed(changes);
  });
  await context.exposeBinding('mockPermission', () => !denied);
  await context.exposeBinding('mockOpen', (_, options) => opened.push(options.url));
  await context.exposeBinding('mockBuild', (_, message) => {
    if (message.type === 'GET_PUBLIC_STATE') return { success: true, focus: store.focus, learningPlan: store.learningPlan };
    if (message.type === 'SET_PUBLIC_FOCUS') {
      store.focus = { ...store.focus, ...message.focus };
      changed({ focus: { newValue: store.focus } });
      return { success: true, focus: store.focus, learningPlan: store.learningPlan };
    }
    if (message.type === 'SET_LESSON_COMPLETED') {
      assert.equal(message.planId, store.learningPlan.id);
      const ids = new Set(store.learningPlan.completedIds || []);
      message.completed ? ids.add(message.lessonId) : ids.delete(message.lessonId);
      store.learningPlan.completedIds = [...ids];
      changed({ learningPlan: { newValue: store.learningPlan } });
      return { success: true, focus: store.focus, learningPlan: store.learningPlan };
    }
    assert.equal(message.type, 'BUILD_PLAN'); builds++;
    if (failBuild) return { success: false, error: 'Temporary test failure. Try again.' };
    const profile = engine.normalizeProfile(message.profile);
    const stages = engine.localStages(profile);
    if (liveVideos) stages[0].videos = [{ id: 'abcdefghijk', title: '<img src=x onerror=alert(1)> Algebra explained', channelTitle: 'An educator', url: 'https://www.youtube.com/watch?v=abcdefghijk', thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg', durationSeconds: 605, viewCount: 12500, likeCount: null, commentCount: 40, score: 82, reasons: ['Matches your topic', 'Near your preferred length'] }];
    return { success: true, plan: { id: 'plan-' + builds, profile, stages, source: liveVideos ? 'youtube' : 'search', planner: 'local', createdAt: Date.now(), completedIds: [] } };
  });
  await context.addInitScript(() => {
    window.storageListeners = [];
    window.chrome = {
      runtime: { getURL: p => 'http://extension.test/' + p, sendMessage: m => window.mockBuild(m) },
      storage: { local: { get: keys => window.mockGet(keys), set: data => window.mockSet(data), remove: keys => window.mockRemove(keys), setAccessLevel: async () => {} }, onChanged: { addListener: f => window.storageListeners.push(f) } },
      permissions: { request: () => window.mockPermission(), remove: async () => true },
      tabs: { create: options => window.mockOpen(options) }
    };
  });
  await context.route('http://extension.test/**', route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const local = path.join(__dirname, '..', name);
    if (!fs.existsSync(local)) return route.fulfill({ status: 404, body: 'Not found' });
    return route.fulfill({ contentType: name.endsWith('.html') ? 'text/html' : name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(local) });
  });
  await context.route('https://i.ytimg.com/**', r => r.fulfill({ status: 404, body: '' }));
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  try {
    await page.goto('http://extension.test/app.html');
    await page.getByRole('heading', { name: /What would you like/ }).waitFor();
    if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
    await page.getByRole('button', { name: 'Mathematics' }).click();
    await page.getByRole('button', { name: /Let’s find/ }).click();
    await page.getByLabel('Know a little').check();
    await page.getByLabel('What do you already know?').fill('Fractions and linear equations');
    await page.getByRole('button', { name: /Tell me where/ }).click();
    await page.getByLabel('By the end').fill('Solve quadratic equations');
    await page.getByLabel('Where do you get stuck?').fill('Factoring quadratics');
    await page.waitForFunction(async () => (await chrome.storage.local.get('interviewDraft')).interviewDraft?.profile.struggles === 'Factoring quadratics');
    await page.reload();
    await page.getByRole('heading', { name: /What would/ }).waitFor();
    assert.equal(await page.getByLabel('Where do you get stuck?').inputValue(), 'Factoring quadratics');
    await page.getByRole('button', { name: /Make it fit/ }).click();
    await page.getByLabel('Preferred video length').selectOption('10');
    await page.getByRole('button', { name: /Build my learning/ }).click();
    await page.getByRole('heading', { name: 'Your path into Mathematics' }).waitFor();
    assert.equal(await page.locator('.stage').count(), 4);
    assert.match(await page.locator('#plan-notice').textContent(), /search mode/);
    const href = await page.getByRole('link', { name: 'Find lessons on YouTube' }).first().getAttribute('href');
    assert.match(new URL(href).searchParams.get('search_query'), /Factoring quadratics/);
    assert.equal(store.learningPlan.profile.duration, 10);
    assert.equal(store.learningPlan.profile.known, 'Fractions and linear equations');
    await page.getByRole('checkbox', { name: /Mark Build the foundations|Mark Check the prerequisites/ }).check();
    await page.getByText('1 of 4 lessons explored').waitFor();
    await page.reload(); await page.getByText('1 of 4 lessons explored').waitFor();
    console.log('PASS: guided interview, draft restore, tailored search path, lesson progress and reload persistence');
    await page.getByRole('button', { name: 'Focus mode', exact: true }).click();
    await page.getByRole('switch', { name: 'Hide comments', exact: true }).check();
    await page.waitForFunction(() => document.querySelector('[data-focus="hideComments"]').checked);
    assert.equal(store.focus.hideComments, true);
    await page.getByRole('button', { name: /Connections/ }).click();
    await page.getByLabel('YouTube API key').fill('test-key-not-a-real-secret');
    denied = true;
    await page.getByRole('button', { name: 'Save connections' }).click();
    await page.getByText(/Access was not granted/).waitFor();
    assert.equal(store.apiKeys, undefined);
    denied = false;
    await page.getByRole('button', { name: 'Save connections' }).click();
    await page.getByText(/Connections saved/).waitFor();
    assert.equal(store.apiKeys.youtubeApiKey, 'test-key-not-a-real-secret');
    assert.equal(await page.getByLabel('YouTube API key').inputValue(), '');
    await page.getByRole('button', { name: 'Save connections' }).click();
    assert.equal(store.apiKeys.youtubeApiKey, 'test-key-not-a-real-secret');
    await page.getByRole('button', { name: 'Remove saved YouTube key' }).click();
    await page.getByText('Connection removed.', { exact: false }).waitFor();
    assert.equal(store.apiKeys.youtubeApiKey, undefined);
    console.log('PASS: focus preferences and optional connection permissions/save/preserve/remove');
    await page.getByRole('button', { name: 'Learning space', exact: true }).click();
    await page.getByRole('button', { name: /Edit learning goal/ }).click();
    for (let n = 0; n < 3; n++) await page.locator('#continue-button').click();
    failBuild = true;
    await page.locator('#continue-button').click();
    await page.getByText('Temporary test failure. Try again.').waitFor();
    failBuild = false; liveVideos = true;
    await page.locator('#continue-button').click();
    await page.getByRole('link', { name: /Algebra explained/ }).waitFor();
    assert.equal(await page.locator('.video-title img').count(), 0);
    assert.match(await page.locator('.video-stats').textContent(), /Unavailable likes/);
    await page.getByRole('button', { name: /How are lessons chosen/ }).click();
    await page.getByText(/Comments are counted, not read/).waitFor();
    const popup = await context.newPage();
    popup.on('pageerror', e => errors.push(e.message));
    await popup.goto('http://extension.test/popup.html');
    await popup.getByText('Mathematics', { exact: true }).waitFor();
    await popup.getByRole('switch').uncheck();
    await popup.waitForTimeout(100);
    assert.equal(store.focus.enabled, false);
    console.log('PASS: failed build retry, real-result UI, safe text rendering, ranking transparency, popup state');
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('button', { name: /Connections/ }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: /Clear learning profile/ }).click();
    await page.getByText('Learning profile and progress cleared.').waitFor();
    assert.equal(store.learningPlan, undefined); assert.equal(store.interviewDraft, undefined);
    assert.equal(store.focus.enabled, false);
    assert.deepEqual(errors, []);
    console.log('PASS: narrow viewport, clear learning data, no browser exceptions');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
