// Własne pędzle Szkicownika. Parametry opisane w src/engine.rs (struct Shape).
const base = {
  hardness: 1, spacing: 0.08, flow: 1, sizeMin: 0.15, flowPressure: 0, grain: 0, grainScale: 1,
  scatter: 0, roundness: 1, angle: 0, follow: 0, angleJitter: 0, buildup: 0, customTip: 0,
};
const brush = (group, name, size, shape) => ({ group, name, size, shape: { ...base, ...shape } });

export const BRUSHES = [
  brush('Szkic', 'Ołówek', 8, { hardness: 0.65, spacing: 0.12, flow: 0.7, flowPressure: 0.78, sizeMin: 0.6, grain: 0.75, buildup: 1 }),
  brush('Szkic', 'Miękki ołówek', 24, { hardness: 0.3, spacing: 0.1, flow: 0.35, flowPressure: 0.8, sizeMin: 0.5, grain: 0.85, grainScale: 2, buildup: 1 }),
  brush('Szkic', 'Węgiel', 40, { hardness: 0.6, spacing: 0.1, flow: 0.5, flowPressure: 0.6, grain: 1, grainScale: 3, scatter: 0.06, roundness: 0.6, angleJitter: 3.1, buildup: 1 }),
  brush('Szkic', 'Kredka', 20, { hardness: 0.85, spacing: 0.15, flow: 0.6, flowPressure: 0.5, sizeMin: 0.7, grain: 0.95, grainScale: 2, buildup: 1 }),
  brush('Tusz', 'Tusz', 15, {}),
  brush('Tusz', 'Cienkopis', 5, { sizeMin: 0.9 }),
  brush('Tusz', 'Pióro', 22, { sizeMin: 0.1, roundness: 0.25, angle: -0.7, spacing: 0.04 }),
  brush('Tusz', 'Pędzelek', 30, { sizeMin: 0.02, spacing: 0.04 }),
  brush('Malowanie', 'Marker', 36, { sizeMin: 1 }),
  brush('Malowanie', 'Płaski', 60, { sizeMin: 0.8, roundness: 0.2, follow: 1, angle: 1.5708, spacing: 0.03, hardness: 0.9 }),
  brush('Malowanie', 'Gwasz', 70, { hardness: 0.75, sizeMin: 0.7, flow: 0.85, flowPressure: 0.5, grain: 0.35, grainScale: 4, spacing: 0.06, buildup: 1 }),
  brush('Malowanie', 'Akwarela', 110, { hardness: 0.55, sizeMin: 0.7, flow: 0.07, flowPressure: 0.6, grain: 0.5, grainScale: 9, scatter: 0.04, spacing: 0.08, buildup: 1 }),
  brush('Spray', 'Aerograf', 140, { hardness: 0, sizeMin: 1, flow: 0.12, flowPressure: 0.8, spacing: 0.1, buildup: 1 }),
  brush('Spray', 'Spray', 12, { sizeMin: 0.6, scatter: 3, spacing: 0.25, flow: 0.8, buildup: 1 }),
  brush('Spray', 'Mgiełka', 260, { hardness: 0, sizeMin: 1, flow: 0.05, flowPressure: 0.7, grain: 0.6, grainScale: 2, spacing: 0.08, buildup: 1 }),
  brush('Faktury', 'Gąbka', 80, { hardness: 0.4, grain: 1, grainScale: 6, scatter: 0.2, spacing: 0.35, angleJitter: 3.1, buildup: 1, flow: 0.7 }),
  brush('Faktury', 'Kropki', 10, { scatter: 2.5, spacing: 1.4, sizeMin: 0.5 }),
  brush('Faktury', 'Włosie', 30, { roundness: 0.08, follow: 1, angle: 1.5708, scatter: 0.3, spacing: 0.04, flow: 0.45, buildup: 1 }),
  brush('Własne', 'Mój stempel', 80, { customTip: 1, spacing: 0.25, sizeMin: 0.5 }),
];
