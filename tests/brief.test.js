'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateBrief, generatePageBrief, stripHtml, detectLang, formatBriefAsText } = require('../src/lib/brief');
const { SAMPLE_ISSUE } = require('../src/lib/sample');

test('language detection: en / zh / mixed / empty', () => {
  assert.equal(detectLang('This is a plain English sentence about shipping.'), 'en');
  assert.equal(detectLang('这是一个纯中文的句子，讨论上线计划。'), 'zh');
  assert.equal(detectLang('We decided to ship next week. 我们决定下周上线。'), 'mixed');
  assert.equal(detectLang(''), 'en');
  assert.equal(detectLang(null), 'en');
});

test('EN extraction: decisions, blockers, next actions', () => {
  const brief = generateBrief({
    summary: 'Ship checkout',
    description: 'We need to ship checkout next week.',
    comments: [
      { author: 'A', body: 'We decided to use the vendor glossary.' },
      { author: 'B', body: 'We are blocked waiting on legal approval.' },
      { author: 'C', body: 'TODO: Sarah to draft the strings by Wednesday.' },
    ],
  });
  assert.equal(brief.lang, 'en');
  assert.ok(brief.decisions.some((s) => /decided/i.test(s)));
  assert.ok(brief.blockers.some((s) => /blocked/i.test(s)));
  assert.ok(brief.nextActions.some((s) => /TODO/i.test(s)));
  assert.match(brief.summary, /ship checkout/i);
});

test('ZH extraction: decisions, blockers, next actions', () => {
  const brief = generateBrief({
    summary: '结账页上线',
    description: '下周上线中文结账页。',
    comments: [
      { author: '李', body: '术语表已经确认，采用供应商版本。' },
      { author: '王', body: '现在卡在法务确认，无法推进。' },
      { author: '赵', body: '下一步由 Chloe 负责出文案初稿。' },
    ],
  });
  assert.equal(brief.lang, 'zh');
  assert.ok(brief.decisions.some((s) => s.includes('确认')));
  assert.ok(brief.blockers.some((s) => s.includes('卡在')));
  assert.ok(brief.nextActions.some((s) => s.includes('下一步')));
});

test('sample issue: mixed lang with all sections populated', () => {
  const brief = generateBrief(SAMPLE_ISSUE);
  assert.equal(brief.lang, 'mixed');
  assert.ok(brief.summary.length > 0);
  assert.ok(brief.decisions.length >= 2);
  assert.ok(brief.blockers.length >= 1);
  assert.ok(brief.nextActions.length >= 2);
});

test('empty / missing input is handled gracefully', () => {
  for (const input of [null, undefined, {}, { summary: '', description: '', comments: [] }, { comments: 'nope' }]) {
    const brief = generateBrief(input);
    assert.equal(typeof brief.summary, 'string');
    assert.deepEqual(brief.decisions, []);
    assert.deepEqual(brief.blockers, []);
    assert.deepEqual(brief.nextActions, []);
    assert.ok(['en', 'zh', 'mixed'].includes(brief.lang));
  }
});

test('ADF description/comments are walked for text', () => {
  const adf = {
    version: 1,
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'We agreed to launch on Friday.' }] }],
  };
  const brief = generateBrief({ summary: 'Launch', description: adf, comments: [{ author: 'A', body: adf }] });
  assert.ok(brief.decisions.some((s) => /agreed/i.test(s)));
});

test('formatBriefAsText renders bilingual headings', () => {
  const brief = generateBrief(SAMPLE_ISSUE);
  const en = formatBriefAsText(brief, 'en');
  const zh = formatBriefAsText(brief, 'zh');
  assert.match(en, /Decisions:/);
  assert.match(en, /Next Actions:/);
  assert.match(zh, /已定事项/);
  assert.match(zh, /下一步/);
});

test('stripHtml flattens Confluence storage format', () => {
  const html = '<h2>Launch plan</h2><p>We decided to ship &amp; announce Friday.</p><ul><li>Blocked waiting on legal.</li></ul>';
  const text = stripHtml(html);
  assert.match(text, /Launch plan/);
  assert.match(text, /ship & announce/);
  assert.doesNotMatch(text, /</);
});

test('regression: published Forge macro metadata does not pollute page brief', () => {
  // Storage format of a page with the Bilingual Brief macro inserted at top:
  // extension ids / macro key / page id live in ac:parameter text nodes.
  const body = [
    '<ac:structured-macro ac:name="bilingual-brief-page-macro" ac:schema-version="1" ac:macro-id="a1b2c3d4-0000-4000-8000-000000000001">',
    '<ac:parameter ac:name="extension-id">ari:cloud:ecosystem::extension/2ebab4b9-89b5-4f12-a9a8-9bae3357c4c6/3539222/bilingual-brief-page-macro</ac:parameter>',
    '<ac:parameter ac:name="extension-title">Bilingual Brief</ac:parameter>',
    '<ac:parameter ac:name="macro-id">2ebab4b9-89b5-4f12-a9a8-9bae3357c4c6</ac:parameter>',
    '</ac:structured-macro>',
    '<p>We confirmed the glossary version. 术语表已经确认。</p>',
    '<p>现在卡在法务确认退款文案。</p>',
    '<p>TODO: Chloe to draft strings by Wednesday.</p>',
  ].join('');
  const brief = generatePageBrief({ title: 'CN launch notes / 中文上线记录', body });
  const all = JSON.stringify(brief);
  assert.doesNotMatch(all, /ari:|extension|2ebab4b9|bilingual-brief-page-macro|3539222/);
  assert.match(brief.summary, /confirmed the glossary/);
  assert.ok(brief.decisions.some((s) => /confirmed/i.test(s)));
  assert.ok(brief.blockers.some((s) => s.includes('卡在')));
  assert.ok(brief.nextActions.some((s) => /TODO/i.test(s)));
  // Other macros keep their rich-text body; only parameters are dropped.
  const info = stripHtml(
    '<ac:structured-macro ac:name="info"><ac:parameter ac:name="title">Note</ac:parameter>' +
      '<ac:rich-text-body><p>We agreed to launch Friday.</p></ac:rich-text-body></ac:structured-macro>'
  );
  assert.match(info, /agreed to launch Friday/);
  assert.doesNotMatch(info, /Note/);
});

test('regression: ADF extension node metadata does not pollute page brief', () => {
  // Confluence v2 atlas_doc_format body of the seed page: the Bilingual
  // Brief macro is an extension node whose attrs carry the app/extension
  // ids; fallback content repeats them as text. All of it must be skipped.
  const metaText =
    '2ebab4b9-89b5-4f12-a9a8-9bae3357c4c6/95f062c1-0000-4000-8000-000000000002/static/bilingual-brief-page-macro ' +
    'com.atlassian.ecosystem eb1e0e7b-0000-4000-8000-000000000003 Bilingual Brief (Development) ' +
    'extension DEVELOPMENT native macro 3539222 page 1 MFS 3604484';
  const adf = {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'extension',
        attrs: {
          extensionType: 'com.atlassian.ecosystem',
          extensionKey: 'bilingual-brief-page-macro',
          localId: 'eb1e0e7b-0000-4000-8000-000000000003',
          parameters: { extensionId: 'ari:cloud:ecosystem::extension/2ebab4b9-89b5-4f12-a9a8-9bae3357c4c6' },
        },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: metaText }] }],
      },
      {
        type: 'bodiedExtension',
        attrs: { extensionType: 'com.atlassian.ecosystem', extensionKey: 'bilingual-brief-page-macro' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: metaText }] }],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'We confirmed the glossary version. 术语表已经确认。' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '现在卡在法务确认退款文案。' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'inlineExtension', attrs: { extensionKey: 'bilingual-brief-page-macro', localId: 'x' } },
          { type: 'text', text: 'TODO: Chloe to draft strings by Wednesday.' },
        ],
      },
    ],
  };
  // Both parsed ADF and the JSON string the v2 API returns must work.
  for (const bodyAdf of [adf, JSON.stringify(adf)]) {
    const brief = generatePageBrief({ title: 'CN launch notes / 中文上线记录', bodyAdf });
    const all = JSON.stringify(brief);
    assert.doesNotMatch(all, /2ebab4b9|extension|macro|3539222|3604484|ecosystem|static\//i);
    assert.match(brief.summary, /We confirmed the glossary version\. 术语表已经确认。/);
    assert.ok(brief.decisions.some((s) => /confirmed the glossary/i.test(s)));
    assert.ok(brief.blockers.some((s) => s.includes('卡在法务')));
    assert.ok(brief.nextActions.some((s) => /TODO: Chloe/.test(s)));
  }
});

test('regression: storage plain-text macro placeholder is filtered (fallback)', () => {
  // Observed on the real page: metadata repeated twice as plain text in
  // the storage body, outside any ac:parameter node.
  const chunk =
    '2ebab4b9-89b5-4f12-a9a8-9bae3357c4c6/95f062c1-0000-4000-8000-000000000002/static/bilingual-brief-page-macro ' +
    'com.atlassian.ecosystem eb1e0e7b-0000-4000-8000-000000000003 Bilingual Brief (Development) ' +
    'extension DEVELOPMENT native macro 3539222 page 1 MFS 3604484 ' +
    '712020:572b5605-0000-4000-8000-000000000004 fcf7b0e6-0000-4000-8000-000000000005 ' +
    'Bilingual Brief (Development) default eb1e0e7b-0000-4000-8000-000000000003';
  const body = `<p>${chunk} ${chunk}</p><p>We confirmed the glossary version. 术语表已经确认。</p>` +
    '<p>现在卡在法务确认退款文案。</p><p>TODO: Chloe to draft strings by Wednesday.</p>';
  const brief = generatePageBrief({ title: 'CN launch notes / 中文上线记录', body });
  const all = JSON.stringify(brief);
  assert.doesNotMatch(all, /2ebab4b9|ecosystem|extension|native macro|static\/|712020/);
  assert.match(brief.summary, /confirmed the glossary/);
  assert.ok(brief.blockers.some((s) => s.includes('卡在')));
  assert.ok(brief.nextActions.some((s) => /TODO/.test(s)));
});

test('summary includes both languages of a bilingual description', () => {
  const brief = generateBrief(SAMPLE_ISSUE);
  assert.match(brief.summary, /ship the checkout page/);
  assert.match(brief.summary, /目标是下周上线中文结账页/);
});

test('generatePageBrief briefs a bilingual Confluence page', () => {
  const brief = generatePageBrief({
    title: 'CN launch notes / 中文上线记录',
    body: '<p>We confirmed the glossary version. 术语表已经确认。</p><p>现在卡在法务确认退款文案。</p><p>TODO: Chloe to draft strings by Wednesday.</p>',
  });
  assert.ok(brief.decisions.length >= 1);
  assert.ok(brief.blockers.some((s) => s.includes('卡在')));
  assert.ok(brief.nextActions.some((s) => /TODO/i.test(s)));
  assert.deepEqual(generatePageBrief(null).decisions, []);
});
