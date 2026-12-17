/**
 * Tiny Shopify Admin GraphQL client with cost-based throttling.
 * Shopify returns `extensions.cost.throttleStatus`; we wait when the bucket
 * runs low instead of hammering the API and getting 429s.
 */
export function createClient({ store, token, apiVersion = '2025-01', fetchImpl = fetch }) {
  if (!store || !token) throw new Error('SHOPIFY_STORE and SHOPIFY_TOKEN are required');
  const endpoint = `https://${store.replace(/\.myshopify\.com$/, '')}.myshopify.com/admin/api/${apiVersion}/graphql.json`;

  async function request(query, variables = {}, attempt = 0) {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429 || res.status >= 500) {
      if (attempt >= 5) throw new Error(`Shopify HTTP ${res.status} after retries`);
      await sleep(1000 * 2 ** attempt);
      return request(query, variables, attempt + 1);
    }
    const json = await res.json();
    if (json.errors?.some(e => e.extensions?.code === 'THROTTLED')) {
      await sleep(2000);
      return request(query, variables, attempt + 1);
    }
    if (json.errors) throw new Error(json.errors.map(e => e.message).join('; '));

    const t = json.extensions?.cost?.throttleStatus;
    if (t && t.currentlyAvailable < 200) {
      const missing = 200 - t.currentlyAvailable;
      await sleep(Math.ceil((missing / t.restoreRate) * 1000));
    }
    return json.data;
  }

  return { request };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Async generator over every product (cursor pagination). */
export async function* allProducts(client, { query = '' } = {}) {
  let after = null;
  do {
    const data = await client.request(
      `#graphql
      query Products($after: String, $query: String) {
        products(first: 50, after: $after, query: $query) {
          pageInfo { hasNextPage endCursor }
          nodes { id handle title status descriptionHtml }
        }
      }`,
      { after, query: query || null },
    );
    yield* data.products.nodes;
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (after);
}

/** Translatable content (with digests) + existing translation for one locale. */
export async function getTranslation(client, id, locale) {
  const data = await client.request(
    `#graphql
    query T($id: ID!, $locale: String!) {
      translatableResource(resourceId: $id) {
        translatableContent { key value digest }
        translations(locale: $locale) { key value outdated }
      }
    }`,
    { id, locale },
  );
  const r = data.translatableResource;
  const body = r.translatableContent.find(c => c.key === 'body_html');
  const tr = r.translations.find(t => t.key === 'body_html');
  return { digest: body?.digest, value: tr?.value ?? null, outdated: tr?.outdated ?? false };
}

export async function updateDefaultDescription(client, id, html) {
  const data = await client.request(
    `#graphql
    mutation U($product: ProductUpdateInput!) {
      productUpdate(product: $product) { userErrors { field message } }
    }`,
    { product: { id, descriptionHtml: html } },
  );
  const errs = data.productUpdate.userErrors;
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '));
}

export async function registerTranslation(client, id, locale, digest, html) {
  const data = await client.request(
    `#graphql
    mutation R($id: ID!, $t: [TranslationInput!]!) {
      translationsRegister(resourceId: $id, translations: $t) { userErrors { field message } }
    }`,
    { id, t: [{ locale, key: 'body_html', value: html, translatableContentDigest: digest }] },
  );
  const errs = data.translationsRegister.userErrors;
  if (errs.length) throw new Error(errs.map(e => e.message).join('; '));
}
