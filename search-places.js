#!/usr/bin/env node
/**
 * Enriquecimiento por Google Maps.
 * Uso: node search-places.js <input.json> <output.json>
 * input: [{ id, queries: ["texto de búsqueda", ...] }]
 * output: [{ id, query, place, candidates }] — ficha por cada query; `place` prioriza la que tenga web.
 * Es reanudable: salta los ids que ya estén en output.
 */
const fs = require('fs');
const PlaceSearch = require('./src/placeSearch');

const DELAY_MS = 2500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadJson(path, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

async function lookup(searcher, query) {
  const urls = await searcher.searchPlaceUrls(query, { maxResults: 1, maxScrolls: 0 });
  if (!urls.length) return null;
  return searcher.getPlaceDetails(urls[0]);
}

async function main() {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error('Uso: node search-places.js <input.json> <output.json>');
    process.exit(1);
  }
  const items = loadJson(inputPath, null);
  if (!Array.isArray(items)) throw new Error(`Entrada inválida: ${inputPath}`);
  const done = loadJson(outputPath, []);
  const doneIds = new Set(done.map((d) => d.id));

  const searcher = new PlaceSearch({ headless: 'new' });
  await searcher.initialize();
  try {
    for (const item of items.filter((i) => !doneIds.has(i.id))) {
      const found = [];
      for (const query of item.queries) {
        try {
          const place = await lookup(searcher, query);
          if (place) found.push({ query, place });
        } catch (err) {
          console.error(`  ✗ ${query}: ${err.message}`);
        }
        await sleep(DELAY_MS);
      }
      const best = found.find((f) => f.place.web) || found[0] || { query: null, place: null };
      const record = { id: item.id, ...best, candidates: found };
      done.push(record);
      fs.writeFileSync(outputPath, JSON.stringify(done, null, 1));
      console.log(`✓ ${item.id} → ${best.place?.nombre || '—'} | ${best.place?.telefono || ''} | ${best.place?.web || ''}`);
    }
  } finally {
    await searcher.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
