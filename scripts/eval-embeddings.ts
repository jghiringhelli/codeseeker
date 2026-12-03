/**
 * Real-embedding retrieval eval.
 *
 * The synthetic benchmark (tests/benchmarks/search-accuracy.benchmark.ts) gives documents
 * hand-made vectors, so it cannot say anything about an embedding model. This script does:
 * documents AND queries both go through the model under test, and lexical (BM25), vector
 * and hybrid (reciprocal-rank fusion) retrieval are scored separately on the same ground
 * truth. The question it answers is "does the embedding add anything over lexical
 * search, and does a different model add more?"
 *
 *   npx tsx scripts/eval-embeddings.ts [model ...] [--dtype q8|fp32] [--max-chars 4000]
 *
 * Default model is the one the product ships (Xenova/all-MiniLM-L6-v2, q8). Results are
 * also written to reports/embedding-eval/<model>.json.
 *
 * Caveat: the corpora are small (8 JS files; 3 languages x a few files) and the queries
 * were written to be answerable lexically. Treat differences smaller than ~0.1 MRR as
 * noise, and grow the corpus before drawing conclusions about fine-tuning.
 */

import * as fs from 'fs';
import * as path from 'path';
import { AstChunker } from '../src/cli/services/search/ast-chunker';
import { GROUND_TRUTH, MULTILANG_GT, GroundTruth } from '../tests/benchmarks/ground-truth';
import { PARAPHRASE_GT, PARAPHRASE_MULTILANG_GT } from '../tests/benchmarks/paraphrase-ground-truth';

interface Corpus {
  name: string;
  dir: string;
  exts: string[];
  gt: GroundTruth[];
  /** When set, supplies documents and queries itself instead of reading `dir`. */
  build?: () => { names: string[]; texts: string[]; gt: GroundTruth[] };
}

const ROOT = path.join(__dirname, '..');
const CORPORA: Corpus[] = [
  {
    name: 'contractmaster-js',
    dir: path.join(ROOT, 'tests/fixtures/ContractMaster-Test-Original/server'),
    exts: ['.js'],
    gt: GROUND_TRUTH,
  },
  {
    name: 'multilang',
    dir: path.join(ROOT, 'tests/fixtures/MultiLang'),
    exts: ['.ts', '.py', '.go'],
    gt: MULTILANG_GT,
  },
  {
    name: 'contractmaster-js / paraphrase',
    dir: path.join(ROOT, 'tests/fixtures/ContractMaster-Test-Original/server'),
    exts: ['.js'],
    gt: PARAPHRASE_GT,
  },
  {
    name: 'multilang / paraphrase',
    dir: path.join(ROOT, 'tests/fixtures/MultiLang'),
    exts: ['.ts', '.py', '.go'],
    gt: PARAPHRASE_MULTILANG_GT,
  },
];

const SELF_CORPUS: Corpus = { name: 'self (src/, header comments)', dir: '', exts: [], gt: [], build: buildSelfCorpus };

// ── self-corpus: this repository, queries derived from its own JSDoc ───────────────────
//
// Hundreds of queries with automatic ground truth and no author bias — the docstring-to-code
// task that embedding models for code are trained on (and that a fine-tune would target).
// Every JSDoc block is REMOVED from the documents; up to MAX_PER_FILE of them per file
// become queries (first sentences, markup stripped) whose answer is the file they came from.
// Caveats: identifiers in the remaining code can still leak into the match, and
// near-duplicate files (two storage backends, say) make some queries ambiguous. Both depress
// every method equally, so compare methods with each other and read absolute numbers lightly.

const MAX_PER_FILE = 3;

function buildSelfCorpus() {
  const dir = path.join(ROOT, 'src');
  const files = walk(dir, ['.ts']).filter(f => !f.endsWith('.d.ts'));
  const names: string[] = [];
  const texts: string[] = [];
  const gt: GroundTruth[] = [];
  const BLOCK = /\/\*\*([\s\S]*?)\*\//g;
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf-8').replace(/\r\n/g, '\n');
    const rel = path.relative(dir, f).split(path.sep).join('/');
    const queries: string[] = [];
    for (const m of raw.matchAll(BLOCK)) {
      const prose = m[1]
        .split('\n')
        .map(l => l.replace(/^\s*\*\s?/, '').trim())
        .filter(l => l && !l.startsWith('@') && !l.startsWith('```'))
        .join(' ');
      const sentences = prose.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [];
      const q = sentences.slice(0, 2).join(' ').trim();
      if (q.split(/\s+/).length >= 8) queries.push(q);
    }
    const body = raw.replace(BLOCK, '');
    if (body.trim().length < 200) continue; // too small to retrieve meaningfully
    names.push(rel);
    texts.push(body);
    queries.slice(0, MAX_PER_FILE).forEach((q, i) =>
      gt.push({ id: `${rel}#${i}`, query: q, relevant: [rel], description: 'jsdoc' })
    );
  }
  return { names, texts, gt };
}

function walk(dir: string, exts: string[], out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') walk(p, exts, out);
    } else if (exts.includes(path.extname(e.name))) out.push(p);
  }
  return out;
}

// ── lexical ─────────────────────────────────────────────────────────────────

function tokenize(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 1);
}

function bm25(docs: string[][], query: string[], k1 = 1.5, b = 0.75): number[] {
  const N = docs.length;
  const avgdl = docs.reduce((s, d) => s + d.length, 0) / N;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  return docs.map(d => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const q of new Set(query)) {
      const f = tf.get(q) ?? 0;
      if (!f) continue;
      const n = df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgdl));
    }
    return score;
  });
}

// ── ranking + metrics ───────────────────────────────────────────────────────

const rankOf = (scores: number[]): number[] =>
  scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]).map(x => x[1]);

function rrf(rankings: number[][], weights: number[] = [], k = 60): number[] {
  const n = rankings[0].length;
  const fused = new Array(n).fill(0);
  rankings.forEach((r, ri) =>
    r.forEach((doc, pos) => (fused[doc] += (weights[ri] ?? 1) / (k + pos + 1)))
  );
  return fused;
}

/** Min-max normalise so that scores from different retrievers share a scale. */
function minmax(xs: number[]): number[] {
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return hi > lo ? xs.map(x => (x - lo) / (hi - lo)) : xs.map(() => 0);
}

/**
 * Score fusion as it would run in production: each retriever only returns its top `topN`
 * candidates (documents it did not return score 0), lexical scores are scaled by the best
 * lexical score, vector scores are min-max scaled over the returned candidates.
 */
function scoreFusionTopN(lex: number[], vec: number[], vecWeight: number, topN: number): number[] {
  const top = (xs: number[]) => new Set(rankOf(xs).slice(0, topN));
  const lt = top(lex), vt = top(vec);
  const lmax = Math.max(...lex, 1e-9);
  const vs = [...vt].map(i => vec[i]);
  const vlo = Math.min(...vs), vhi = Math.max(...vs);
  return lex.map((_, i) => {
    const l = lt.has(i) && lex[i] > 0 ? lex[i] / lmax : 0;
    const v = vt.has(i) ? (vhi > vlo ? (vec[i] - vlo) / (vhi - vlo) : 1) : 0;
    return (1 - vecWeight) * l + vecWeight * v;
  });
}

/**
 * Score fusion: unlike RRF it keeps the *magnitude* of each retriever's evidence, so a
 * lexical retriever that matched nothing useful (flat scores) contributes nothing.
 */
function scoreFusion(lex: number[], vec: number[], vecWeight: number): number[] {
  const l = minmax(lex), v = minmax(vec);
  return l.map((x, i) => (1 - vecWeight) * x + vecWeight * v[i]);
}

interface Metrics { mrr: number; p1: number; recall5: number; mrrCi: number }

function score(ranked: string[], relevant: string[]): Metrics {
  const rel = new Set(relevant);
  const first = ranked.findIndex(f => rel.has(f));
  const top5 = ranked.slice(0, 5);
  return {
    mrr: first < 0 ? 0 : 1 / (first + 1),
    p1: rel.has(ranked[0]) ? 1 : 0,
    recall5: top5.filter(f => rel.has(f)).length / rel.size,
    mrrCi: 0,
  };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Half-width of a 95% bootstrap confidence interval for the mean (seeded, reproducible). */
function bootstrapCi(xs: number[], iters = 1000): number {
  if (xs.length < 2) return 0;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const means: number[] = [];
  for (let i = 0; i < iters; i++) {
    let sum = 0;
    for (let j = 0; j < xs.length; j++) sum += xs[Math.floor(rnd() * xs.length)];
    means.push(sum / xs.length);
  }
  means.sort((a, b) => a - b);
  return (means[Math.floor(iters * 0.975)] - means[Math.floor(iters * 0.025)]) / 2;
}

// ── embedding ───────────────────────────────────────────────────────────────

async function makeEmbedder(model: string, dtype: string) {
  const { pipeline } = require('@huggingface/transformers');
  const extractor = await pipeline('feature-extraction', model, { dtype });
  return async (text: string): Promise<number[]> => {
    const out = await extractor(text, { pooling: 'mean', normalize: true });
    return Array.from(out.data as Float32Array);
  };
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

// ── main ────────────────────────────────────────────────────────────────────

async function evalModel(
  model: string, dtype: string, maxChars: number, corpora: Corpus[], granularity: 'chunk' | 'file'
) {
  const embed = await makeEmbedder(model, dtype);
  const result: Record<string, Record<string, Metrics>> = {};
  let dim = 0;

  for (const corpus of corpora) {
    let names: string[], texts: string[], gts: GroundTruth[];
    if (corpus.build) {
      ({ names, texts, gt: gts } = corpus.build());
    } else {
      const files = walk(corpus.dir, corpus.exts);
      names = files.map(f => path.basename(f));
      texts = files.map(f => fs.readFileSync(f, 'utf-8'));
      gts = corpus.gt;
    }
    const files = names;
    // Retrieval units. Production indexes AST chunks, not whole files, so by default the
    // unit is a chunk and a file ranks by its best chunk. `file` granularity (truncated to
    // maxChars for the embedder, whole file for BM25) is kept to compare with older runs.
    const unitText: string[] = [];
    const unitFile: number[] = [];
    if (granularity === 'chunk') {
      const chunker = new AstChunker();
      texts.forEach((t, fi) => {
        for (const c of chunker.chunk(t, path.extname(names[fi]))) {
          unitText.push(c.content);
          unitFile.push(fi);
        }
      });
    } else {
      texts.forEach((t, fi) => { unitText.push(t); unitFile.push(fi); });
    }
    const lexDocs = unitText.map(tokenize);
    const docVecs: number[][] = [];
    for (const t of unitText) docVecs.push(await embed(t.slice(0, maxChars)));
    dim = docVecs[0].length;

    const perMode: Record<string, Metrics[]> = {
      lexical: [], vector: [], 'rrf 50/50 (current)': [], 'rrf vec .7': [], 'score vec .5': [], 'score vec .7': [], 'score top20 .5': [], 'score top20 .4': [],
    };
    for (const gt of gts) {
      const lexScores = bm25(lexDocs, tokenize(gt.query));
      const lexRank = rankOf(lexScores);
      const q = await embed(gt.query);
      const vecScores = docVecs.map(d => dot(q, d));
      const vecRank = rankOf(vecScores);
      // Unit ranking -> file ranking: a file appears at the position of its best unit.
      const toNames = (r: number[]) => [...new Set(r.map(i => names[unitFile[i]]))];
      const put = (mode: string, ranking: number[]) =>
        perMode[mode].push(score(toNames(ranking), gt.relevant));
      put('lexical', lexRank);
      put('vector', vecRank);
      put('rrf 50/50 (current)', rankOf(rrf([lexRank, vecRank], [0.5, 0.5])));
      put('rrf vec .7', rankOf(rrf([lexRank, vecRank], [0.3, 0.7])));
      put('score vec .5', rankOf(scoreFusion(lexScores, vecScores, 0.5)));
      put('score vec .7', rankOf(scoreFusion(lexScores, vecScores, 0.7)));
      put('score top20 .5', rankOf(scoreFusionTopN(lexScores, vecScores, 0.5, 20)));
      put('score top20 .4', rankOf(scoreFusionTopN(lexScores, vecScores, 0.4, 20)));
    }
    result[corpus.name] = {};
    for (const [mode, ms] of Object.entries(perMode)) {
      result[corpus.name][mode] = {
        mrr: mean(ms.map(m => m.mrr)),
        p1: mean(ms.map(m => m.p1)),
        recall5: mean(ms.map(m => m.recall5)),
        mrrCi: bootstrapCi(ms.map(m => m.mrr)),
      };
    }
    result[corpus.name]._n = { mrr: gts.length, p1: unitText.length, recall5: 0, mrrCi: 0 };
  }
  return { model, dtype, dim, result };
}

function print(r: Awaited<ReturnType<typeof evalModel>>) {
  console.log(`\n${r.model}  (dtype=${r.dtype}, dim=${r.dim})`);
  for (const [corpus, modes] of Object.entries(r.result)) {
    const n = modes._n;
    console.log(`  ${corpus}  [${n.mrr} queries, ${n.p1} units]`);
    for (const mode of Object.keys(modes).filter(m => m !== '_n')) {
      const m = modes[mode];
      console.log(
        `    ${mode.padEnd(20)} MRR ${m.mrr.toFixed(3)} ±${m.mrrCi.toFixed(3)}   P@1 ${m.p1.toFixed(3)}   R@5 ${m.recall5.toFixed(3)}`
      );
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name: string, def: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv.splice(i, 2)[1] : def;
  };
  const dtype = opt('--dtype', 'q8');
  const maxChars = parseInt(opt('--max-chars', '4000'), 10);
  const granularity = opt('--granularity', 'chunk') as 'chunk' | 'file';
  const which = opt('--corpus', 'fixtures');
  const corpora = which === 'self' ? [SELF_CORPUS] : which === 'all' ? [...CORPORA, SELF_CORPUS] : CORPORA;
  const models = argv.length ? argv : ['Xenova/all-MiniLM-L6-v2'];

  fs.mkdirSync(path.join(ROOT, 'reports/embedding-eval'), { recursive: true });
  for (const model of models) {
    const r = await evalModel(model, dtype, maxChars, corpora, granularity);
    print(r);
    fs.writeFileSync(
      path.join(ROOT, 'reports/embedding-eval', model.replace(/[\\/]/g, '__') + '.json'),
      JSON.stringify(r, null, 2)
    );
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
