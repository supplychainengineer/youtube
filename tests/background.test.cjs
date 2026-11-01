const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../learning-engine.js');
const profile = {'topic': 'algebra', 'known': 'arithmetic', 'struggles': 'quadratic equations', 'goal': 'pass my exam', 'level': 'intermediate', 'duration': 20, 'language': 'en'};
function video(id, title, views = '100', extra = {}) {
  return { id, snippet: { title, channelTitle: 'Teacher', description: '', thumbnails: {}, publishedAt: '2024-01-01T00:00:00Z' }, contentDetails: { duration: 'PT20M' }, statistics: { viewCount: views }, ...extra };
}

const vm = require('node:vm');
const fs = require('node:fs');
const { webcrypto } = require('node:crypto');
function worker({ keys = {}, state = {}, permission = true, onTab = () => {}, onBroadcast = () => {}, onAccess = () => {}, fetcher = async () => { throw Error('Unexpected external request'); } } = {}) {
  let listener;
  let storageListener;
  const store = { ...state, apiKeys: keys };
  const local = {
    setAccessLevel: async options => { onAccess(options); },
    get: async names => Object.fromEntries((typeof names === 'string' ? [names] : names).filter(name => name in store).map(name => [name, structuredClone(store[name])])),
    set: async values => {
      const changes = {};
      for (const [name, value] of Object.entries(values)) { changes[name] = { oldValue: store[name], newValue: structuredClone(value) }; store[name] = structuredClone(value); }
      storageListener?.(changes, 'local');
    }
  };
  const context = vm.createContext({
    importScripts: () => {}, LearningEngine: engine, crypto: webcrypto, URL, AbortSignal, fetch: fetcher,
    chrome: { runtime: { id: 'test-id', getURL: path => 'chrome-extension://test-id/' + path, onMessage: { addListener: fn => { listener = fn; } } },
      tabs: { create: async options => { onTab(options); }, query: async () => [{ id: 7 }], sendMessage: async (tabId, message) => { onBroadcast(tabId, message); } },
      storage: { local, onChanged: { addListener: fn => { storageListener = fn; } } }, permissions: { contains: async () => permission } }
  });
  vm.runInContext(fs.readFileSync(require.resolve('../background.js'), 'utf8'), context);
  const dispatch = (message, sender = { id: 'test-id', url: 'chrome-extension://test-id/app.html' }) => new Promise(resolve => listener(message, sender, resolve));
  dispatch.set = local.set;
  dispatch.state = store;
  return dispatch;
}

test('worker produces useful paths without credentials or network requests', async () => {
  const result = await worker()({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.source, 'search');
  assert.equal(result.plan.stages.length, 4);
  assert.equal(result.plan.completedIds.length, 0);
  assert.equal('apiKeys' in result.plan, false);
});

test('worker refuses requests from content pages and other extensions', async () => {
  const dispatch = worker();
  const fromPage = await dispatch({ type: 'BUILD_PLAN', profile }, { id: 'test-id', url: 'https://www.youtube.com/' });
  const fromOther = await dispatch({ type: 'BUILD_PLAN', profile }, { id: 'other-id', url: 'chrome-extension://test-id/app.html' });
  assert.equal(fromPage.success, false);
  assert.equal(fromOther.success, false);
});

test('missing service permissions fall back without leaking stored credentials', async () => {
  const result = await worker({ keys: { youtubeApiKey: 'private-test-key' }, permission: false })({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.source, 'search');
  assert.match(result.plan.notice, /Allow this service/);
  assert.equal(JSON.stringify(result).includes('private-test-key'), false);
});

test('API quota failures preserve the search path and redact provider bodies', async () => {
  const result = await worker({ keys: { youtubeApiKey: 'private-test-key' }, fetcher: async () => ({ ok: false, status: 403, text: async () => 'private-test-key' }) })({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.source, 'search');
  assert.equal(result.plan.stages.length, 4);
  assert.match(result.plan.notice, /quota/);
  assert.equal(JSON.stringify(result).includes('private-test-key'), false);
});

test('official API results are enriched, ranked, and deduplicated across stages', async () => {
  const fetcher = async url => ({ ok: true, json: async () => new URL(url).pathname.endsWith('/search')
    ? { items: [{ id: { videoId: 'aaaaaaaaaaa' } }, { id: { videoId: 'bbbbbbbbbbb' } }] }
    : { items: [video('aaaaaaaaaaa', 'Algebra quadratic equations worked examples', '1200'), video('bbbbbbbbbbb', 'Algebra quadratic equations lesson', '2500')] } });
  const result = await worker({ keys: { youtubeApiKey: 'private-test-key' }, fetcher })({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.source, 'youtube');
  assert.equal(result.plan.stages[0].videos.length, 2);
  assert.equal(result.plan.stages[1].videos.length, 0);
  assert.equal(result.plan.stages[0].videos[0].viewCount > 0, true);
  assert.equal(JSON.stringify(result).includes('private-test-key'), false);
});

test('OPEN_STUDIO opens a private extension tab from its own YouTube content script', async () => {
  const opened = [];
  const dispatch = worker({ onTab: options => opened.push(options.url) });
  const result = await dispatch({ type: 'OPEN_STUDIO' }, { id: 'test-id', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' });
  assert.equal(result.success, true);
  assert.deepEqual(opened, ['chrome-extension://test-id/app.html']);
});

test('OPEN_STUDIO rejects unrelated pages and lookalike YouTube domains', async () => {
  let calls = 0;
  const dispatch = worker({ onTab: () => calls++ });
  for (const sender of [
    { id: 'test-id', url: 'https://www.youtube.com.evil.test/' },
    { id: 'test-id', url: 'https://notyoutube.com/' },
    { id: 'other-id', url: 'https://www.youtube.com/' }
  ]) assert.equal((await dispatch({ type: 'OPEN_STUDIO' }, sender)).success, false);
  assert.equal(calls, 0);
});

test('invalid AI JSON falls back locally without leaking provider text or keys', async () => {
  const result = await worker({ keys: { anthropicApiKey: 'private-ai-key' }, fetcher: async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: 'private-ai-key' }] }) }) })({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.planner, 'local');
  assert.match(result.plan.notice, /AI planning was unavailable/);
  assert.equal(JSON.stringify(result).includes('private-ai-key'), false);
});

const youtubeSender = { id: 'test-id', url: 'https://www.youtube.com/' };
function storedPlan() {
  return { id: 'active-path', profile, stages: engine.localStages(profile), source: 'search', planner: 'local', completedIds: [], createdAt: Date.now() };
}

test('worker locks storage access to trusted extension contexts on startup', () => {
  const levels = [];
  worker({ onAccess: options => levels.push(options.accessLevel) });
  assert.deepEqual(levels, ['TRUSTED_CONTEXTS']);
});

test('public state exposes only allowlisted fields, never stored credentials', async () => {
  const plan = storedPlan();
  plan.apiKeys = { youtubeApiKey: 'SECRET' };
  plan.profile.apiKeys = { anthropicApiKey: 'SECRET' };
  plan.stages[0].apiKey = 'SECRET';
  const dispatch = worker({ keys: { youtubeApiKey: 'SECRET' }, state: { learningPlan: plan, focus: { hideHome: false, apiKeys: 'SECRET' } } });
  const result = await dispatch({ type: 'GET_PUBLIC_STATE' }, youtubeSender);
  assert.equal(result.success, true);
  assert.equal(result.focus.hideHome, false);
  assert.equal(result.focus.enabled, true);
  assert.equal(result.learningPlan.id, 'active-path');
  assert.equal(JSON.stringify(result).includes('SECRET'), false);
  assert.equal(JSON.stringify(result).includes('apiKeys'), false);
});

test('public bridge rejects unrelated and other-extension senders', async () => {
  const dispatch = worker();
  for (const type of ['GET_PUBLIC_STATE', 'SET_PUBLIC_FOCUS', 'SET_LESSON_COMPLETED']) {
    const result = await dispatch({ type }, { id: 'foreign', url: 'https://www.youtube.com/' });
    assert.equal(result.success, false);
  }
  assert.equal((await dispatch({ type: 'GET_PUBLIC_STATE' }, { id: 'test-id', url: 'https://youtube.com.evil.test/' })).success, false);
});

test('focus mutations merge known booleans and reject unsupported fields', async () => {
  const dispatch = worker({ state: { focus: { hideComments: true } } });
  const result = await dispatch({ type: 'SET_PUBLIC_FOCUS', focus: { hideHome: false } }, youtubeSender);
  assert.equal(result.success, true);
  assert.equal(result.focus.hideComments, true);
  assert.equal(result.focus.hideHome, false);
  assert.equal((await dispatch({ type: 'SET_PUBLIC_FOCUS', focus: { enabled: 'false' } }, youtubeSender)).success, false);
  assert.equal((await dispatch({ type: 'SET_PUBLIC_FOCUS', focus: { apiKeys: 'attack' } }, youtubeSender)).success, false);
  assert.equal(dispatch.state.apiKeys.youtubeApiKey, undefined);
});

test('completion mutations validate active path and lesson and serialize concurrent updates', async () => {
  const dispatch = worker({ state: { learningPlan: storedPlan() } });
  assert.equal((await dispatch({ type: 'SET_LESSON_COMPLETED', planId: 'old-path', lessonId: 'stage-1', completed: true }, youtubeSender)).success, false);
  assert.equal((await dispatch({ type: 'SET_LESSON_COMPLETED', planId: 'active-path', lessonId: 'unknown', completed: true }, youtubeSender)).success, false);
  const updates = await Promise.all(['stage-1', 'stage-2'].map(lessonId => dispatch({ type: 'SET_LESSON_COMPLETED', planId: 'active-path', lessonId, completed: true }, youtubeSender)));
  assert.ok(updates.every(result => result.success));
  assert.deepEqual(dispatch.state.learningPlan.completedIds, ['stage-1', 'stage-2']);
  const undone = await dispatch({ type: 'SET_LESSON_COMPLETED', planId: 'active-path', lessonId: 'stage-1', completed: false }, youtubeSender);
  assert.equal(undone.success, true);
  assert.deepEqual(Array.from(undone.learningPlan.completedIds), ['stage-2']);
});

test('state broadcasts include public state and ignore credential-only changes', async () => {
  const messages = [];
  const dispatch = worker({ keys: { youtubeApiKey: 'SECRET' }, state: { learningPlan: storedPlan() }, onBroadcast: (tabId, message) => messages.push({ tabId, message }) });
  await dispatch.set({ apiKeys: { youtubeApiKey: 'CHANGED_SECRET' } });
  await new Promise(setImmediate);
  assert.equal(messages.length, 0);
  await dispatch.set({ focus: { hideComments: true } });
  await new Promise(setImmediate);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].tabId, 7);
  assert.equal(messages[0].message.type, 'PUBLIC_STATE_CHANGED');
  assert.equal(messages[0].message.focus.hideComments, true);
  assert.equal(messages[0].message.learningPlan.id, 'active-path');
  assert.equal(JSON.stringify(messages).includes('SECRET'), false);
});

test('watch-page recommendations include lessons whose embedding is disabled', async () => {
  const requests = [];
  const fetcher = async url => {
    requests.push(new URL(url));
    return { ok: true, json: async () => new URL(url).pathname.endsWith('/search')
      ? { items: [{ id: { videoId: 'aaaaaaaaaaa' } }] }
      : { items: [{ ...video('aaaaaaaaaaa', 'Algebra quadratic equations lesson', '1200'), status: { privacyStatus: 'public', embeddable: false } }] } };
  };
  const result = await worker({ keys: { youtubeApiKey: 'private-test-key' }, fetcher })({ type: 'BUILD_PLAN', profile });
  assert.equal(result.success, true);
  assert.equal(result.plan.source, 'youtube');
  assert.equal(result.plan.stages[0].videos[0].id, 'aaaaaaaaaaa');
  assert.ok(requests.filter(url => url.pathname.endsWith('/search')).every(url => !url.searchParams.has('videoEmbeddable')));
});

test('expired API metadata is purged before public display and completed stages survive', async () => {
  const plan = storedPlan();
  plan.source = 'youtube';
  plan.createdAt = Date.now() - 31 * 86400000;
  plan.stages[0].videos = [{ id: 'aaaaaaaaaaa', title: 'Old API video title', viewCount: 12345 }];
  plan.stages[1].videos = [{ id: 'bbbbbbbbbbb', title: 'Another old title', viewCount: 98765 }];
  plan.completedIds = ['aaaaaaaaaaa', 'stage-3'];
  const dispatch = worker({ state: { learningPlan: plan } });
  const result = await dispatch({ type: 'GET_PUBLIC_STATE' }, youtubeSender);
  assert.equal(result.learningPlan.source, 'search');
  assert.equal(result.learningPlan.profile.topic, profile.topic);
  assert.ok(result.learningPlan.stages.every(stage => stage.videos.length === 0));
  assert.deepEqual(Array.from(result.learningPlan.completedIds), ['stage-1', 'stage-3']);
  assert.match(result.learningPlan.notice, /expired after 30 days/);
  assert.equal(JSON.stringify(dispatch.state.learningPlan).includes('Old API video title'), false);
  assert.equal(JSON.stringify(dispatch.state.learningPlan).includes('12345'), false);
});

test('current API metadata remains available and undated metadata expires', async () => {
  const plan = storedPlan();
  plan.source = 'youtube';
  plan.stages[0].videos = [{ id: 'aaaaaaaaaaa', title: 'Current lesson' }];
  const dispatch = worker({ state: { learningPlan: plan } });
  const current = await dispatch({ type: 'GET_PUBLIC_STATE' }, youtubeSender);
  assert.equal(current.learningPlan.source, 'youtube');
  assert.equal(current.learningPlan.stages[0].videos[0].title, 'Current lesson');
  delete plan.createdAt;
  await dispatch.set({ learningPlan: plan });
  const undated = await dispatch({ type: 'GET_PUBLIC_STATE' }, youtubeSender);
  assert.equal(undated.learningPlan.source, 'search');
  assert.equal(undated.learningPlan.stages[0].videos.length, 0);
});
