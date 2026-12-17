'use strict';

const { generateBrief, generatePageBrief, formatBriefAsText, HEADINGS } = require('../lib/brief');
const { SAMPLE_ISSUE } = require('../lib/sample');

let Resolver;
let api;
let route;
try {
  Resolver = require('@forge/resolver').default;
} catch (_) {
  Resolver = null;
}
try {
  const forgeApi = require('@forge/api');
  api = forgeApi.default || forgeApi.api;
  route = forgeApi.route;
} catch (_) {
  api = null;
  route = null;
}

/** Build a minimal ADF doc from plain-text brief lines. */
function briefToAdf(brief, lang) {
  const text = formatBriefAsText(brief, lang);
  const content = text.split('\n\n').map((block) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: block }],
  }));
  return { version: 1, type: 'doc', content };
}

async function fetchIssue(issueKey) {
  if (!api || !route || !issueKey) throw new Error('Forge API unavailable');
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment`);
  if (!res.ok) throw new Error(`Jira API ${res.status}`);
  const data = await res.json();
  const fields = data.fields || {};
  const comments = ((fields.comment && fields.comment.comments) || []).map((c) => ({
    author: (c.author && c.author.displayName) || 'unknown',
    body: c.body, // ADF — brief.js toText() walks it
  }));
  return { key: data.key, summary: fields.summary || '', description: fields.description || '', comments };
}

async function getBriefHandler(req) {
  const issueKey =
    req && req.context && req.context.extension && req.context.extension.issue
      ? req.context.extension.issue.key
      : null;
  try {
    const issue = await fetchIssue(issueKey);
    return { brief: generateBrief(issue), source: 'jira', issueKey: issue.key };
  } catch (_) {
    // Local demo / no Forge context: fall back to bundled sample data.
    return { brief: generateBrief(SAMPLE_ISSUE), source: 'sample', issueKey: SAMPLE_ISSUE.key };
  }
}

async function postBriefHandler(req) {
  const payload = (req && req.payload) || {};
  const brief = payload.brief || generateBrief(SAMPLE_ISSUE);
  const lang = payload.lang === 'zh' ? 'zh' : 'en';
  const adf = briefToAdf(brief, lang);
  const issueKey =
    payload.issueKey ||
    (req && req.context && req.context.extension && req.context.extension.issue
      ? req.context.extension.issue.key
      : null);
  try {
    if (!api || !route || !issueKey) throw new Error('Forge API unavailable');
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: adf }),
    });
    if (!res.ok) throw new Error(`Jira API ${res.status}`);
    return { posted: true, issueKey };
  } catch (err) {
    // Guarded: formatting always works; posting needs a deployed app + site.
    return { posted: false, reason: String(err && err.message ? err.message : err), adf };
  }
}

async function fetchPage(pageId) {
  if (!api || !route || !pageId) throw new Error('Forge API unavailable');
  // ADF first: the macro is an extension node there and brief.js skips it
  // wholesale. Storage XHTML carries the macro placeholder as plain text,
  // which polluted the brief, so it is only a fallback.
  const res = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
  if (!res.ok) throw new Error(`Confluence API ${res.status}`);
  const data = await res.json();
  const adfValue =
    data.body && data.body.atlas_doc_format && data.body.atlas_doc_format.value;
  if (adfValue) return { id: data.id, title: data.title || '', bodyAdf: adfValue };
  const storageRes = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  if (!storageRes.ok) throw new Error(`Confluence API ${storageRes.status}`);
  const storageData = await storageRes.json();
  const body = (storageData.body && storageData.body.storage && storageData.body.storage.value) || '';
  return { id: storageData.id, title: storageData.title || '', body };
}

async function getPageBriefHandler(req) {
  const ext = req && req.context && req.context.extension;
  const pageId = ext && ext.content ? ext.content.id : null;
  try {
    const page = await fetchPage(pageId);
    return { brief: generatePageBrief(page), source: 'confluence', pageId: page.id };
  } catch (_) {
    // Local demo / no Forge context: fall back to bundled sample data.
    return { brief: generateBrief(SAMPLE_ISSUE), source: 'sample', pageId: null };
  }
}

let handler;
if (Resolver) {
  const resolver = new Resolver();
  resolver.define('getBrief', getBriefHandler);
  resolver.define('postBrief', postBriefHandler);
  resolver.define('getPageBrief', getPageBriefHandler);
  handler = resolver.getDefinitions();
} else {
  // Allows plain `node --check` / local require without @forge/resolver installed.
  handler = { getBrief: getBriefHandler, postBrief: postBriefHandler, getPageBrief: getPageBriefHandler };
}

module.exports = { handler, getBriefHandler, postBriefHandler, getPageBriefHandler, briefToAdf, HEADINGS };
