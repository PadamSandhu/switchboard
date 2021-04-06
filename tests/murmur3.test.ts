import { test } from "uvu";
import * as assert from "uvu/assert";
import { computeBucket, murmurhash3_x86_32 } from "../src/sdk/murmur3";

test("murmurhash3_x86_32 matches reference vectors", () => {
  assert.is(murmurhash3_x86_32("", 0), 0);
  assert.is(murmurhash3_x86_32("hello", 0), 0x248bfa47);
  assert.is(murmurhash3_x86_32("hello", 1), 0xbb4abcad);
});

test("computeBucket maps keys into 0..9999 basis points", () => {
  const b1 = computeBucket("checkout-one-click", "salt-a", "user_42");
  assert.ok(b1 >= 0 && b1 <= 9999);
});

test.run();
