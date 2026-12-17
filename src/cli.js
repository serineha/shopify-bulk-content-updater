#!/usr/bin/env node
/**
 * shopify-bulk — bulk find & replace in product descriptions, every language.
 *
 *   shopify-bulk export  --out products.csv [--locale ar]
 *   shopify-bulk replace --find "3-5 أيام" --to "7-10 أيام" --locale ar [--apply]
 *
 * `replace` is a DRY RUN unless --apply is given. Every applied change is
 * backed up first to backups/<timestamp>.json so it can be restored.
 */
import { parseArgs } from 'node:util';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import {
  createClient, allProducts, getTranslation, updateDefaultDescription, registerTranslation,
} from './shopify.js';
import { buildPattern, planChange, previewDiff } from './replace.js';
import { toCsv } from './csv.js';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    find: { type: 'string' },
    to: { type: 'string', default: '' },
    locale: { type: 'string' },          // omit = store default language
    query: { type: 'string', default: '' }, // Shopify search syntax, e.g. "tag:school"
    regex: { type: 'boolean', default: false },
    'ignore-case': { type: 'boolean', default: false },
    apply: { type: 'boolean', default: false },
    out: { type: 'string', default: 'products.csv' },
    file: { type: 'string' },
  },
});

const cmd = positionals[0];
const client = () => createClient({
  store: process.env.SHOPIFY_STORE,
  token: process.env.SHOPIFY_TOKEN,
  apiVersion: process.env.SHOPIFY_API_VERSION,
});

async function exportCmd() {
  const c = client();
  const rows = [];
  for await (const p of allProducts(c, { query: o.query })) {
    const row = { id: p.id, handle: p.handle, title: p.title, status: p.status, description: p.descriptionHtml };
    if (o.locale) {
      const t = await getTranslation(c, p.id, o.locale);
      row[`description_${o.locale}`] = t.value ?? '';
      row.translation_outdated = t.outdated;
    }
    rows.push(row);
  }
  const cols = ['id', 'handle', 'title', 'status', 'description',
    ...(o.locale ? [`description_${o.locale}`, 'translation_outdated'] : [])];
  await writeFile(o.out, toCsv(rows, cols));
  console.log(`Exported ${rows.length} products → ${o.out}`);
}

async function replaceCmd() {
  const pattern = buildPattern({ find: o.find, regex: o.regex, ignoreCase: o['ignore-case'] });
  const c = client();
  const plans = [];

  for await (const p of allProducts(c, { query: o.query })) {
    let html = p.descriptionHtml, digest;
    if (o.locale) {
      const t = await getTranslation(c, p.id, o.locale);
      if (!t.value) continue;            // nothing translated yet for this product
      html = t.value; digest = t.digest;
    }
    const plan = planChange({ id: p.id, handle: p.handle, locale: o.locale ?? 'default', html }, pattern, o.to);
    if (plan) plans.push({ ...plan, digest });
  }

  if (!plans.length) { console.log('No matches.'); return; }

  for (const pl of plans) {
    const d = previewDiff(pl.before, pl.after);
    console.log(`\n● ${pl.handle}  [${pl.locale}]  ×${pl.count}`);
    console.log(`  - ${d.before}`);
    console.log(`  + ${d.after}`);
  }
  const total = plans.reduce((n, p) => n + p.count, 0);
  console.log(`\n${plans.length} products, ${total} replacements.`);

  if (!o.apply) { console.log('Dry run — nothing changed. Re-run with --apply to write.'); return; }

  await mkdir('backups', { recursive: true });
  const backup = `backups/${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  await writeFile(backup, JSON.stringify(plans.map(({ id, handle, locale, before }) => ({ id, handle, locale, before })), null, 2));
  console.log(`Backup written → ${backup}`);

  let ok = 0;
  for (const pl of plans) {
    try {
      if (o.locale) await registerTranslation(c, pl.id, o.locale, pl.digest, pl.after);
      else await updateDefaultDescription(c, pl.id, pl.after);
      ok++;
    } catch (e) {
      console.error(`✗ ${pl.handle}: ${e.message}`);
    }
  }
  console.log(`✓ Updated ${ok}/${plans.length}.`);
}

async function restoreCmd() {
  if (!o.file) throw new Error('--file backups/<name>.json is required');
  const c = client();
  const items = JSON.parse(await readFile(o.file, 'utf8'));
  for (const it of items) {
    if (it.locale === 'default') await updateDefaultDescription(c, it.id, it.before);
    else {
      const t = await getTranslation(c, it.id, it.locale);
      await registerTranslation(c, it.id, it.locale, t.digest, it.before);
    }
    console.log(`restored ${it.handle} [${it.locale}]`);
  }
}

const commands = { export: exportCmd, replace: replaceCmd, restore: restoreCmd };
if (!commands[cmd]) {
  console.log('Usage: shopify-bulk <export|replace|restore> [options]\nSee README.md');
  process.exit(cmd ? 1 : 0);
}
commands[cmd]().catch(e => { console.error('Error:', e.message); process.exit(1); });
