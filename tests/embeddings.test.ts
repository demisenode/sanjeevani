import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";

const moduleLoader = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};
const originalLoad = moduleLoader._load;
moduleLoader._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, parent, isMain);
};

async function loadEmbeddings() {
  return import("../lib/sarvam/embeddings");
}

test("cosineSimilarity handles identical, orthogonal, and mismatched vectors", async () => {
  const { cosineSimilarity } = await loadEmbeddings();
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
  assert.equal(cosineSimilarity([], []), 0);
});

test("rankBySimilarity sorts descending and filters below minScore", async () => {
  const { rankBySimilarity } = await loadEmbeddings();
  const items = ["billing", "discharge", "parking"];
  const vectors = [
    [0.9, 0.1],
    [0.1, 0.9],
    [0, 0],
  ];
  const ranked = rankBySimilarity([1, 0], items, vectors, 5, 0.25);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0]?.item, "billing");
  assert.ok((ranked[0]?.score ?? 0) > 0.9);
});
