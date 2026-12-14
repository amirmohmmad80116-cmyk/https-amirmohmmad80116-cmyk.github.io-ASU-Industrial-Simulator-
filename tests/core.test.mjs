import test from "node:test";
import assert from "node:assert/strict";
import { AIR_COMPOSITION, calculateCompressor, calculateMaterialBalance, calculateSimulation, normalizedAirFractions } from "../core.mjs";

const defaultInput = {
  feedFlowKmolH: 1000,
  suctionPressureBarA: 1.013,
  dischargePressureBarA: 5.5,
  inletTemperatureC: 25,
  aftercoolerTemperatureC: 35,
  efficiency: 0.78,
  recovery: { N2: 0.95, O2: 0.99, Ar: 0.9 }
};

test("dry air uses published major-component values and normalized model fractions", () => {
  assert.deepEqual(AIR_COMPOSITION, { N2: 78.084, O2: 20.946, Ar: 0.934 });
  const fractions = normalizedAirFractions();
  assert.ok(Math.abs(Object.values(fractions).reduce((sum, value) => sum + value, 0) - 1) < 1e-12);
  assert.ok(Math.abs(fractions.N2 - 0.78084 / 0.99964) < 1e-12);
});

test("component and mass balances close for product and tail streams", () => {
  const result = calculateMaterialBalance(defaultInput);
  assert.ok(Math.abs(result.residualKmolH) < 1e-10);
  assert.ok(Math.abs(result.massResidualKgH) < 1e-8);
  assert.equal(result.closurePercent, 100);
  for (const key of ["N2", "O2", "Ar"]) {
    assert.ok(Math.abs(result.feed[key] - result.products[key] - result.tailGas[key]) < 1e-10);
  }
});

test("zero-feed and complete recovery cases do not create an undefined tail composition", () => {
  const zero = calculateMaterialBalance({ ...defaultInput, feedFlowKmolH: 0 });
  assert.equal(zero.productFlowKmolH, 0);
  assert.equal(zero.tailFlowKmolH, 0);
  assert.equal(zero.closurePercent, 100);
  const complete = calculateMaterialBalance({
    ...defaultInput,
    recovery: { N2: 1, O2: 1, Ar: 1 }
  });
  assert.equal(complete.tailFlowKmolH, 0);
  assert.ok(Math.abs(complete.feedMassKgH - complete.productMassKgH) < 1e-8);
});

test("compressor estimate has pressure ratio, temperature rise, and positive power", () => {
  const result = calculateCompressor({
    feedFlowKmolH: 1000, suctionPressureBarA: 1.013, dischargePressureBarA: 5.5,
    inletTemperatureC: 25, efficiency: 0.78
  });
  assert.ok(result.pressureRatio > 5);
  assert.ok(result.outletTemperatureC > 25);
  assert.ok(result.powerKW > 0);
  assert.ok(Math.abs(calculateCompressor({
    feedFlowKmolH: 0, suctionPressureBarA: 1, dischargePressureBarA: 2,
    inletTemperatureC: 25, efficiency: 0.8
  }).powerKW) < 1e-12);
});

test("combined simulation returns dimensional energy estimate", () => {
  const result = calculateSimulation(defaultInput);
  assert.ok(result.compressor.powerKW > 0);
  assert.ok(result.coolerDutyKW > 0);
  assert.ok(result.balance.feedMassKgH > result.balance.productMassKgH);
});

test("invalid recovery, pressure, and composition are rejected", () => {
  assert.throws(() => calculateMaterialBalance({ ...defaultInput, recovery: { ...defaultInput.recovery, N2: 1.2 } }), RangeError);
  assert.throws(() => calculateCompressor({
    feedFlowKmolH: 1000, suctionPressureBarA: 2, dischargePressureBarA: 1,
    inletTemperatureC: 25, efficiency: 0.8
  }), RangeError);
  assert.throws(() => normalizedAirFractions({ N2: -1, O2: 1, Ar: 1 }), RangeError);
  assert.throws(() => calculateSimulation({ ...defaultInput, aftercoolerTemperatureC: 500 }), RangeError);
});
