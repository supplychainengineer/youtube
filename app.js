'use strict';
const $ = id => document.getElementById(id);
const FOCUS_DEFAULTS = { enabled: true, hideHome: true, hideRelated: true, hideShorts: true, hideComments: false, hideEndScreens: true };
const freshProfile = () => ({ topic: '', known: '', struggles: '', goal: '', level: 'beginner', duration: 20, language: 'en' });
let profile = freshProfile();
let step = 0;
let plan = null;
let building = false;
let focus = { ...FOCUS_DEFAULTS };
let buildVersion = 0;
let draftQueue = Promise.resolve();
const escaped = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const formatCount = value => value == null ? 'Unavailable' : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
function safeYoutubeUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'www.youtube.com' && ['/watch', '/results'].includes(url.pathname) ? url.href : '#'; } catch { return '#'; }
}
function thumbnailUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'i.ytimg.com' ? url.href : ''; } catch { return ''; }
}
function showView(view) {
  document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== `view-${view}`);
  document.querySelectorAll('[data-view]').forEach(el => { el.classList.toggle('active', el.dataset.view === view); el.setAttribute('aria-current', el.dataset.view === view ? 'page' : 'false'); });
  if (view === 'settings') updateKeyStatus();
}
document.querySelectorAll('[data-view]').forEach(el => el.addEventListener('click', () => showView(el.dataset.view)));
function renderQuestion() {
  $('form-error').textContent = '';
  $('step-count').textContent = `0${step + 1} / 04`;
  document.querySelectorAll('.step-track span').forEach((el, index) => el.classList.toggle('current', index <= step));
  $('back-button').hidden = step === 0;
  $('continue-button').innerHTML = ['Let’s find your starting point', 'Tell me where you want to go', 'Make it fit your day', 'Build my learning path'][step] + ' <span aria-hidden="true">↗</span>';
  const recap = $('coach-recap'); recap.hidden = step === 0;
  recap.textContent = step === 1 ? `${profile.topic}. Good choice. Let’s find the right place to begin.` : step === 2 ? `${profile.level === 'beginner' ? 'A fresh start' : profile.level === 'intermediate' ? 'Some foundations already in place' : 'Ready to go deeper'} in ${profile.topic}. We’ll build from there.` : 'A path with a clear goal. Now let’s make it realistic.';
  const area = $('question-area');
  if (step === 0) area.innerHTML = `<h2 id="coach-title">What would you like<br>to understand better?</h2><p class="question-description">A subject, a skill, or that one thing that never quite clicked.<br>We’ll figure out the next step together.</p><label for="topic">I want to learn…</label><input class="input-field" id="topic" maxlength="160" placeholder="e.g. Math, but I always get stuck on algebra" value="${escaped(profile.topic)}" required><p class="suggestion-label">A LITTLE INSPIRATION</p><div class="chips">${['Mathematics', 'Python programming', 'Personal finance', 'Physics'].map(text => `<button type="button" class="chip" data-topic="${text}">${text} <span aria-hidden="true">↗</span></button>`).join('')}</div>`;
  if (step === 1) area.innerHTML = `<h2 id="coach-title">Where are you starting from?</h2><p class="question-description">No perfect answers needed. Your starting point helps us skip what you already know.</p><fieldset class="level-fieldset"><legend>Your understanding of ${escaped(profile.topic)}</legend><div class="level-options">${[['beginner', 'Just starting', 'Build my foundations'], ['intermediate', 'Know a little', 'Connect the dots'], ['advanced', 'Going deeper', 'Challenge me']].map(([value, title, hint]) => `<label class="level-choice"><input type="radio" name="level" value="${value}" ${profile.level === value ? 'checked' : ''}><span>${title}<small>${hint}</small></span></label>`).join('')}</div></fieldset><label for="known">What do you already know? <span class="optional">(optional)</span></label><textarea id="known" maxlength="600" placeholder="e.g. I can work with fractions and solve simple equations.">${escaped(profile.known)}</textarea>`;
  if (step === 2) {
    const math = /math|algebra|calculus|geometry/i.test(profile.topic);
    const choices = math ? ['Solve equations confidently', 'Understand the ideas, not just formulas', 'Prepare for an exam'] : ['Understand the fundamentals', 'Build something on my own', 'Fill the gaps in what I know'];
    area.innerHTML = `<h2 id="coach-title">What would “I get it” look like?</h2><p class="question-description">Let’s turn a big subject into something you can actually work toward.</p><label for="goal">By the end, I want to…</label><input class="input-field" id="goal" maxlength="300" required placeholder="e.g. Solve quadratic equations without guessing" value="${escaped(profile.goal)}"><div class="chips">${choices.map(text => `<button type="button" class="chip goal-chip" data-goal="${escaped(text)}">${escaped(text)}</button>`).join('')}</div><label for="struggles">Where do you get stuck? <span class="optional">(optional)</span></label><textarea id="struggles" maxlength="600" placeholder="e.g. I don’t understand when to factor or use the quadratic formula.">${escaped(profile.struggles)}</textarea>`;
  }
  if (step === 3) area.innerHTML = `<h2 id="coach-title">A path that fits your pace.</h2><p class="question-description">A little, consistently, goes a long way. We’ll use these preferences when looking for lessons.</p><div class="two-fields"><div><label for="duration">Preferred video length</label><select id="duration">${[[10, 'Bite-sized · about 10 min'], [20, 'A little deeper · about 20 min'], [40, 'Deep dive · about 40 min']].map(([v, title]) => `<option value="${v}" ${profile.duration === v ? 'selected' : ''}>${title}</option>`).join('')}</select></div><div><label for="language">Lesson language</label><select id="language">${[['en', 'English'], ['es', 'Spanish'], ['hi', 'Hindi'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese']].map(([v, title]) => `<option value="${v}" ${profile.language === v ? 'selected' : ''}>${title}</option>`).join('')}</select></div></div><div class="profile-summary"><div><span>LEARNING</span><br><strong>${escaped(profile.topic)}</strong></div><div><span>WORKING TOWARD</span><br>${escaped(profile.goal)}</div><div><span>STARTING POINT</span><br>${escaped(profile.level)}${profile.known ? ` · ${escaped(profile.known)}` : ''}</div></div><p class="field-help">No key? You’ll get an ordered path with focused YouTube searches. Connect YouTube for ranked video results. Length and language are preferences, not guarantees.</p>`;
  area.querySelectorAll('[data-topic]').forEach(button => button.addEventListener('click', () => { $('topic').value = button.dataset.topic; $('topic').focus(); saveDraft(); }));
  area.querySelectorAll('[data-goal]').forEach(button => button.addEventListener('click', () => { $('goal').value = button.dataset.goal; saveDraft(); }));
  area.querySelectorAll('input,textarea,select').forEach(el => { el.addEventListener('input', saveDraft); el.addEventListener('change', saveDraft); });
}
function collectFields() {
  ['topic', 'known', 'struggles', 'goal', 'language'].forEach(key => { if ($(key)) profile[key] = $(key).value.trim(); });
  const level = document.querySelector('input[name="level"]:checked'); if (level) profile.level = level.value;
  if ($('duration')) profile.duration = Number($('duration').value);
}
function saveDraft() {
  collectFields();
  const draft = { profile: { ...profile }, step };
  draftQueue = draftQueue.catch(() => {}).then(() => chrome.storage.local.set({ interviewDraft: draft })).catch(() => { $('form-error').textContent = 'Your draft could not be saved. Check extension storage and try again.'; });
}
$('back-button').addEventListener('click', () => { collectFields(); step = Math.max(0, step - 1); saveDraft(); renderQuestion(); });
$('interview-form').addEventListener('submit', async event => {
  event.preventDefault(); collectFields();
  if (step === 0 && !profile.topic) { $('form-error').textContent = 'Tell us a subject or skill to get started.'; $('topic').focus(); return; }
  if (step === 2 && !profile.goal) { $('form-error').textContent = 'Add a goal so your path has a direction.'; $('goal').focus(); return; }
  if (step < 3) { step++; saveDraft(); renderQuestion(); $('question-area').querySelector('input,textarea,select')?.focus(); }
  else await buildPlan();
});
async function buildPlan() {
  if (building) return;
  building = true; const version = ++buildVersion;
  $('interview-layout').hidden = true; $('path-section').hidden = true; $('building-state').hidden = false;
  const snapshot = { ...profile };
  try {
    await draftQueue;
    const response = await chrome.runtime.sendMessage({ type: 'BUILD_PLAN', profile: snapshot });
    if (version !== buildVersion) return;
    if (!response?.success || !response.plan?.stages?.length) throw new Error(response?.error || 'The planner did not return a path. Please try again.');
    const newPlan = response.plan;
    await chrome.storage.local.set({ learningPlan: newPlan });
    plan = newPlan;
    await chrome.storage.local.remove('interviewDraft');
    renderPlan();
  } catch (error) {
    if (version !== buildVersion) return;
    $('interview-layout').hidden = false; $('form-error').textContent = error.message || 'Could not build your path. Please try again.';
  } finally {
    if (version === buildVersion) { building = false; $('building-state').hidden = true; }
  }
}
function lessonIds(value) { return value.stages.flatMap(stage => stage.videos?.length ? stage.videos.map(video => video.id) : [stage.id]); }
function renderPlan() {
  if (!plan) return;
  $('interview-layout').hidden = true; $('path-section').hidden = false;
  $('path-title').textContent = `Your path into ${plan.profile.topic}`;
  $('path-subtitle').textContent = plan.profile.goal;
  const ids = lessonIds(plan); const completed = new Set(plan.completedIds || []);
  const count = ids.filter(id => completed.has(id)).length;
  $('progress-text').textContent = `${count} of ${ids.length} lessons explored`;
  $('progress-fill').style.width = `${ids.length ? count / ids.length * 100 : 0}%`;
  const notice = $('plan-notice');
  notice.textContent = plan.source === 'youtube' ? 'Live video results from the YouTube Data API. Each stage offers a few options—choose what clicks. Scores describe fit, not verified credibility.' : 'Your path is ready in search mode. Each stage opens a focused YouTube search; these are search suggestions, not reviewed video recommendations.';
  if (plan.notice) { const extra = document.createElement('span'); extra.textContent = ' ' + plan.notice; notice.append(extra); }
  if (plan.source !== 'youtube') { const link = document.createElement('button'); link.className = 'text-button'; link.textContent = ' Connect YouTube for ranked results ↗'; link.addEventListener('click', () => showView('settings')); notice.append(document.createTextNode(' '), link); }
  $('stages').innerHTML = plan.stages.map((stage, index) => {
    const searchUrl = safeYoutubeUrl(stage.searchUrl);
    const content = stage.videos?.length ? stage.videos.map(video => {
      const thumbnail = thumbnailUrl(video.thumbnail);
      const duration = Number(video.durationSeconds);
      const length = Number.isFinite(duration) && duration > 0 ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}` : 'Length unavailable';
      return `<article class="video-card ${completed.has(video.id) ? 'completed' : ''}">${thumbnail ? `<a href="${escaped(safeYoutubeUrl(video.url))}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true"><img class="video-thumb" src="${escaped(thumbnail)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>` : '<div class="video-thumb" aria-hidden="true"></div>'}<div><span class="video-score">${escaped(video.score)} / 100 discovery fit</span><br><a class="video-title" href="${escaped(safeYoutubeUrl(video.url))}" target="_blank" rel="noopener noreferrer">${escaped(video.title)} ↗</a><p class="video-channel">${escaped(video.channelTitle)} · ${length}</p><div class="video-stats"><span>${formatCount(video.viewCount)} views</span><span>${formatCount(video.likeCount)} likes</span><span>${formatCount(video.commentCount)} comments</span></div><p class="video-reasons">${escaped((video.reasons || []).join(' · '))}</p></div>${completionMarkup(video.id, completed.has(video.id), video.title)}</article>`;
    }).join('') : `<div class="search-lesson ${completed.has(stage.id) ? 'completed' : ''}"><div><p class="search-query">${escaped(stage.query)}</p><a href="${escaped(searchUrl)}" target="_blank" rel="noopener noreferrer">Find lessons on YouTube ↗</a><p>Choose a lesson from this targeted search. No video has been preselected.</p></div>${completionMarkup(stage.id, completed.has(stage.id), stage.title)}</div>`;
    return `<section class="stage"><div class="stage-heading"><span class="stage-number">${String(index + 1).padStart(2, '0')}</span><div><h3>${escaped(stage.title)}</h3><p class="stage-objective">${escaped(stage.objective)}</p></div></div><div class="stage-content">${content}</div></section>`;
  }).join('');
  $('stages').querySelectorAll('[data-complete]').forEach(input => input.addEventListener('change', () => {
    const id = input.dataset.complete; const checked = input.checked; const planId = plan.id;
    input.disabled = true;
    chrome.runtime.sendMessage({ type: 'SET_LESSON_COMPLETED', planId, lessonId: id, completed: checked })
      .then(response => {
        if (!response?.success) throw new Error(response?.error || 'Could not save progress.');
        plan = response.learningPlan; renderPlan();
      }).catch(() => { renderPlan(); $('plan-notice').textContent = 'Could not save your progress. Please try again.'; });
  }));
}
function completionMarkup(id, checked, title) { return `<label class="complete-label"><input type="checkbox" data-complete="${escaped(id)}" ${checked ? 'checked' : ''} aria-label="Mark ${escaped(title)} as explored">Explored</label>`; }
$('ranking-toggle').addEventListener('click', () => { const el = $('ranking-explanation'); el.hidden = !el.hidden; $('ranking-toggle').setAttribute('aria-expanded', String(!el.hidden)); });
function editProfile(reset) {
  buildVersion++; building = false;
  profile = reset ? freshProfile() : { ...plan.profile };
  step = 0;
  $('building-state').hidden = true; $('path-section').hidden = true; $('interview-layout').hidden = false;
  renderQuestion(); saveDraft();
}
$('edit-goal').addEventListener('click', () => editProfile(false));
$('start-over').addEventListener('click', () => editProfile(true));
const focusLabels = [
  ['hideHome', 'Hide the home feed', 'Open YouTube with a goal, instead of a wall of recommendations.'],
  ['hideRelated', 'Hide related videos', 'Keep the watch-page sidebar from pulling you off course.'],
  ['hideShorts', 'Hide Shorts', 'Remove Shorts shelves, navigation, and the Shorts feed.'],
  ['hideComments', 'Hide comments', 'Leave the conversation for another time.'],
  ['hideEndScreens', 'Hide end-screen suggestions', 'Finish the lesson without another recommendation.']
];
function renderFocus() {
  $('focus-enabled').checked = focus.enabled;
  $('focus-controls').innerHTML = focusLabels.map(([key, title, description]) => `<label class="toggle-row"><span><strong>${title}</strong><small>${description}</small></span><input type="checkbox" role="switch" data-focus="${key}" ${focus[key] ? 'checked' : ''} aria-label="${title}"></label>`).join('');
  $('focus-controls').querySelectorAll('[data-focus]').forEach(input => input.addEventListener('change', async () => {
    const key = input.dataset.focus;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'SET_PUBLIC_FOCUS', focus: { [key]: input.checked } });
      if (!response?.success) throw new Error('Focus update failed.');
      focus = { ...FOCUS_DEFAULTS, ...response.focus }; renderFocus();
    } catch { renderFocus(); }
  }));
}
$('focus-enabled').addEventListener('change', async event => {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'SET_PUBLIC_FOCUS', focus: { enabled: event.target.checked } });
    if (!response?.success) throw new Error('Focus update failed.');
    focus = { ...FOCUS_DEFAULTS, ...response.focus }; renderFocus();
  } catch { renderFocus(); }
});
async function updateKeyStatus() {
  const { apiKeys = {} } = await chrome.storage.local.get('apiKeys');
  $('youtube-key-status').textContent = apiKeys.youtubeApiKey ? 'Connected · key saved' : 'Not connected';
  $('anthropic-key-status').textContent = apiKeys.anthropicApiKey ? 'Connected · key saved' : 'Not connected';
  $('youtube-key').placeholder = apiKeys.youtubeApiKey ? 'Saved. Leave blank to keep.' : 'Paste your API key';
  $('anthropic-key').placeholder = apiKeys.anthropicApiKey ? 'Saved. Leave blank to keep.' : 'Paste your API key';
  $('remove-youtube').hidden = !apiKeys.youtubeApiKey; $('remove-anthropic').hidden = !apiKeys.anthropicApiKey;
  $('connection-dot').classList.toggle('connected', !!(apiKeys.youtubeApiKey || apiKeys.anthropicApiKey));
}
$('connections-form').addEventListener('submit', async event => {
  event.preventDefault();
  const youtubeApiKey = $('youtube-key').value.trim(); const anthropicApiKey = $('anthropic-key').value.trim();
  const origins = []; if (youtubeApiKey) origins.push('https://www.googleapis.com/*'); if (anthropicApiKey) origins.push('https://api.anthropic.com/*');
  const status = $('connection-status');
  try {
    // Request before awaiting storage: Chrome requires a direct user gesture.
    if (origins.length && !await chrome.permissions.request({ origins })) { status.textContent = 'Access was not granted. Your existing connections are unchanged.'; return; }
    const { apiKeys = {} } = await chrome.storage.local.get('apiKeys');
    if (youtubeApiKey) apiKeys.youtubeApiKey = youtubeApiKey; if (anthropicApiKey) apiKeys.anthropicApiKey = anthropicApiKey;
    await chrome.storage.local.set({ apiKeys });
    $('youtube-key').value = ''; $('anthropic-key').value = '';
    await updateKeyStatus(); status.textContent = 'Connections saved. Build or rebuild your path to use them. Keys are checked when used.';
  } catch { status.textContent = 'Connections could not be saved. Please try again.'; }
});
for (const [button, key, origin] of [['remove-youtube', 'youtubeApiKey', 'https://www.googleapis.com/*'], ['remove-anthropic', 'anthropicApiKey', 'https://api.anthropic.com/*']]) {
  $(button).addEventListener('click', async () => {
    try {
      const { apiKeys = {} } = await chrome.storage.local.get('apiKeys'); delete apiKeys[key];
      await chrome.storage.local.set({ apiKeys }); await chrome.permissions.remove({ origins: [origin] });
      await updateKeyStatus(); $('connection-status').textContent = 'Connection removed. Your learning path is still saved.';
    } catch { $('connection-status').textContent = 'Could not remove the connection. Please try again.'; }
  });
}
$('clear-data').addEventListener('click', async () => {
  if (!window.confirm('Clear your learning profile, interview draft, and progress? Your connections and focus settings will be kept.')) return;
  buildVersion++; building = false;
  await draftQueue;
  await chrome.storage.local.remove(['learningPlan', 'interviewDraft']);
  plan = null; profile = freshProfile(); step = 0; renderQuestion();
  $('path-section').hidden = true; $('building-state').hidden = true; $('interview-layout').hidden = false;
  $('clear-status').textContent = 'Learning profile and progress cleared.';
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.focus) { focus = { ...FOCUS_DEFAULTS, ...changes.focus.newValue }; renderFocus(); }
  if (changes.apiKeys) updateKeyStatus();
  if (changes.learningPlan && !building) {
    plan = changes.learningPlan.newValue || null;
    if (plan && !$('path-section').hidden) renderPlan();
    else if (!plan) { $('path-section').hidden = true; $('interview-layout').hidden = false; }
  }
});
(async function boot() {
  try {
    const [draftData, publicState] = await Promise.all([chrome.storage.local.get('interviewDraft'), chrome.runtime.sendMessage({ type: 'GET_PUBLIC_STATE' })]);
    if (!publicState?.success) throw new Error('Public state unavailable.');
    const data = { ...draftData, ...publicState };
    // Keep saved keys out of content-script-readable storage (Chrome 102+).
    if (chrome.storage.local.setAccessLevel) await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    // Content scripts obtain only their public state through the service worker.
    focus = { ...FOCUS_DEFAULTS, ...data.focus }; renderFocus();
    plan = data.learningPlan || null;
    if (data.interviewDraft?.profile) { profile = { ...freshProfile(), ...data.interviewDraft.profile }; step = Math.min(3, Math.max(0, Number(data.interviewDraft.step) || 0)); }
    else if (plan) profile = { ...plan.profile };
    renderQuestion(); if (plan && !data.interviewDraft) renderPlan();
    await updateKeyStatus();
    if (location.hash === '#focus') showView('focus'); else if (location.hash === '#settings') showView('settings');
  } catch { renderQuestion(); $('form-error').textContent = 'Intent could not read extension storage. Reload the extension and try again.'; }
})();
