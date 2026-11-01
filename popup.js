'use strict';
const $ = id => document.getElementById(id);
async function openStudio(hash = '') {
  try { await chrome.tabs.create({ url: chrome.runtime.getURL('app.html') + hash }); window.close(); }
  catch { $('popup-error').textContent = 'Could not open your learning space. Please try again.'; }
}
$('open-studio').addEventListener('click', () => openStudio());
$('focus-settings').addEventListener('click', () => openStudio('#focus'));
$('connections').addEventListener('click', () => openStudio('#settings'));
$('focus-toggle').addEventListener('change', async event => {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'SET_PUBLIC_FOCUS', focus: { enabled: event.target.checked } });
    if (!response?.success) throw new Error('Focus update failed.');
  } catch { event.target.checked = !event.target.checked; $('popup-error').textContent = 'Could not save focus mode. Please try again.'; }
});
(async () => {
  try {
    const state = await chrome.runtime.sendMessage({ type: 'GET_PUBLIC_STATE' });
    if (!state?.success) throw new Error('Public state unavailable.');
    const { focus, learningPlan: plan } = state;
    $('focus-toggle').checked = focus?.enabled !== false;
    if (plan) {
      $('popup-title').textContent = plan.profile.topic;
      $('popup-description').textContent = plan.profile.goal;
      const ids = plan.stages.flatMap(stage => stage.videos?.length ? stage.videos.map(video => video.id) : [stage.id]);
      const completed = ids.filter(id => plan.completedIds?.includes(id)).length;
      $('popup-progress').hidden = false;
      $('progress-label').textContent = `${completed} of ${ids.length} lessons explored`;
      $('progress-bar').style.width = `${ids.length ? completed / ids.length * 100 : 0}%`;
      $('open-studio').firstChild.textContent = 'Continue my learning path ';
    }
  } catch { $('popup-error').textContent = 'Could not load your saved path. Open the learning space to try again.'; }
})();
