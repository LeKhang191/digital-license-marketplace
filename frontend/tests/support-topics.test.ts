import { test } from "node:test";
import assert from "node:assert/strict";
import { SUPPORT_GROUPS, groupForCategory, isOtherTopic } from "../src/pages/supportTopics.ts";

test("four groups; general Other has no sub-options", () => {
  assert.deepEqual(SUPPORT_GROUPS.map(g => g.id), ["key", "payment", "catalog", "other"]);
  assert.deepEqual(SUPPORT_GROUPS[3].codes, ["OTHER"]);
});
test("known deep links map to a single original category", () => {
  assert.equal(groupForCategory("INVALID_KEY"), "key");
  assert.equal(groupForCategory("KEY_ALREADY_USED"), "key");
  assert.equal(groupForCategory("KEY_NOT_RECEIVED"), "key");
  assert.equal(groupForCategory("REFUND_REQUEST"), "payment");
  assert.equal(groupForCategory("WALLET_TOPUP_ISSUE"), "payment");
  assert.equal(groupForCategory("PAYMENT_ISSUE"), "payment");
  assert.equal(groupForCategory("WRONG_PRODUCT"), "catalog");
  assert.equal(groupForCategory("CATALOG_INFO"), "catalog");
  assert.equal(groupForCategory("UNKNOWN"), "");
});
test("each category is unique and each group has an Other option", () => {
  const codes = SUPPORT_GROUPS.flatMap(g => [...g.codes]);
  assert.equal(new Set(codes).size, codes.length);
  for (const group of SUPPORT_GROUPS) {
    assert.equal(group.codes.filter(isOtherTopic).length, 1);
    for (const code of group.codes) assert.equal(groupForCategory(code), group.id);
  }
  assert.equal(isOtherTopic("REFUND_REQUEST"), false);
});
