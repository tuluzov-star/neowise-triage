import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "./app.mjs";

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => server.close());

async function post(body, status) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, status);
  return response.json();
}

test("Invalid requests are rejected before classification", async () => {
  for (const body of ["", "{", "null", "{}", ...["", " \n ", null, 3, []].map(text => JSON.stringify({ text }))]) {
    assert.deepEqual(await post(body, 400), { status: "invalid_input" });
  }
});

for (const [text, topic] of [["Доставка", "delivery"], ["Цена", "pricing"], ["Привет", "other"]]) {
  test(`Ready: ${topic}`, async () => {
    const result = await post(JSON.stringify({ text }), 200);
    assert.equal(result.status, "ready");
    assert.equal(result.topic, topic);
    assert.ok(result.draft.trim());
  });
}

for (const text of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`Manual review: ${text}`, async () => {
    const start = performance.now();
    const result = await post(JSON.stringify({ text }), 200);
    assert.deepEqual(result, { status: "manual_review", topic: null, draft: null });
    // Allow scheduling overhead, but never wait for the full 1200 ms mock delay.
    if (text === "[timeout]") assert.ok(performance.now() - start < 900);
  });
}
