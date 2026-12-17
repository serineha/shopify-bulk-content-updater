# Shopify Bulk Content Updater

**Safe bulk find & replace in Shopify product descriptions, in every language.** It updates the store's default language and the translations (Arabic, English, French…) through the Admin GraphQL API. Every run is a dry run first, a backup is written before any change, and one command restores it.

![cover](docs/cover.png)

> Real use case: a store had to change *"delivery in 3–5 days"* to *"7–10 working days"* in dozens of products, in Arabic **and** English. Editing by hand takes hours and errors are easy. This tool does it in one minute and shows every change before writing anything.

## Features

- 🌍 **Default language + translations**: uses `translationsRegister` with content digests, so translations stay linked and are not marked outdated.
- 🛡️ **HTML-safe**: replaces inside text nodes only. Tags, links, `src` and attributes are never touched.
- 👀 **Dry run by default**: you see a diff for every product before anything is written.
- 💾 **Automatic backup + `restore`**: every applied run is reversible.
- 🎯 **Filtering** with Shopify search syntax: `--query "tag:school status:active"`.
- 🔤 **Regex mode** with capture groups: `--regex --find "(\d+)-(\d+) days" --to "$1-10 days"`.
- 📊 **CSV export** (UTF-8 BOM, so Arabic shows correctly in Excel).
- ⏱️ **Respects API limits**: cost-based throttling plus retry with backoff on 429/5xx.
- ✅ **Unit tested** with `node:test`, no dependencies.

## Usage

```bash
cp examples/.env.example .env      # custom app token: read/write_products, read/write_translations
export $(cat .env | xargs)

# 1. look before you touch
node src/cli.js export --locale ar --out products.csv

# 2. dry run — prints the diff, changes nothing
node src/cli.js replace --locale ar --find "3-5 أيام" --to "7-10 أيام عمل"

# 3. apply (a backup is written to backups/)
node src/cli.js replace --locale ar --find "3-5 أيام" --to "7-10 أيام عمل" --apply

# undo if needed
node src/cli.js restore --file backups/2026-12-17T10-30-00-000Z.json
```

Example output:

```
● school-bag-classic  [ar]  ×1
  - التوصيل خلال 3-5 أيام إلى جميع المدن
  + التوصيل خلال 7-10 أيام عمل إلى جميع المدن

● lunch-box-kids  [ar]  ×2
  ...
15 products, 17 replacements.
Dry run — nothing changed. Re-run with --apply to write.
```

## Project structure

```
src/
  cli.js       commands: export · replace · restore
  shopify.js   GraphQL client (throttling, retries, pagination, translations)
  replace.js   pure functions: HTML-safe replace, diff preview  ← unit tested
  csv.js       CSV writer
test/          node:test suite (12 tests)
```

```bash
npm test
```

## Tech

Node.js 22 · Shopify Admin GraphQL API · Translations API · ES modules · zero dependencies

---
Made by **Serine**, Shopify & full-stack developer.
