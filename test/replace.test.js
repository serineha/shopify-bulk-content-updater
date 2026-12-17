import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPattern, replaceInHtmlText, planChange, escapeRegExp, previewDiff } from '../src/replace.js';
import { toCsv, csvCell } from '../src/csv.js';
import { createClient } from '../src/shopify.js';

test('escapeRegExp makes special characters literal', () => {
  assert.equal(new RegExp(escapeRegExp('3-5 (days)?')).test('3-5 (days)?'), true);
});

test('replaces Arabic text in text nodes', () => {
  const p = buildPattern({ find: '3-5 أيام' });
  const r = replaceInHtmlText('<p>التوصيل خلال 3-5 أيام عمل</p>', p, '7-10 أيام');
  assert.equal(r.html, '<p>التوصيل خلال 7-10 أيام عمل</p>');
  assert.equal(r.count, 1);
});

test('never touches tags, attributes or URLs', () => {
  const p = buildPattern({ find: 'old' });
  const html = '<a href="/old-page" title="old"><img src="old.png">old text</a>';
  const r = replaceInHtmlText(html, p, 'new');
  assert.equal(r.html, '<a href="/old-page" title="old"><img src="old.png">new text</a>');
  assert.equal(r.count, 1);
});

test('regex mode with capture groups', () => {
  const p = buildPattern({ find: '(\\d+)-(\\d+) working days', regex: true });
  const r = replaceInHtmlText('<li>Ships in 3-5 working days</li>', p, '$1-10 working days');
  assert.equal(r.html, '<li>Ships in 3-10 working days</li>');
});

test('ignore case', () => {
  const p = buildPattern({ find: 'free shipping', ignoreCase: true });
  assert.equal(replaceInHtmlText('FREE SHIPPING!', p, 'Fast delivery').html, 'Fast delivery!');
});

test('planChange returns null when nothing matches', () => {
  const p = buildPattern({ find: 'missing' });
  assert.equal(planChange({ id: '1', handle: 'h', locale: 'en', html: '<p>hello</p>' }, p, 'x'), null);
});

test('planChange counts multiple matches', () => {
  const p = buildPattern({ find: 'a' });
  const plan = planChange({ id: '1', handle: 'h', locale: 'en', html: '<b>a</b> a a' }, p, 'b');
  assert.equal(plan.count, 3);
  assert.equal(plan.after, '<b>b</b> b b');
});

test('empty description is safe', () => {
  const p = buildPattern({ find: 'x' });
  assert.deepEqual(replaceInHtmlText(null, p, 'y'), { html: '', count: 0 });
});

test('buildPattern requires --find', () => {
  assert.throws(() => buildPattern({}), /--find/);
});

test('previewDiff shows the changed part', () => {
  const d = previewDiff('<p>Ships in 3-5 days</p>', '<p>Ships in 7-10 days</p>');
  assert.match(d.before, /3-5/);
  assert.match(d.after, /7-10/);
});

test('CSV escapes quotes, commas and newlines and adds BOM', () => {
  assert.equal(csvCell('a,"b"\nc'), '"a,""b""\nc"');
  const csv = toCsv([{ a: 'x', b: 'مرحبا' }], ['a', 'b']);
  assert.ok(csv.startsWith('﻿a,b\r\nx,مرحبا'));
});

test('client retries on 429 then succeeds', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { status: 429, json: async () => ({}) };
    return { status: 200, json: async () => ({ data: { ok: true } }) };
  };
  const c = createClient({ store: 'demo', token: 't', fetchImpl });
  assert.deepEqual(await c.request('{ ok }'), { ok: true });
  assert.equal(calls, 2);
});
