/**
 * Safe recursive-descent math expression parser and evaluator.
 * Supports arithmetic, right-associative exponentiation, factorial, percentage,
 * implicit multiplication, scientific functions, DEG/RAD trig, and variables.
 */

const CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

function factorial(n) {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error("Factorial requires a non-negative integer");
  }
  if (n > 170) return Infinity;
  let acc = 1;
  for (let i = 2; i <= n; i += 1) acc *= i;
  return acc;
}

function buildFunctions(angleMode) {
  const toRad = (v) => (angleMode === "DEG" ? (v * Math.PI) / 180 : v);
  const fromRad = (v) => (angleMode === "DEG" ? (v * 180) / Math.PI : v);

  return {
    sin: (x) => Math.sin(toRad(x)),
    cos: (x) => Math.cos(toRad(x)),
    tan: (x) => {
      const rad = toRad(x);
      if (Math.abs(Math.cos(rad)) < 1e-15) {
        throw new Error("tan undefined at this angle");
      }
      return Math.tan(rad);
    },
    asin: (x) => {
      if (x < -1 || x > 1) throw new Error("asin domain error [-1, 1]");
      return fromRad(Math.asin(x));
    },
    acos: (x) => {
      if (x < -1 || x > 1) throw new Error("acos domain error [-1, 1]");
      return fromRad(Math.acos(x));
    },
    atan: (x) => fromRad(Math.atan(x)),
    sinh: (x) => Math.sinh(x),
    cosh: (x) => Math.cosh(x),
    tanh: (x) => Math.tanh(x),
    ln: (x) => {
      if (x <= 0) throw new Error("ln domain error (x > 0)");
      return Math.log(x);
    },
    log: (x) => {
      if (x <= 0) throw new Error("log domain error (x > 0)");
      return Math.log10(x);
    },
    log10: (x) => {
      if (x <= 0) throw new Error("log10 domain error (x > 0)");
      return Math.log10(x);
    },
    log2: (x) => {
      if (x <= 0) throw new Error("log2 domain error (x > 0)");
      return Math.log2(x);
    },
    sqrt: (x) => {
      if (x < 0) throw new Error("sqrt domain error (x >= 0)");
      return Math.sqrt(x);
    },
    cbrt: (x) => Math.cbrt(x),
    abs: (x) => Math.abs(x),
    exp: (x) => Math.exp(x),
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    round: (x) => Math.round(x),
  };
}

function normalizeInput(raw) {
  return String(raw)
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .trim();
}

export function tokenize(rawExpr) {
  const input = normalizeInput(rawExpr);
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Numbers including scientific notation (e.g., 1.2e-4)
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let sawDot = ch === ".";
      i += 1;
      while (i < input.length) {
        const c = input[i];
        if (/[0-9]/.test(c)) {
          i += 1;
        } else if (c === "." && !sawDot) {
          sawDot = true;
          i += 1;
        } else if ((c === "e" || c === "E") && /[0-9+\-]/.test(input[i + 1] || "")) {
          // Only treat as scientific exponent if followed by digits (or sign+digits)
          const next = input[i + 1];
          const afterNext = input[i + 2];
          if (/[0-9]/.test(next) || ((next === "+" || next === "-") && /[0-9]/.test(afterNext || ""))) {
            i += 1;
            if (input[i] === "+" || input[i] === "-") i += 1;
            while (i < input.length && /[0-9]/.test(input[i])) i += 1;
          }
          break;
        } else {
          break;
        }
      }
      const numStr = input.slice(start, i);
      if (numStr === ".") throw new Error("Invalid number '.'");
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error(`Invalid number '${numStr}'`);
      tokens.push({ type: "NUMBER", value: val });
      continue;
    }

    // Identifiers (functions, constants, variables)
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      i += 1;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i += 1;
      const ident = input.slice(start, i).toLowerCase();
      tokens.push({ type: "IDENT", value: ident });
      continue;
    }

    if ("+-*/^()%!".includes(ch)) {
      tokens.push({ type: "OP", value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unexpected character '${ch}'`);
  }

  return insertImplicitMultiplication(tokens);
}

function isValueEnding(tok) {
  if (!tok) return false;
  if (tok.type === "NUMBER") return true;
  if (tok.type === "IDENT") return true;
  return tok.type === "OP" && (tok.value === ")" || tok.value === "!" || tok.value === "%");
}

function isValueStarting(tok) {
  if (!tok) return false;
  if (tok.type === "NUMBER" || tok.type === "IDENT") return true;
  return tok.type === "OP" && tok.value === "(";
}

function insertImplicitMultiplication(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const prev = out[out.length - 1];
    const curr = tokens[i];
    const next = tokens[i + 1];

    // Do not insert * between a function name and its '(' argument list
    const prevIsFunctionCall =
      prev &&
      prev.type === "IDENT" &&
      curr.type === "OP" &&
      curr.value === "(" &&
      prev.value !== "pi" &&
      prev.value !== "e" &&
      prev.value !== "tau" &&
      prev.value !== "x" &&
      prev.value !== "ans";

    if (prev && isValueEnding(prev) && isValueStarting(curr) && !prevIsFunctionCall) {
      out.push({ type: "OP", value: "*" });
    }

    // Handle cases like `2x` vs `sin(x)` naturally; `next` unused but kept readable
    void next;
    out.push(curr);
  }
  return out;
}

const KNOWN_FUNCTION_NAMES = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan",
  "sinh", "cosh", "tanh", "ln", "log", "log10", "log2",
  "sqrt", "cbrt", "abs", "exp", "floor", "ceil", "round",
]);

function isKnownFunctionName(name) {
  return KNOWN_FUNCTION_NAMES.has(name);
}

/**
 * Evaluate an expression string safely.
 * @param {string} expr
 * @param {{ angleMode?: 'DEG'|'RAD', vars?: Record<string, number> }} [options]
 * @returns {number}
 */
export function evaluateExpression(expr, options = {}) {
  const angleMode = options.angleMode || "DEG";
  const vars = options.vars || {};
  const fns = buildFunctions(angleMode);
  const tokens = tokenize(expr);

  if (tokens.length === 0) {
    throw new Error("Empty expression");
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    while (peek() && peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === "OP" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      if (op === "/") {
        if (right === 0) throw new Error("Division by zero");
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const val = parseUnary();
      return op === "-" ? -val : val;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePostfix();
    if (peek() && peek().type === "OP" && peek().value === "^") {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePostfix() {
    let value = parsePrimary();
    while (peek() && peek().type === "OP" && (peek().value === "!" || peek().value === "%")) {
      const op = consume().value;
      if (op === "!") {
        value = factorial(value);
      } else {
        value /= 100;
      }
    }
    return value;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression");

    if (tok.type === "NUMBER") {
      consume();
      return tok.value;
    }

    if (tok.type === "OP" && tok.value === "(") {
      consume();
      const inner = parseExpression();
      const close = consume();
      if (!close || close.type !== "OP" || close.value !== ")") {
        throw new Error("Missing closing parenthesis ')'");
      }
      return inner;
    }

    if (tok.type === "IDENT") {
      const name = consume().value;

      if (peek() && peek().type === "OP" && peek().value === "(") {
        const fn = fns[name];
        if (!fn) throw new Error(`Unknown function '${name}'`);
        consume(); // '('
        const arg = parseExpression();
        const close = consume();
        if (!close || close.type !== "OP" || close.value !== ")") {
          throw new Error(`Missing ')' after ${name}(...)`);
        }
        return fn(arg);
      }

      if (Object.prototype.hasOwnProperty.call(vars, name)) {
        return vars[name];
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return CONSTANTS[name];
      }
      if (fns[name]) {
        throw new Error(`Function '${name}' requires parentheses`);
      }
      throw new Error(`Unknown symbol '${name}'`);
    }

    throw new Error(`Unexpected token '${tok.value}'`);
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected token '${tokens[pos].value}'`);
  }
  if (!Number.isFinite(result)) {
    throw new Error("Result is undefined or out of range");
  }
  return result;
}

/**
 * Format numeric results cleanly without floating-point artifacts.
 * @param {number} value
 * @returns {string}
 */
export function formatResult(value) {
  if (!Number.isFinite(value)) return "Error";
  if (Math.abs(value) < 1e-14) return "0";

  // Clean binary floating point noise (e.g. 0.1 + 0.2)
  const cleaned = Number(value.toPrecision(12));
  if (Math.abs(cleaned) >= 1e12 || (Math.abs(cleaned) > 0 && Math.abs(cleaned) < 1e-7)) {
    return cleaned.toExponential(6).replace(/\.?0+e/, "e");
  }
  return String(cleaned);
}
