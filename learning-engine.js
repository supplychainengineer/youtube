/* Pure curriculum and recommendation helpers; shared by the worker and Node tests. */
(function (scope) {
  'use strict';

  const clean = (value, limit = 600) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, limit) : '';
  function normalizeProfile(input = {}) {
    const topic = clean(input.topic, 160);
    if (topic.length < 2) throw new Error('Tell us the topic you want to learn.');
    return {
      topic,
      known: clean(input.known),
      struggles: clean(input.struggles),
      goal: clean(input.goal),
      level: ['beginner', 'intermediate', 'advanced'].includes(input.level) ? input.level : 'beginner',
      duration: [10, 20, 40].includes(Number(input.duration)) ? Number(input.duration) : 20,
      language: /^[a-z]{2}$/.test(input.language || '') ? input.language : 'en'
    };
  }

  function searchUrl(query) {
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
  }

  function makeStage(title, objective, query, index) {
    return { id: 'stage-' + (index + 1), title: clean(title, 100), objective: clean(objective, 400), query: clean(query, 240), searchUrl: searchUrl(clean(query, 240)), videos: [] };
  }

  function localStages(profile) {
    const p = normalizeProfile(profile);
    const target = p.struggles || p.goal || p.topic;
    const shortTarget = target.slice(0, 140);
    const languageNames = { es: 'español', hi: 'हिन्दी', fr: 'français', de: 'Deutsch', pt: 'português', ja: '日本語', ko: '한국어', ar: 'العربية', zh: '中文', ru: 'русский' };
    const language = p.language === 'en' ? '' : (languageNames[p.language] || p.language);
    const localized = query => language ? query.slice(0, 215) + ' ' + language : query;
    const subject = shortTarget.toLowerCase().includes(p.topic.toLowerCase()) ? shortTarget : p.topic + ' ' + shortTarget;
    const firstTitle = p.level === 'beginner' ? 'Build the foundations' : 'Check the prerequisites';
    const firstObjective = p.known
      ? `Check the prerequisites for ${shortTarget}, building on what you already know: ${p.known}. Skip material you can already explain.`
      : `Review the prerequisite ideas for ${shortTarget}. Identify any gaps before moving on.`;
    return [
      makeStage(firstTitle, firstObjective, localized(`${p.topic} ${shortTarget} prerequisites ${p.level} explanation`), 0),
      makeStage('Understand the idea', `Build a clear mental model of ${shortTarget} with an explanation at your ${p.level} level.`, localized(`${subject} ${p.level} intuitive explanation`), 1),
      makeStage('Follow worked examples', `Watch examples of ${shortTarget}. Pause before each step and predict what comes next.`, localized(`${subject} ${p.level} worked examples step by step`), 2),
      makeStage('Practice independently', `Try a problem or small project without the video. ${p.goal ? `Work toward: ${p.goal}.` : 'Explain the idea in your own words, then check your answer.'}`, localized(`${subject} ${p.level} practice exercises solutions`), 3)
    ];
  }

  function validateAIStages(value) {
    if (!value || !Array.isArray(value.stages) || value.stages.length < 3 || value.stages.length > 5) throw new Error('The curriculum response was incomplete.');
    return value.stages.map((stage, i) => {
      if (!stage || !['title', 'objective', 'query'].every(k => typeof stage[k] === 'string' && stage[k].trim().length >= 3)) throw new Error('The curriculum response was incomplete.');
      return makeStage(stage.title, stage.objective, stage.query, i);
    });
  }

  function durationSeconds(iso) {
    const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso || '');
    return match ? Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 + Number(match[3] || 0) * 60 + Number(match[4] || 0) : 0;
  }

  const stopWords = new Set('a an and are as at be by for from how i in is it learn learning me my of on or the this to want with you your know these struggle'.split(' '));
  function tokens(value) {
    return [...new Set((String(value).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(t => t.length > 1 && !stopWords.has(t)))];
  }
  function count(value) {
    return value != null && /^\d+$/.test(String(value)) ? Number(value) : null;
  }
  function readable(value) {
    return String(value || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  }

  function rankVideos(items, stage, profile) {
    const p = normalizeProfile(profile);
    const keywords = tokens(p.topic + ' ' + (p.struggles || p.goal || '') + ' ' + stage.query);
    return items.filter(item => item && /^[\w-]{11}$/.test(item.id) && item.snippet && item.contentDetails && item.snippet.liveBroadcastContent !== 'live').map(item => {
      const title = readable(item.snippet.title);
      const description = String(item.snippet.description || '').toLowerCase();
      const titleTokens = new Set(tokens(title));
      const matches = keywords.filter(t => titleTokens.has(t));
      const descriptionMatches = keywords.filter(t => !titleTokens.has(t) && description.includes(t));
      const relevance = keywords.length ? Math.min(1, (matches.length + descriptionMatches.length * .3) / Math.max(3, keywords.length * .6)) : 0;
      const educational = /explain|tutorial|lesson|lecture|course|example|intuiti|practice|exercise|step.by.step|introduction|beginner|fundamental/i.test(title) ? 1 : 0;
      const seconds = durationSeconds(item.contentDetails.duration);
      const preferred = p.duration * 60;
      const lengthFit = seconds > 0 ? Math.max(0, 1 - Math.abs(seconds - preferred) / (preferred * 2)) : .25;
      const views = count(item.statistics?.viewCount);
      const likes = count(item.statistics?.likeCount);
      const comments = count(item.statistics?.commentCount);
      const reach = views === null ? 0 : Math.min(1, Math.log10(views + 1) / 7);
      const interactions = views && likes !== null ? Math.min(1, likes / views / .06) : 0;
      const discussion = views && comments !== null ? Math.min(1, comments / views / .01) : 0;
      const engagement = reach * .5 + interactions * .35 + discussion * .15;
      const score = Math.round(100 * (relevance * .55 + educational * .15 + lengthFit * .15 + engagement * .15));
      const reasons = [];
      if (matches.length) reasons.push(`Title matches ${matches.length} learning term${matches.length === 1 ? '' : 's'}.`);
      if (educational) reasons.push('The title suggests an instructional format.');
      if (seconds && seconds <= preferred * 1.25) reasons.push(`Fits your approximately ${p.duration}-minute lesson preference.`);
      if (engagement > .5) reasons.push('Established viewer engagement; this is not proof of accuracy.');
      if (!reasons.length) reasons.push('Related search result; check the lesson before committing.');
      const thumbnail = item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url || '';
      return { id: item.id, title, channelTitle: readable(item.snippet.channelTitle), url: 'https://www.youtube.com/watch?v=' + item.id,
        thumbnail: /^https:\/\/(?:i\.ytimg\.com|img\.youtube\.com)\//.test(thumbnail) ? thumbnail : '', durationSeconds: seconds,
        viewCount: views, likeCount: likes, commentCount: comments, publishedAt: item.snippet.publishedAt || '', score, reasons };
    }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  }

  const api = { normalizeProfile, searchUrl, localStages, validateAIStages, durationSeconds, rankVideos };
  scope.LearningEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
