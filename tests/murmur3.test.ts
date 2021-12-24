import { test } from "uvu";
import * as assert from "uvu/assert";
import {
  computeBucket,
  murmurhash3_x86_32,
  selectWeightedVariant
} from "../src/sdk/murmur3";

test("murmurhash3_x86_32 matches reference vectors", () => {
  assert.is(murmurhash3_x86_32("", 0), 0);
  assert.is(murmurhash3_x86_32("hello", 0), 0x248bfa47);
  assert.is(murmurhash3_x86_32("hello", 1), 0xbb4abcad);
  assert.is(
    murmurhash3_x86_32("The quick brown fox jumps over the lazy dog", 0),
    0x2e4ff723
  );
});

test("computeBucket maps arbitrary keys into 0..9999 basis points deterministically", () => {
  const b1 = computeBucket("checkout-one-click", "salt-a", "user_42");
  const b2 = computeBucket("checkout-one-click", "salt-a", "user_42");
  const b3 = computeBucket("checkout-one-click", "salt-b", "user_42");
  assert.is(b1, b2);
  assert.ok(b1 >= 0 && b1 <= 9999);
  assert.is.not(b1, b3);
});

test("computeBucket produces uniform chi-square distribution across 10,000 subjects", () => {
  const deciles = new Array<number>(10).fill(0);
  const total = 10000;
  for (let i = 0; i < total; i += 1) {
    const bucket = computeBucket("checkout-one-click", "salt-2021-q4", `user_${i}`);
    assert.ok(bucket >= 0 && bucket <= 9999);
    const bin = Math.floor(bucket / 1000);
    deciles[bin] += 1;
  }

  const expected = total / 10;
  let chiSquare = 0;
  for (const observed of deciles) {
    chiSquare += ((observed - expected) ** 2) / expected;
  }
  assert.ok(chiSquare < 27.88, `chi-square ${chiSquare} exceeded critical threshold`);
});

test("rollout expansion from 20% to 40% is strictly monotonic", () => {
  const inTwenty = new Set<string>();
  const inForty = new Set<string>();

  for (let i = 0; i < 5000; i += 1) {
    const subject = `acct_${i}`;
    const bucket = computeBucket("search-semantic-ranker", "prod-salt-7", subject);
    if (bucket < 2000) {
      inTwenty.add(subject);
    }
    if (bucket < 4000) {
      inForty.add(subject);
    }
  }

  assert.ok(inTwenty.size > 850 && inTwenty.size < 1150);
  for (const subject of inTwenty) {
    assert.ok(inForty.has(subject), `subject ${subject} dropped on 20% -> 40% expansion`);
  }
});

test("selectWeightedVariant preserves configured A/B/n split proportions", () => {
  const variants = [
    { key: "control", weightBps: 5000 },
    { key: "treatment_a", weightBps: 2500 },
    { key: "treatment_b", weightBps: 2500 }
  ];
  const counts: Record<string, number> = {
    control: 0,
    treatment_a: 0,
    treatment_b: 0
  };

  const total = 10000;
  for (let i = 0; i < total; i += 1) {
    const bucket = computeBucket("pricing-tier-layout", "exp-salt:variant", `sub_${i}`);
    const selected = selectWeightedVariant(bucket, variants);
    assert.ok(selected !== null);
    counts[selected!] += 1;
  }

  assert.ok(Math.abs(counts.control / total - 0.5) < 0.025);
  assert.ok(Math.abs(counts.treatment_a / total - 0.25) < 0.025);
  assert.ok(Math.abs(counts.treatment_b / total - 0.25) < 0.025);
});


test("selectWeightedVariant handles empty and zero-weight variant lists", () => {
  assert.is(selectWeightedVariant(1200, []), null);
  assert.is(
    selectWeightedVariant(1200, [
      { key: "control", weightBps: 0 },
      { key: "treatment_a", weightBps: 0 }
    ]),
    "control"
  );
});

test.run();
