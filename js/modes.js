/**
 * Pure calculation helpers for Programmer Mode, Unit Converter, and Loan/EMI.
 */

export function parseProgrammerValue(raw, base, wordBits = 32) {
  const cleaned = String(raw).trim().replace(/[\s_]/g, "");
  if (!cleaned) throw new Error("Enter a value");

  const patterns = {
    2: /^[+-]?[01]+$/,
    8: /^[+-]?[0-7]+$/,
    10: /^[+-]?[0-9]+$/,
    16: /^[+-]?[0-9a-fA-F]+$/,
  };

  if (!patterns[base] || !patterns[base].test(cleaned)) {
    throw new Error(`Invalid base-${base} integer`);
  }

  const parsed = Number.parseInt(cleaned, base);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error("Integer exceeds safe range");
  }
  return maskToWord(parsed, wordBits);
}

export function maskToWord(value, wordBits = 32) {
  if (wordBits === 8) return value & 0xff;
  if (wordBits === 16) return value & 0xffff;
  return value >>> 0;
}

export function toSignedWord(unsignedVal, wordBits = 32) {
  const signBit = 2 ** (wordBits - 1);
  const full = 2 ** wordBits;
  return unsignedVal >= signBit ? unsignedVal - full : unsignedVal;
}

export function formatBinaryGrouped(unsignedVal, wordBits = 32) {
  const bin = unsignedVal.toString(2).padStart(wordBits, "0");
  // Trim leading all-zero nibbles down to at least 8 bits for readability
  const trimmed = bin.replace(/^(0000)+/, "") || "0";
  const padded = trimmed.padStart(Math.max(4, Math.ceil(trimmed.length / 4) * 4), "0");
  return padded.replace(/(.{4})(?=.)/g, "$1 ");
}

export function formatBases(unsignedVal, wordBits = 32) {
  const masked = maskToWord(unsignedVal, wordBits);
  return {
    hex: masked.toString(16).toUpperCase(),
    dec: String(toSignedWord(masked, wordBits)),
    oct: masked.toString(8),
    bin: formatBinaryGrouped(masked, wordBits),
    unsigned: masked,
  };
}

export function applyBitwiseOp(aUnsigned, op, bUnsigned = 0, wordBits = 32) {
  let result;
  switch (op) {
    case "AND":
      result = aUnsigned & bUnsigned;
      break;
    case "OR":
      result = aUnsigned | bUnsigned;
      break;
    case "XOR":
      result = aUnsigned ^ bUnsigned;
      break;
    case "NOT":
      result = ~aUnsigned;
      break;
    case "SHL":
      result = aUnsigned << 1;
      break;
    case "SHR":
      result = aUnsigned >>> 1;
      break;
    default:
      throw new Error(`Unsupported operation '${op}'`);
  }
  return maskToWord(result, wordBits);
}

// Unit conversion catalog (linear units use factor relative to base unit)
export const UNIT_CATALOG = {
  length: {
    base: "m",
    units: {
      mm: { label: "Millimeter (mm)", factor: 0.001 },
      cm: { label: "Centimeter (cm)", factor: 0.01 },
      m: { label: "Meter (m)", factor: 1 },
      km: { label: "Kilometer (km)", factor: 1000 },
      in: { label: "Inch (in)", factor: 0.0254 },
      ft: { label: "Foot (ft)", factor: 0.3048 },
      yd: { label: "Yard (yd)", factor: 0.9144 },
      mi: { label: "Mile (mi)", factor: 1609.344 },
    },
  },
  mass: {
    base: "kg",
    units: {
      mg: { label: "Milligram (mg)", factor: 1e-6 },
      g: { label: "Gram (g)", factor: 0.001 },
      kg: { label: "Kilogram (kg)", factor: 1 },
      oz: { label: "Ounce (oz)", factor: 0.028349523125 },
      lb: { label: "Pound (lb)", factor: 0.45359237 },
      t: { label: "Metric Ton (t)", factor: 1000 },
    },
  },
  temperature: {
    units: {
      c: { label: "Celsius (°C)" },
      f: { label: "Fahrenheit (°F)" },
      k: { label: "Kelvin (K)" },
    },
  },
  data: {
    base: "B",
    units: {
      b: { label: "Bit (b)", factor: 0.125 },
      B: { label: "Byte (B)", factor: 1 },
      KB: { label: "Kilobyte (KB)", factor: 1024 },
      MB: { label: "Megabyte (MB)", factor: 1024 ** 2 },
      GB: { label: "Gigabyte (GB)", factor: 1024 ** 3 },
      TB: { label: "Terabyte (TB)", factor: 1024 ** 4 },
    },
  },
  speed: {
    base: "mps",
    units: {
      mps: { label: "Meters/sec (m/s)", factor: 1 },
      kmh: { label: "Kilometers/hr (km/h)", factor: 1 / 3.6 },
      mph: { label: "Miles/hr (mph)", factor: 0.44704 },
      kn: { label: "Knot (kn)", factor: 0.5144444444444445 },
    },
  },
};

export function convertUnit(category, value, fromKey, toKey) {
  const num = Number(value);
  if (!Number.isFinite(num)) return NaN;
  if (fromKey === toKey) return num;

  if (category === "temperature") {
    let celsius;
    if (fromKey === "c") celsius = num;
    else if (fromKey === "f") celsius = (num - 32) * (5 / 9);
    else celsius = num - 273.15;

    if (toKey === "c") return celsius;
    if (toKey === "f") return celsius * (9 / 5) + 32;
    return celsius + 273.15;
  }

  const cat = UNIT_CATALOG[category];
  if (!cat) throw new Error(`Unknown category '${category}'`);
  const fromUnit = cat.units[fromKey];
  const toUnit = cat.units[toKey];
  if (!fromUnit || !toUnit) throw new Error("Unknown unit");
  return (num * fromUnit.factor) / toUnit.factor;
}

export function calculateEMI(principal, annualRatePercent, tenureMonths) {
  const P = Number(principal);
  const rAnnual = Number(annualRatePercent);
  const n = Number(tenureMonths);

  if (!Number.isFinite(P) || P < 0 || !Number.isFinite(rAnnual) || rAnnual < 0 || !Number.isFinite(n) || n <= 0) {
    return { emi: 0, totalInterest: 0, totalPayment: 0 };
  }

  const r = rAnnual / 12 / 100;
  let emi;
  if (r === 0) {
    emi = P / n;
  } else {
    const factor = Math.pow(1 + r, n);
    emi = (P * r * factor) / (factor - 1);
  }

  const totalPayment = emi * n;
  const totalInterest = totalPayment - P;
  return { emi, totalInterest, totalPayment };
}

export function calculateSimpleInterest(principal, annualRatePercent, tenureYears) {
  const P = Number(principal);
  const rAnnual = Number(annualRatePercent);
  const t = Number(tenureYears);

  if (!Number.isFinite(P) || P < 0 || !Number.isFinite(rAnnual) || rAnnual < 0 || !Number.isFinite(t) || t <= 0) {
    return { interest: 0, totalAmount: 0 };
  }

  const interest = P * (rAnnual / 100) * t;
  return { interest, totalAmount: P + interest };
}

export function calculateCompoundInterest(
  principal,
  annualRatePercent,
  tenureYears,
  compoundsPerYear = 12
) {
  const P = Number(principal);
  const rAnnual = Number(annualRatePercent);
  const t = Number(tenureYears);
  const n = Number(compoundsPerYear);

  if (
    !Number.isFinite(P) || P < 0 ||
    !Number.isFinite(rAnnual) || rAnnual < 0 ||
    !Number.isFinite(t) || t <= 0 ||
    !Number.isFinite(n) || n <= 0
  ) {
    return { interest: 0, totalAmount: 0 };
  }

  const totalAmount = P * Math.pow(1 + rAnnual / 100 / n, n * t);
  return { interest: totalAmount - P, totalAmount };
}

export function calculateLoanSummary({
  loanType = "emi",
  principal,
  annualRatePercent,
  tenureValue,
  tenureUnit = "months",
  compoundsPerYear = 12,
}) {
  const rawTenure = Number(tenureValue);
  const months = tenureUnit === "years" ? rawTenure * 12 : rawTenure;
  const years = tenureUnit === "years" ? rawTenure : rawTenure / 12;

  const emiRes = calculateEMI(principal, annualRatePercent, months);
  const simpleRes = calculateSimpleInterest(principal, annualRatePercent, years);
  const compoundRes = calculateCompoundInterest(
    principal,
    annualRatePercent,
    years,
    compoundsPerYear
  );

  let monthlyPayment = emiRes.emi;
  let activeInterest = emiRes.totalInterest;
  let totalPayment = emiRes.totalPayment;

  if (loanType === "simple") {
    activeInterest = simpleRes.interest;
    totalPayment = simpleRes.totalAmount;
    monthlyPayment = months > 0 ? totalPayment / months : 0;
  } else if (loanType === "compound") {
    activeInterest = compoundRes.interest;
    totalPayment = compoundRes.totalAmount;
    monthlyPayment = months > 0 ? totalPayment / months : 0;
  }

  return {
    loanType,
    months,
    years,
    monthlyPayment,
    simpleInterest: simpleRes.interest,
    compoundInterest: compoundRes.interest,
    totalInterest: activeInterest,
    totalPayment,
  };
}
