export const AIR_COMPOSITION = Object.freeze({
  N2: 78.084,
  O2: 20.946,
  Ar: 0.934
});

export const MOLECULAR_WEIGHT_KG_PER_KMOL = Object.freeze({
  N2: 28.0134,
  O2: 31.9988,
  Ar: 39.948
});

export const COMPONENTS = Object.freeze([
  { key: "N2", label: "نیتروژن", color: "#49a8ff" },
  { key: "O2", label: "اکسیژن", color: "#51d5ba" },
  { key: "Ar", label: "آرگون", color: "#c59bff" }
]);

export const ASSUMPTIONS = Object.freeze({
  airCompositionBasis: "Dry air: N2 78.084, O2 20.946, Ar 0.934 mol%; trace remainder excluded and listed components normalized.",
  cpJPerMolK: 29.1,
  heatCapacityRatio: 1.4,
  model: "Ideal-gas single-stage compressor estimate and component recovery split. No rigorous cryogenic thermodynamics."
});

export function normalizedAirFractions(composition = AIR_COMPOSITION) {
  const sum = Object.values(composition).reduce((total, value) => total + value, 0);
  if (!Number.isFinite(sum) || sum <= 0 || Object.values(composition).some(value => !Number.isFinite(value) || value < 0)) {
    throw new RangeError("Air composition must contain finite, non-negative fractions with a positive sum.");
  }
  return Object.fromEntries(Object.entries(composition).map(([key, value]) => [key, value / sum]));
}

export function calculateCompressor({ feedFlowKmolH, suctionPressureBarA, dischargePressureBarA, inletTemperatureC, efficiency }) {
  const values = [feedFlowKmolH, suctionPressureBarA, dischargePressureBarA, inletTemperatureC, efficiency];
  if (values.some(value => !Number.isFinite(value))) throw new RangeError("Compressor inputs must be finite.");
  if (feedFlowKmolH < 0 || suctionPressureBarA <= 0 || dischargePressureBarA <= suctionPressureBarA || efficiency <= 0 || efficiency > 1 || inletTemperatureC <= -273.15) {
    throw new RangeError("Invalid compressor operating conditions.");
  }
  const inletTemperatureK = inletTemperatureC + 273.15;
  const pressureRatio = dischargePressureBarA / suctionPressureBarA;
  const exponent = (ASSUMPTIONS.heatCapacityRatio - 1) / ASSUMPTIONS.heatCapacityRatio;
  const isentropicOutletTemperatureK = inletTemperatureK * pressureRatio ** exponent;
  const outletTemperatureK = inletTemperatureK + (isentropicOutletTemperatureK - inletTemperatureK) / efficiency;
  const molarFlowMolS = feedFlowKmolH * 1000 / 3600;
  const powerKW = molarFlowMolS * ASSUMPTIONS.cpJPerMolK * (outletTemperatureK - inletTemperatureK) / 1000;
  return { pressureRatio, outletTemperatureK, outletTemperatureC: outletTemperatureK - 273.15, powerKW };
}

export function calculateMaterialBalance({ feedFlowKmolH, recovery }) {
  if (!Number.isFinite(feedFlowKmolH) || feedFlowKmolH < 0) throw new RangeError("Feed flow must be a finite, non-negative value.");
  const fractions = normalizedAirFractions();
  const feed = {};
  const products = {};
  const tailGas = {};
  for (const { key } of COMPONENTS) {
    const componentRecovery = recovery?.[key];
    if (!Number.isFinite(componentRecovery) || componentRecovery < 0 || componentRecovery > 1) {
      throw new RangeError(`Recovery for ${key} must be between 0 and 1.`);
    }
    feed[key] = feedFlowKmolH * fractions[key];
    products[key] = feed[key] * componentRecovery;
    tailGas[key] = feed[key] - products[key];
  }
  const productFlowKmolH = Object.values(products).reduce((sum, value) => sum + value, 0);
  const tailFlowKmolH = Object.values(tailGas).reduce((sum, value) => sum + value, 0);
  const totalOutKmolH = productFlowKmolH + tailFlowKmolH;
  const residualKmolH = feedFlowKmolH - totalOutKmolH;
  const closurePercent = feedFlowKmolH === 0 ? 100 : 100 * (1 - Math.abs(residualKmolH) / feedFlowKmolH);
  const feedMassKgH = Object.entries(feed).reduce((sum, [key, value]) => sum + value * MOLECULAR_WEIGHT_KG_PER_KMOL[key], 0);
  const productMassKgH = Object.entries(products).reduce((sum, [key, value]) => sum + value * MOLECULAR_WEIGHT_KG_PER_KMOL[key], 0);
  const tailMassKgH = Object.entries(tailGas).reduce((sum, [key, value]) => sum + value * MOLECULAR_WEIGHT_KG_PER_KMOL[key], 0);
  return {
    fractions,
    feed,
    products,
    tailGas,
    feedFlowKmolH,
    productFlowKmolH,
    tailFlowKmolH,
    totalOutKmolH,
    residualKmolH,
    closurePercent,
    feedMassKgH,
    productMassKgH,
    tailMassKgH,
    massResidualKgH: feedMassKgH - productMassKgH - tailMassKgH
  };
}

export function calculateSimulation(input) {
  if (!Number.isFinite(input.aftercoolerTemperatureC) || input.aftercoolerTemperatureC <= -273.15) {
    throw new RangeError("Aftercooler outlet temperature must be a finite value above absolute zero.");
  }
  const balance = calculateMaterialBalance(input);
  const compressor = calculateCompressor({
    feedFlowKmolH: input.feedFlowKmolH,
    suctionPressureBarA: input.suctionPressureBarA,
    dischargePressureBarA: input.dischargePressureBarA,
    inletTemperatureC: input.inletTemperatureC,
    efficiency: input.efficiency
  });
  if (input.aftercoolerTemperatureC > compressor.outletTemperatureC) {
    throw new RangeError("Aftercooler outlet temperature must not exceed estimated compressor discharge temperature.");
  }
  const molarFlowMolS = input.feedFlowKmolH * 1000 / 3600;
  const coolerDutyKW = molarFlowMolS * ASSUMPTIONS.cpJPerMolK * (compressor.outletTemperatureK - (input.aftercoolerTemperatureC + 273.15)) / 1000;
  return { balance, compressor, coolerDutyKW, assumptions: ASSUMPTIONS };
}
