'use strict';

/**
 * Bilingual Brief — pure, dependency-free brief generator.
 *
 * Input:  issue { summary, description, comments: [{ author, body }] }
 * Output: { summary, decisions[], blockers[], nextActions[], lang }
 *         lang is 'en' | 'zh' | 'mixed', detected from the text.
 */

const HEADINGS = {
  en: {
    summary: 'Summary',
    decisions: 'Decisions',
    blockers: 'Blockers',
    nextActions: 'Next Actions',
    postAsComment: 'Post as comment',
    toggle: '中文',
    empty: 'No items found yet.',
  },
  zh: {
    summary: '摘要',
    decisions: '已定事项',
    blockers: '卡点',
    nextActions: '下一步',
    postAsComment: '发为评论',
    toggle: 'English',
    empty: '暂无内容。',
  },
};

const DECISION_PATTERNS = [
  /\b(decided|decision|agreed|agree|confirmed|confirm|approved|approve|resolved|chosen|go with|we will use|final call)\b/i,
  /(决定|确认|采用|同意|定了|通过|决议|敲定)/,
];

const BLOCKER_PATTERNS = [
  /\b(blocked|blocker|waiting|waiting on|stuck|pending|dependency|depends on|cannot proceed|can't proceed|on hold|risk)\b/i,
  /(阻塞|卡住|卡在|等待|依赖|无法推进|暂缓|风险|等.*确认|等.*回复)/,
];

const ACTION_PATTERNS = [
  /\b(todo|to do|next step|next steps|action item|action:|follow[- ]?up|assigned to|owner:|will do|please handle)\b/i,
  /(下一步|待办|负责|跟进|安排|需要.*完成|请.*处理)/,
];

// ADF nodes that embed apps/macros: their attrs (extensionKey, localId,
// parameters) and any fallback content are metadata, never page prose.
const ADF_EXTENSION_TYPES = new Set(['extension', 'bodiedExtension', 'inlineExtension']);
const ADF_BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock',
  'tableCell', 'tableHeader', 'panel', 'expand', 'nestedExpand',
]);

/**
 * Extract prose text from an ADF document (object or JSON string).
 * Only text nodes in body content are collected; extension nodes are
 * skipped wholesale, so macro metadata cannot leak into the brief.
 */
function adfToText(value) {
  let doc = value;
  if (typeof value === 'string') {
    try {
      doc = JSON.parse(value);
    } catch (_) {
      return '';
    }
  }
  if (!doc || typeof doc !== 'object') return '';
  const parts = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (ADF_EXTENSION_TYPES.has(node.type)) return;
    if (node.attrs && typeof node.attrs.extensionKey === 'string') return;
    if (node.type === 'text' && typeof node.text === 'string') parts.push(node.text);
    else if (node.type === 'hardBreak') parts.push('\n');
    else if ((node.type === 'mention' || node.type === 'status') && node.attrs && node.attrs.text) {
      parts.push(node.attrs.text);
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
    if (ADF_BLOCK_TYPES.has(node.type)) parts.push('\n');
  };
  walk(doc);
  return parts
    .join(' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function toText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  // Jira ADF (Atlassian Document Format) — walk and collect text nodes.
  if (typeof value === 'object') return adfToText(value);
  return String(value);
}

/**
 * Remove Confluence macro metadata from storage-format XHTML.
 *
 * A published Forge macro is stored as an ac:structured-macro whose
 * ac:parameter children carry extension ids (ari:cloud:ecosystem::extension/…),
 * the macro key and page id as plain text. Generic tag stripping would keep
 * that text and pollute the brief, so drop:
 *  - whole Forge/extension structured-macro blocks (they hold no body text),
 *  - every ac:parameter / ac:placeholder block (macro config, not prose;
 *    other macros keep their ac:rich-text-body content),
 *  - any stray ari:cloud:… token left behind.
 */
function stripMacroMetadata(html) {
  return String(html || '')
    .replace(
      /<ac:structured-macro\b[^>]*\bac:name="[^"]*(?:forge|extension)[^"]*"[^>]*>[\s\S]*?<\/ac:structured-macro>/gi,
      ' '
    )
    .replace(/<ac:(?:parameter|placeholder)\b[^>]*>[\s\S]*?<\/ac:(?:parameter|placeholder)>/gi, ' ')
    .replace(/<ac:(?:parameter|placeholder|structured-macro)\b[^>]*\/>/gi, ' ')
    .replace(/\bari:cloud:[^\s<"]+/gi, ' ')
    // Fallback only (ADF is the primary route): on real pages the macro
    // placeholder also appears as plain text in the storage body, e.g.
    // "<uuid>/<uuid>/static/<macro-key> com.atlassian.ecosystem <uuid>
    //  Bilingual Brief (Development) extension DEVELOPMENT native macro
    //  <pageId> page 1 MFS <id> 712020:<uuid> … default <uuid>".
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\/[0-9a-f]{8}-[0-9a-f-]{27,}\/static\/[^\s<"]+/gi, ' ')
    .replace(/\bcom\.atlassian\.ecosystem\b/gi, ' ')
    .replace(/\b(?:[A-Z][A-Za-z]+ ){0,3}\(Development\)\s+extension\s+DEVELOPMENT\s+native\s+macro\b/g, ' ')
    .replace(/\bextension\s+DEVELOPMENT\s+native\s+macro\b/gi, ' ')
    .replace(/\bpage\s+\d+\s+MFS\s+\d+\b/gi, ' ')
    .replace(/\b\d{6}:[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, ' ')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ' ');
}

/** Strip Confluence storage-format XHTML down to readable plain text. */
function stripHtml(html) {
  return stripMacroMetadata(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Brief for a Confluence page: title + body (+ optional comments).
 * Preferred body is ADF (page.bodyAdf, object or JSON string) — extension
 * nodes are skipped wholesale. Storage-format XHTML (page.body) is the
 * fallback, with macro-metadata filtering in stripHtml.
 */
function generatePageBrief(page) {
  const safe = page && typeof page === 'object' ? page : {};
  const adfText = safe.bodyAdf ? adfToText(safe.bodyAdf) : '';
  const description = adfText || stripHtml(typeof safe.body === 'string' ? safe.body : '');
  return generateBrief({
    summary: safe.title || '',
    description,
    comments: Array.isArray(safe.comments) ? safe.comments : [],
  });
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?。！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function detectLang(text) {
  const s = String(text || '');
  const cjk = (s.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (cjk === 0 && latin === 0) return 'en';
  if (cjk > 0 && latin > 0) {
    const ratio = Math.min(cjk, latin) / Math.max(cjk, latin);
    if (ratio >= 0.15) return 'mixed';
  }
  return cjk > latin ? 'zh' : 'en';
}

function matchesAny(sentence, patterns) {
  return patterns.some((p) => p.test(sentence));
}

function unique(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function generateBrief(issue) {
  const safe = issue && typeof issue === 'object' ? issue : {};
  const title = toText(safe.summary).trim();
  const description = toText(safe.description).trim();
  const comments = Array.isArray(safe.comments) ? safe.comments : [];

  const commentTexts = comments.map((c) => toText(c && c.body).trim()).filter(Boolean);
  const allText = [title, description, ...commentTexts].join('\n');
  const lang = detectLang(allText);

  const sentences = [
    ...splitSentences(description),
    ...commentTexts.flatMap((t) => splitSentences(t)),
  ];

  const blockers = unique(sentences.filter((s) => matchesAny(s, BLOCKER_PATTERNS)));
  // Blocker sentences often mention approvals ("waiting on legal to approve", "等法务确认") —
  // those are blockers, not decisions, so exclude them from decisions.
  const decisions = unique(
    sentences.filter((s) => matchesAny(s, DECISION_PATTERNS) && !matchesAny(s, BLOCKER_PATTERNS))
  );
  const nextActions = unique(sentences.filter((s) => matchesAny(s, ACTION_PATTERNS)));

  let summary = '';
  const descSentences = splitSentences(description);
  if (descSentences.length > 0) {
    const picked = descSentences.slice(0, 2);
    // Bilingual description whose first sentences are single-language
    // (e.g. two EN sentences, then ZH): append the first sentence in the
    // other language so Summary represents both halves.
    const hasCjk = (s) => /[\u4e00-\u9fff\u3400-\u4dbf]/.test(s);
    const hasLatin = (s) => /[A-Za-z]/.test(s);
    if (!picked.some(hasCjk)) {
      const zh = descSentences.find(hasCjk);
      if (zh) picked.push(zh);
    } else if (!picked.some(hasLatin)) {
      const en = descSentences.find((s) => hasLatin(s) && !hasCjk(s));
      if (en) picked.push(en);
    }
    summary = picked.join(' ');
  } else if (title) {
    summary = title;
  } else if (commentTexts.length > 0) {
    summary = splitSentences(commentTexts[0]).slice(0, 2).join(' ');
  }

  return { summary, decisions, blockers, nextActions, lang };
}

function formatBriefAsText(brief, langOverride) {
  const b = brief && typeof brief === 'object' ? brief : generateBrief(null);
  const lang = langOverride === 'zh' || langOverride === 'en' ? langOverride : b.lang === 'zh' ? 'zh' : 'en';
  const h = HEADINGS[lang];
  const section = (heading, items) =>
    `${heading}:\n${items && items.length ? items.map((i) => `- ${i}`).join('\n') : `- ${h.empty}`}`;
  return [
    `${h.summary}: ${b.summary || h.empty}`,
    section(h.decisions, b.decisions),
    section(h.blockers, b.blockers),
    section(h.nextActions, b.nextActions),
  ].join('\n\n');
}

module.exports = { generateBrief, generatePageBrief, stripHtml, adfToText, detectLang, formatBriefAsText, HEADINGS, splitSentences, toText };
