const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../learning-engine.js');
const profile = { topic: 'algebra', known: 'arithmetic', struggles: 'quadratic equations', goal: 'pass my exam', level: 'intermediate', duration: 20, language: 'en' };

test('normalizes and bounds untrusted learner input', () => {
  assert.throws(() => engine.normalizeProfile({ topic: '' }), /topic/);
  const normalized = engine.normalizeProfile({ topic: '  algebra  ', level: 'expert', duration: 'oops', language: '../../' });
  assert.equal(normalized.topic, 'algebra');
  assert.equal(normalized.level, 'beginner');
  assert.equal(normalized.duration, 20);
  assert.equal(normalized.language, 'en');
  assert.equal(engine.normalizeProfile({ topic: 'x'.repeat(500) }).topic.length, 160);
});

test('local path is ordered, personalized and honest without external services', () => {
  const stages = engine.localStages(profile);
  assert.equal(stages.length, 4);
  assert.match(stages[0].title, /prerequisites/);
  assert.match(stages[0].objective, /arithmetic/);
  assert.match(stages[1].query, /quadratic equations/);
  assert.match(stages[3].title, /Practice/);
  for (const stage of stages) {
    assert.deepEqual(stage.videos, []);
    const url = new URL(stage.searchUrl);
    assert.equal(url.hostname, 'www.youtube.com');
    assert.equal(url.searchParams.get('search_query'), stage.query);
  }
});

test('AI curriculum accepts only a bounded complete schema and rebuilds URLs', () => {
  assert.throws(() => engine.validateAIStages({ stages: [] }));
  assert.throws(() => engine.validateAIStages({ stages: [{ title: 'bad' }, {}, {}] }));
  const stages = engine.validateAIStages({ stages: [1, 2, 3].map(n => ({ title: 'Step ' + n, objective: 'A clear objective', query: 'algebra examples', searchUrl: 'javascript:alert(1)', videos: ['fake'] })) });
  assert.deepEqual(stages[0].videos, []);
  assert.match(stages[0].searchUrl, /^https:\/\/www.youtube.com\/results/);
});

test('parses duration without confusing hours and minutes', () => {
  assert.equal(engine.durationSeconds('PT1H2M3S'), 3723);
  assert.equal(engine.durationSeconds('P1DT2H'), 93600);
  assert.equal(engine.durationSeconds('PT20M'), 1200);
  assert.equal(engine.durationSeconds('bad'), 0);
});

function video(id, title, views = '100', extra = {}) {
  return { id, snippet: { title, channelTitle: 'Teacher', description: '', thumbnails: {}, publishedAt: '2024-01-01T00:00:00Z' }, contentDetails: { duration: 'PT20M' }, statistics: { viewCount: views }, ...extra };
}
test('learning relevance outranks popularity and ranking explains its signals', () => {
  const ranked = engine.rankVideos([
    video('aaaaaaaaaaa', 'Funny celebrity reactions', '999999999'),
    video('bbbbbbbbbbb', 'Algebra quadratic equations intermediate worked examples')
  ], engine.localStages(profile)[2], profile);
  assert.equal(ranked[0].id, 'bbbbbbbbbbb');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[0].reasons.some(reason => reason.includes('Title matches')));
  assert.equal(ranked[0].commentCount, null);
  assert.equal(ranked[0].likeCount, null);
});

test('invalid video IDs and live broadcasts are excluded; thumbnail URLs are bounded', () => {
  const ranked = engine.rankVideos([
    video('javascript:alert(1)', 'Algebra'),
    video('aaaaaaaaaaa', 'Algebra', '100', { snippet: { title: 'Algebra', liveBroadcastContent: 'live' } }),
    video('bbbbbbbbbbb', 'Algebra', '100', { snippet: { title: 'Algebra &amp; practice', thumbnails: { medium: { url: 'https://evil.test/track' } } } })
  ], engine.localStages(profile)[1], profile);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].thumbnail, '');
  assert.equal(ranked[0].title, 'Algebra & practice');
});


test('local searches include the selected non-English language even for long topics', () => {
  for (const [language, name] of [['es', 'español'], ['hi', 'हिन्दी'], ['fr', 'français'], ['de', 'Deutsch'], ['pt', 'português']]) {
    const stages = engine.localStages({ ...profile, topic: 'algebra '.repeat(20), language });
    for (const stage of stages) {
      assert.ok(stage.query.endsWith(name));
      assert.equal(new URL(stage.searchUrl).searchParams.get('search_query'), stage.query);
    }
  }
});
