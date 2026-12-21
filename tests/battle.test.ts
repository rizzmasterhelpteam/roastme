import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeLine, scoreTurn } from "../src/lib/battle";

test("battle points are symmetric, reproducible and reward a fresh callback", () => {
  const opener =
    "My screen time hired a lawyer to negotiate some paid vacation";
  const round = scoreTurn([], "Screen time", opener, opener, "first");
  assert.deepEqual(round.human, round.opponent);
  assert.equal(round.human.total, 30);
  assert.equal(judgeLine(opener, "screen", [opener]).callback, 0);
  assert.equal(judgeLine("screen screen screen", "screen", []).callback, 0);
  assert.equal(
    judgeLine("कॉफी मेरी सुबह की अलार्म है", "कॉफी", []).callback,
    10,
  );
});

test("a reversal targets the last comeback and a finisher targets the opener", () => {
  const first = scoreTurn(
    [],
    "gym",
    "Your gym called in sick",
    "Your treadmill needs a holiday",
    "one",
  );
  const second = scoreTurn(
    [first],
    "gym",
    "That treadmill runs on pizza",
    "That pizza has better abs",
    "two",
  );
  assert.equal(second.human.callback, 10);
  assert.equal(second.opponent.callback, 10);
  const last = scoreTurn(
    [first, second],
    "gym",
    "That gym filed for early retirement",
    "Pizza won a medal",
    "three",
  );
  assert.equal(last.human.callback, 10);
  assert.equal(last.opponent.callback, 0);
});
