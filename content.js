(function () {
  'use strict';

  // ─── State ───────────────────────────────────────────────────────────────────

  let settings = { apiKey: '', filterEnabled: false, allowedChannels: [], allowedTopics: [] };
  let currentVideoId = null;
  let learningPanel = null;
  let filterObserver = null;

  // ─── Boot ────────────────────────────────────────────────────────────────────

  async function init() {
    const data = await chrome.storage.local.get('settings');
    settings = data.settings || settings;

    chrome.storage.onChanged.addListener((changes) => {
      if (changes.settings) {
        settings = changes.settings.newValue;
        if (settings.filterEnabled) startFiltering();
        else stopFiltering();
      }
    });

    await checkDailyReview();
    watchUrlChanges();
    onPageChange();
  }

  // ─── SPA navigation ──────────────────────────────────────────────────────────

  function watchUrlChanges() {
    let lastUrl = location.href;
    new MutationObserver(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        onPageChange();
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function onPageChange() {
    const videoId = getVideoId();

    if (videoId !== currentVideoId) {
      currentVideoId = videoId;
      if (learningPanel) { learningPanel.remove(); learningPanel = null; }
      if (videoId && settings.apiKey) initLearningPanel(videoId);
    }

    if (settings.filterEnabled) startFiltering();
    else stopFiltering();
  }

  function getVideoId() {
    const params = new URLSearchParams(location.search);
    if (params.get('v')) return params.get('v');
    const m = location.pathname.match(/^\/shorts\/([^/?]+)/);
    return m ? m[1] : null;
  }

  // ─── Video Filter ─────────────────────────────────────────────────────────────

  function startFiltering() {
    filterVideos();
    if (filterObserver) return;
    filterObserver = new MutationObserver(() => {
      filterObserver.disconnect();
      filterVideos();
      filterObserver.observe(document.body, { childList: true, subtree: true });
    });
    filterObserver.observe(document.body, { childList: true, subtree: true });
  }

  function stopFiltering() {
    if (filterObserver) { filterObserver.disconnect(); filterObserver = null; }
    document.querySelectorAll('.ytl-hidden').forEach(el => el.classList.remove('ytl-hidden'));
  }

  function filterVideos() {
    const channels = (settings.allowedChannels || []).map(s => s.toLowerCase());
    const topics = (settings.allowedTopics || []).map(s => s.toLowerCase());
    if (!channels.length && !topics.length) return;

    const items = document.querySelectorAll(
      'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer'
    );

    items.forEach(el => {
      const channel = channelText(el);
      const title = titleText(el);
      const keep = channels.some(c => channel.includes(c)) ||
                   topics.some(t => title.includes(t) || channel.includes(t));
      el.classList.toggle('ytl-hidden', !keep);
    });
  }

  function channelText(el) {
    return (
      el.querySelector('ytd-channel-name yt-formatted-string')?.textContent ||
      el.querySelector('#channel-name yt-formatted-string')?.textContent || ''
    ).trim().toLowerCase();
  }

  function titleText(el) {
    return (
      el.querySelector('#video-title')?.textContent ||
      el.querySelector('h3 a')?.textContent || ''
    ).trim().toLowerCase();
  }

  // ─── Daily Review ─────────────────────────────────────────────────────────────

  async function checkDailyReview() {
    const today = dateKey(new Date());
    const yesterday = dateKey(new Date(Date.now() - 86400000));

    const data = await chrome.storage.local.get([`review_${today}`, `day_${yesterday}`]);
    const alreadyDone = data[`review_${today}`]?.completed;
    const videos = (data[`day_${yesterday}`] || []).filter(v => v.notes?.length);

    if (!alreadyDone && videos.length) showReviewOverlay(videos, today);
  }

  function showReviewOverlay(videos, todayKey) {
    const allQuestions = shuffle(
      videos.flatMap(v => (v.quiz || []).map(q => ({ ...q, videoTitle: v.title })))
    ).slice(0, 5);

    const answers = new Array(allQuestions.length).fill(null);

    const overlay = document.createElement('div');
    overlay.id = 'ytl-review-overlay';
    document.documentElement.appendChild(overlay);

    function render() {
      overlay.innerHTML = `
        <div class="ytl-review-box">
          <h1 class="ytl-review-h1">Daily Learning Review</h1>
          <p class="ytl-review-sub">Review before you start watching</p>

          <section class="ytl-review-section">
            <h2 class="ytl-review-h2">Yesterday you watched ${videos.length} video${videos.length > 1 ? 's' : ''}</h2>
            ${videos.map(v => `
              <div class="ytl-video-card">
                <div class="ytl-vc-title">${esc(v.title)}</div>
                <div class="ytl-vc-channel">${esc(v.channel)}</div>
                <ul class="ytl-vc-notes">
                  ${(v.notes || []).map(n => `<li>${esc(n)}</li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </section>

          ${allQuestions.length ? `
            <section class="ytl-review-section">
              <h2 class="ytl-review-h2">Quick Quiz</h2>
              ${allQuestions.map((q, i) => `
                <div class="ytl-quiz-card" data-qi="${i}">
                  <p class="ytl-qc-text">${i + 1}. ${esc(q.question)}</p>
                  <p class="ytl-qc-src">From: ${esc(q.videoTitle)}</p>
                  <div class="ytl-qc-opts">
                    ${q.options.map((opt, j) => `
                      <button class="ytl-qbtn
                        ${answers[i] === j ? (j === q.correct ? ' correct' : ' wrong') : ''}
                        ${answers[i] !== null && answers[i] !== j && j === q.correct ? ' reveal' : ''}"
                        data-qi="${i}" data-oi="${j}"
                        ${answers[i] !== null ? 'disabled' : ''}>
                        ${esc(opt)}
                      </button>
                    `).join('')}
                  </div>
                </div>
              `).join('')}
            </section>
          ` : ''}

          <button class="ytl-start-btn"
            ${allQuestions.length && answers.some(a => a === null) ? 'disabled' : ''}>
            ${allQuestions.length ? 'Complete Review &amp; Start Watching' : 'Start Watching'}
          </button>
        </div>
      `;

      overlay.querySelectorAll('.ytl-qbtn').forEach(btn => {
        btn.addEventListener('click', () => {
          const qi = parseInt(btn.dataset.qi);
          const oi = parseInt(btn.dataset.oi);
          if (answers[qi] !== null) return;
          answers[qi] = oi;

          overlay.querySelectorAll(`.ytl-quiz-card[data-qi="${qi}"] .ytl-qbtn`).forEach((b, j) => {
            if (j === oi) b.classList.add(oi === allQuestions[qi].correct ? 'correct' : 'wrong');
            if (j === allQuestions[qi].correct && oi !== j) b.classList.add('reveal');
            b.disabled = true;
          });

          if (!answers.some(a => a === null)) {
            overlay.querySelector('.ytl-start-btn').disabled = false;
          }
        });
      });

      overlay.querySelector('.ytl-start-btn').addEventListener('click', async () => {
        await chrome.storage.local.set({ [`review_${todayKey}`]: { completed: true, completedAt: Date.now() } });
        overlay.remove();
      });
    }

    render();
  }

  // ─── Learning Panel ───────────────────────────────────────────────────────────

  async function initLearningPanel(videoId) {
    await sleep(2500); // let YouTube finish rendering the page
    if (currentVideoId !== videoId) return; // user navigated away

    learningPanel = buildPanel();
    document.body.appendChild(learningPanel);
    setPanelState(learningPanel, 'loading');

    const title = document.querySelector('h1.ytd-watch-metadata yt-formatted-string')?.textContent?.trim()
      || document.querySelector('#title h1 yt-formatted-string')?.textContent?.trim()
      || 'Unknown Title';
    const channel = document.querySelector('ytd-channel-name yt-formatted-string')?.textContent?.trim()
      || 'Unknown Channel';

    try {
      const captionUrl = await getCaptionUrl();
      if (!captionUrl) { setPanelState(learningPanel, 'no-transcript'); return; }

      const transcript = await fetchTranscript(captionUrl);
      if (!transcript) { setPanelState(learningPanel, 'no-transcript'); return; }

      setPanelState(learningPanel, 'generating');
      const result = await generateLearning(title, channel, transcript);

      renderLearningContent(learningPanel, result);
      await saveLearning(videoId, title, channel, result);
    } catch (err) {
      setPanelState(learningPanel, 'error', err.message);
    }
  }

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = 'ytl-panel';
    panel.innerHTML = `
      <div class="ytl-ph">
        <span class="ytl-ph-icon">📚</span>
        <span class="ytl-ph-title">Learning Panel</span>
        <button class="ytl-ph-toggle" title="Collapse">−</button>
      </div>
      <div class="ytl-pb"></div>
    `;

    let collapsed = false;
    panel.querySelector('.ytl-ph-toggle').addEventListener('click', () => {
      collapsed = !collapsed;
      panel.querySelector('.ytl-pb').style.display = collapsed ? 'none' : '';
      panel.querySelector('.ytl-ph-toggle').textContent = collapsed ? '+' : '−';
    });

    return panel;
  }

  function setPanelState(panel, state, detail) {
    const body = panel.querySelector('.ytl-pb');
    const msgs = {
      loading: '<div class="ytl-ps">Fetching transcript…</div>',
      generating: '<div class="ytl-ps">Generating notes &amp; quiz…</div>',
      'no-transcript': '<div class="ytl-ps ytl-muted">No transcript available for this video.</div>',
      error: `<div class="ytl-ps ytl-err">Error: ${esc(detail || 'unknown')}</div>`
    };
    body.innerHTML = msgs[state] || '';
  }

  function renderLearningContent(panel, { notes, quiz }) {
    const body = panel.querySelector('.ytl-pb');
    const answers = new Array((quiz || []).length).fill(null);

    function render() {
      body.innerHTML = `
        <div class="ytl-slabel">Key Notes</div>
        <ul class="ytl-notes">
          ${(notes || []).map(n => `<li>${esc(n)}</li>`).join('')}
        </ul>
        ${(quiz || []).length ? `
          <div class="ytl-slabel" style="margin-top:14px">Quiz</div>
          ${quiz.map((q, i) => `
            <div class="ytl-pq" data-qi="${i}">
              <p class="ytl-pq-text">${i + 1}. ${esc(q.question)}</p>
              <div class="ytl-pq-opts">
                ${q.options.map((opt, j) => `
                  <button class="ytl-popt
                    ${answers[i] === j ? (j === q.correct ? ' correct' : ' wrong') : ''}
                    ${answers[i] !== null && answers[i] !== j && j === q.correct ? ' reveal' : ''}"
                    data-qi="${i}" data-oi="${j}"
                    ${answers[i] !== null ? 'disabled' : ''}>
                    ${esc(opt)}
                  </button>
                `).join('')}
              </div>
            </div>
          `).join('')}
        ` : ''}
      `;

      body.querySelectorAll('.ytl-popt').forEach(btn => {
        btn.addEventListener('click', () => {
          const qi = parseInt(btn.dataset.qi);
          const oi = parseInt(btn.dataset.oi);
          if (answers[qi] !== null) return;
          answers[qi] = oi;

          body.querySelectorAll(`.ytl-pq[data-qi="${qi}"] .ytl-popt`).forEach((b, j) => {
            if (j === oi) b.classList.add(oi === quiz[qi].correct ? 'correct' : 'wrong');
            if (j === quiz[qi].correct && oi !== j) b.classList.add('reveal');
            b.disabled = true;
          });
        });
      });
    }

    render();
  }

  // ─── Transcript ───────────────────────────────────────────────────────────────

  function getCaptionUrl() {
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), 6000);

      window.addEventListener('message', function handler(e) {
        if (e.source !== window || e.data?.ytl_type !== 'CAPTION_URL') return;
        window.removeEventListener('message', handler);
        clearTimeout(timer);
        resolve(e.data.url || null);
      });

      const script = document.createElement('script');
      script.textContent = `(function(){
        try {
          var tracks = (window.ytInitialPlayerResponse
            && window.ytInitialPlayerResponse.captions
            && window.ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer
            && window.ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
          var track = tracks.find(function(t){return t.languageCode==='en';}) || tracks[0] || null;
          window.postMessage({ytl_type:'CAPTION_URL', url: track ? track.baseUrl : null}, '*');
        } catch(e) {
          window.postMessage({ytl_type:'CAPTION_URL', url:null}, '*');
        }
      })();`;
      (document.head || document.documentElement).appendChild(script);
      script.remove();
    });
  }

  async function fetchTranscript(baseUrl) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${baseUrl}${sep}fmt=json3`);
    if (!res.ok) return null;

    const data = await res.json();
    return (data.events || [])
      .filter(e => e.segs)
      .flatMap(e => e.segs)
      .map(s => s.utf8 || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 15000);
  }

  // ─── Claude API ───────────────────────────────────────────────────────────────

  async function generateLearning(title, channel, transcript) {
    const prompt = `You are creating learning materials from a YouTube video.

Video: "${title}" by ${channel}

Transcript:
${transcript}

Respond with ONLY a raw JSON object (no markdown fences), structured as:
{"notes":["concise point 1","concise point 2"],"quiz":[{"question":"...?","options":["A) ...","B) ...","C) ...","D) ..."],"correct":0}]}

Rules:
- notes: 5–7 bullet points, each under 120 characters
- quiz: 3–4 multiple-choice questions, "correct" is the 0-based index of the right answer
- Focus on the most important concepts the viewer should remember`;

    const res = await chrome.runtime.sendMessage({ type: 'CALL_CLAUDE', apiKey: settings.apiKey, prompt });
    if (!res.success) throw new Error(res.error);

    const match = res.data.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('Could not parse Claude response');
    return JSON.parse(match[0]);
  }

  // ─── Storage ──────────────────────────────────────────────────────────────────

  async function saveLearning(videoId, title, channel, { notes, quiz }) {
    const key = `day_${dateKey(new Date())}`;
    const data = await chrome.storage.local.get(key);
    const entries = data[key] || [];
    if (entries.find(e => e.videoId === videoId)) return;
    entries.push({ videoId, title, channel, watchedAt: Date.now(), notes, quiz });
    await chrome.storage.local.set({ [key]: entries });
  }

  // ─── Utilities ────────────────────────────────────────────────────────────────

  function dateKey(d) { return d.toISOString().split('T')[0]; }

  function esc(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ─── Start ────────────────────────────────────────────────────────────────────
  init();
})();
