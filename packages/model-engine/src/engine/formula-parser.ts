/**
 * Formula Parser & Evaluator for Spreadsheet Calculation Engine
 * Parses Excel formula strings into an AST and evaluates them with support for:
 * - Arithmetic (+, -, *, /, ^, negation)
 * - Comparisons (=, <>, <, <=, >, >=)
 * - Cell references (e.g. C10, $C$10, Sheet1!C10, 'Income Statement'!$C$15)
 * - Range expansions (e.g. C10:C15, Sheet1!C10:D12)
 * - Financial & standard functions: SUM, AVERAGE, MIN, MAX, IF, ROUND, ABS, NPV, IRR, POWER, SQRT
 */

export interface CellReference {
  sheet?: string;
  col: string;
  row: number;
  fullAddress: string; // "Sheet!ColRow"
}

export type ASTNode =
  | { type: "number"; value: number }
  | { type: "string"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "cell"; ref: CellReference }
  | { type: "range"; start: CellReference; end: CellReference; cells: CellReference[] }
  | { type: "binary"; op: string; left: ASTNode; right: ASTNode }
  | { type: "unary"; op: string; operand: ASTNode }
  | { type: "function"; name: string; args: ASTNode[] };

/**
 * Normalizes cell address by stripping $ symbols and ensuring sheet qualification
 */
export function normalizeAddress(rawAddress: string, defaultSheet: string): string {
  let sheet = defaultSheet;
  let cellPart = rawAddress.trim();

  const exclIndex = cellPart.indexOf("!");
  if (exclIndex !== -1) {
    sheet = cellPart.substring(0, exclIndex).replace(/^['"]|['"]$/g, "");
    cellPart = cellPart.substring(exclIndex + 1);
  }

  // Strip '$' from column and row
  const cleanCell = cellPart.replace(/\$/g, "").toUpperCase();
  return `${sheet}!${cleanCell}`;
}

/**
 * Converts column letters (e.g. "A", "Z", "AA") to 1-based column number
 */
export function colNameToNumber(col: string): number {
  let num = 0;
  for (let i = 0; i < col.length; i++) {
    num = num * 26 + (col.charCodeAt(i) - 64);
  }
  return num;
}

/**
 * Converts 1-based column number to column letters (e.g. 1 -> "A", 27 -> "AA")
 */
export function colNumberToName(num: number): string {
  let name = "";
  let n = num;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/**
 * Expands a range reference (e.g. C10:C13) into an array of individual cell references
 */
export function expandRange(startRef: CellReference, endRef: CellReference): CellReference[] {
  const sheet = startRef.sheet;
  const startColNum = colNameToNumber(startRef.col);
  const endColNum = colNameToNumber(endRef.col);
  const minCol = Math.min(startColNum, endColNum);
  const maxCol = Math.max(startColNum, endColNum);

  const minRow = Math.min(startRef.row, endRef.row);
  const maxRow = Math.max(startRef.row, endRef.row);

  const cells: CellReference[] = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const colLetter = colNumberToName(c);
      const fullAddress = sheet ? `${sheet}!${colLetter}${r}` : `${colLetter}${r}`;
      cells.push({
        sheet,
        col: colLetter,
        row: r,
        fullAddress,
      });
    }
  }
  return cells;
}

/**
 * Parse an address string into a CellReference object
 */
export function parseCellAddress(str: string, defaultSheet: string): CellReference | null {
  const normalized = normalizeAddress(str, defaultSheet);
  const [sheet, cell] = normalized.split("!");
  const match = cell.match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;
  return {
    sheet,
    col: match[1],
    row: parseInt(match[2], 10),
    fullAddress: normalized,
  };
}

/**
 * Lexer tokens for Excel formula parsing
 */
type TokenType =
  | "NUMBER"
  | "STRING"
  | "IDENT"
  | "CELL"
  | "OP"
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "COLON"
  | "EOF";

interface Token {
  type: TokenType;
  value: string;
}

export class FormulaParser {
  private pos = 0;
  private tokens: Token[] = [];
  private defaultSheet: string;

  constructor(defaultSheet = "Sheet1") {
    this.defaultSheet = defaultSheet;
  }

  /**
   * Tokenizes a raw Excel formula string (e.g. "=SUM(C10:C12) * 1.1")
   */
  private tokenize(formula: string): Token[] {
    const tokens: Token[] = [];
    let text = formula.trim();
    if (text.startsWith("=")) {
      text = text.slice(1).trim();
    }

    let i = 0;
    while (i < text.length) {
      const ch = text[i];

      // Whitespace
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // Operators
      if (["+", "-", "*", "/", "^"].includes(ch)) {
        tokens.push({ type: "OP", value: ch });
        i++;
        continue;
      }

      // Comparison operators
      if (ch === "<" || ch === ">" || ch === "=") {
        let op = ch;
        if (i + 1 < text.length) {
          const next = text[i + 1];
          if ((ch === "<" && next === "=") || (ch === ">" && next === "=") || (ch === "<" && next === ">")) {
            op += next;
            i++;
          }
        }
        tokens.push({ type: "OP", value: op });
        i++;
        continue;
      }

      // Parentheses & delimiters
      if (ch === "(") {
        tokens.push({ type: "LPAREN", value: "(" });
        i++;
        continue;
      }
      if (ch === ")") {
        tokens.push({ type: "RPAREN", value: ")" });
        i++;
        continue;
      }
      if (ch === ",") {
        tokens.push({ type: "COMMA", value: "," });
        i++;
        continue;
      }
      if (ch === ":") {
        tokens.push({ type: "COLON", value: ":" });
        i++;
        continue;
      }

      // String literals: "text"
      if (ch === '"') {
        let str = "";
        i++; // skip open quote
        while (i < text.length && text[i] !== '"') {
          str += text[i];
          i++;
        }
        i++; // skip close quote
        tokens.push({ type: "STRING", value: str });
        continue;
      }

      // Numbers: 123, 123.45, 12%
      if (/\d/.test(ch) || (ch === "." && i + 1 < text.length && /\d/.test(text[i + 1]))) {
        let numStr = "";
        while (i < text.length && (/[\d.]/.test(text[i]))) {
          numStr += text[i];
          i++;
        }
        // Handle percent sign directly following number (e.g. "12.5%")
        if (i < text.length && text[i] === "%") {
          const val = parseFloat(numStr) / 100;
          tokens.push({ type: "NUMBER", value: val.toString() });
          i++;
        } else {
          tokens.push({ type: "NUMBER", value: numStr });
        }
        continue;
      }

      // Identifiers / Cell References (handles Sheet1!C10, 'Income Statement'!$C$15, SUM, IF)
      if (/[A-Za-z_']/.test(ch)) {
        let ident = "";
        // Quoted sheet name
        if (ch === "'") {
          ident += "'";
          i++;
          while (i < text.length && text[i] !== "'") {
            ident += text[i];
            i++;
          }
          if (i < text.length && text[i] === "'") {
            ident += "'";
            i++;
          }
        }

        // Continue reading sheet / cell / function identifier characters
        while (i < text.length && /[A-Za-z0-9_!$]/.test(text[i])) {
          ident += text[i];
          i++;
        }

        // Check if identifier is followed by '(' -> it's a function name
        let lookahead = i;
        while (lookahead < text.length && /\s/.test(text[lookahead])) lookahead++;
        if (lookahead < text.length && text[lookahead] === "(" && !ident.includes("!")) {
          tokens.push({ type: "IDENT", value: ident.toUpperCase() });
        } else {
          // Check if it's a cell reference
          const parsed = parseCellAddress(ident, this.defaultSheet);
          if (parsed) {
            tokens.push({ type: "CELL", value: ident });
          } else if (ident.toUpperCase() === "TRUE" || ident.toUpperCase() === "FALSE") {
            tokens.push({ type: "IDENT", value: ident.toUpperCase() });
          } else {
            tokens.push({ type: "IDENT", value: ident });
          }
        }
        continue;
      }

      // Unknown character, skip
      i++;
    }

    tokens.push({ type: "EOF", value: "" });
    return tokens;
  }

  private peek(): Token {
    return this.tokens[this.pos] || { type: "EOF", value: "" };
  }

  private consume(expectedType?: TokenType): Token {
    const token = this.peek();
    if (expectedType && token.type !== expectedType) {
      throw new Error(`Expected token ${expectedType} but found ${token.type} ('${token.value}')`);
    }
    this.pos++;
    return token;
  }

  /**
   * Parse formula string into an AST
   */
  public parse(formula: string, defaultSheet?: string): ASTNode {
    if (defaultSheet) this.defaultSheet = defaultSheet;
    this.tokens = this.tokenize(formula);
    this.pos = 0;
    const node = this.parseExpression();
    return node;
  }

  /**
   * Extracts all referenced cell addresses (e.g. ["Sheet1!C10", "Sheet1!C11"])
   */
  public extractDependencies(formula: string, defaultSheet?: string): string[] {
    try {
      const ast = this.parse(formula, defaultSheet);
      const refs = new Set<string>();
      this.collectReferences(ast, refs);
      return Array.from(refs);
    } catch {
      return [];
    }
  }

  private collectReferences(node: ASTNode, out: Set<string>): void {
    if (node.type === "cell") {
      out.add(node.ref.fullAddress);
    } else if (node.type === "range") {
      for (const cell of node.cells) {
        out.add(cell.fullAddress);
      }
    } else if (node.type === "binary") {
      this.collectReferences(node.left, out);
      this.collectReferences(node.right, out);
    } else if (node.type === "unary") {
      this.collectReferences(node.operand, out);
    } else if (node.type === "function") {
      for (const arg of node.args) {
        this.collectReferences(arg, out);
      }
    }
  }

  // Grammar parser: expression -> comparison -> additive -> multiplicative -> power -> unary -> primary

  private parseExpression(): ASTNode {
    return this.parseComparison();
  }

  private parseComparison(): ASTNode {
    let left = this.parseAdditive();
    while (this.peek().type === "OP" && ["=", "<>", "<", "<=", ">", ">="].includes(this.peek().value)) {
      const op = this.consume().value;
      const right = this.parseAdditive();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  private parseAdditive(): ASTNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === "OP" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.consume().value;
      const right = this.parseMultiplicative();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): ASTNode {
    let left = this.parsePower();
    while (this.peek().type === "OP" && (this.peek().value === "*" || this.peek().value === "/")) {
      const op = this.consume().value;
      const right = this.parsePower();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  private parsePower(): ASTNode {
    let left = this.parseUnary();
    while (this.peek().type === "OP" && this.peek().value === "^") {
      const op = this.consume().value;
      const right = this.parseUnary();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  private parseUnary(): ASTNode {
    if (this.peek().type === "OP" && (this.peek().value === "-" || this.peek().value === "+")) {
      const op = this.consume().value;
      const operand = this.parseUnary();
      return { type: "unary", op, operand };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ASTNode {
    const token = this.peek();

    if (token.type === "NUMBER") {
      this.consume();
      return { type: "number", value: parseFloat(token.value) };
    }

    if (token.type === "STRING") {
      this.consume();
      return { type: "string", value: token.value };
    }

    if (token.type === "IDENT") {
      const identVal = token.value.toUpperCase();
      if (identVal === "TRUE") {
        this.consume();
        return { type: "boolean", value: true };
      }
      if (identVal === "FALSE") {
        this.consume();
        return { type: "boolean", value: false };
      }

      // Function call: IDENT '(' args ')'
      this.consume("IDENT");
      this.consume("LPAREN");
      const args: ASTNode[] = [];
      if (this.peek().type !== "RPAREN") {
        args.push(this.parseExpression());
        while (this.peek().type === "COMMA") {
          this.consume("COMMA");
          args.push(this.parseExpression());
        }
      }
      this.consume("RPAREN");
      return { type: "function", name: identVal, args };
    }

    if (token.type === "CELL") {
      this.consume("CELL");
      const ref = parseCellAddress(token.value, this.defaultSheet)!;

      // Range check: CELL ':' CELL
      if (this.peek().type === "COLON") {
        this.consume("COLON");
        const nextToken = this.consume("CELL");
        const endRef = parseCellAddress(nextToken.value, ref.sheet || this.defaultSheet)!;
        const cells = expandRange(ref, endRef);
        return { type: "range", start: ref, end: endRef, cells };
      }

      return { type: "cell", ref };
    }

    if (token.type === "LPAREN") {
      this.consume("LPAREN");
      const expr = this.parseExpression();
      this.consume("RPAREN");
      return expr;
    }

    // Fallback for unexpected tokens
    this.consume();
    return { type: "number", value: 0 };
  }
}

/**
 * Deterministic AST Evaluator
 */
export function evaluateAST(
  node: ASTNode,
  cellResolver: (fullAddress: string) => number | string | boolean | null
): number | string | boolean | null {
  switch (node.type) {
    case "number":
      return node.value;
    case "string":
      return node.value;
    case "boolean":
      return node.value;

    case "cell": {
      const val = cellResolver(node.ref.fullAddress);
      return val ?? 0;
    }

    case "range": {
      // Direct evaluation of range outside a function returns the first cell value
      if (node.cells.length > 0) {
        return cellResolver(node.cells[0].fullAddress) ?? 0;
      }
      return 0;
    }

    case "unary": {
      const operand = evaluateAST(node.operand, cellResolver);
      const num = typeof operand === "number" ? operand : parseFloat(String(operand)) || 0;
      return node.op === "-" ? -num : num;
    }

    case "binary": {
      const left = evaluateAST(node.left, cellResolver);
      const right = evaluateAST(node.right, cellResolver);

      // Comparison operators
      if (["=", "<>", "<", "<=", ">", ">="].includes(node.op)) {
        if (node.op === "=") return left === right;
        if (node.op === "<>") return left !== right;
        const lNum = typeof left === "number" ? left : parseFloat(String(left)) || 0;
        const rNum = typeof right === "number" ? right : parseFloat(String(right)) || 0;
        if (node.op === "<") return lNum < rNum;
        if (node.op === "<=") return lNum <= rNum;
        if (node.op === ">") return lNum > rNum;
        if (node.op === ">=") return lNum >= rNum;
      }

      // Arithmetic
      const l = typeof left === "number" ? left : parseFloat(String(left)) || 0;
      const r = typeof right === "number" ? right : parseFloat(String(right)) || 0;

      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return r === 0 ? 0 : l / r;
        case "^":
          return Math.pow(l, r);
        default:
          return 0;
      }
    }

    case "function": {
      const fnName = node.name.toUpperCase();

      // Collect flat list of numbers from function arguments (handling range nodes)
      const collectNumbers = (): number[] => {
        const nums: number[] = [];
        for (const arg of node.args) {
          if (arg.type === "range") {
            for (const cell of arg.cells) {
              const val = cellResolver(cell.fullAddress);
              if (typeof val === "number") nums.push(val);
              else if (typeof val === "string") {
                const parsed = parseFloat(val);
                if (!isNaN(parsed)) nums.push(parsed);
              }
            }
          } else {
            const val = evaluateAST(arg, cellResolver);
            if (typeof val === "number") nums.push(val);
            else if (typeof val === "string") {
              const parsed = parseFloat(val);
              if (!isNaN(parsed)) nums.push(parsed);
            }
          }
        }
        return nums;
      };

      if (fnName === "SUM") {
        const numbers = collectNumbers();
        return numbers.reduce((acc, curr) => acc + curr, 0);
      }

      if (fnName === "AVERAGE") {
        const numbers = collectNumbers();
        if (numbers.length === 0) return 0;
        return numbers.reduce((acc, curr) => acc + curr, 0) / numbers.length;
      }

      if (fnName === "MIN") {
        const numbers = collectNumbers();
        return numbers.length === 0 ? 0 : Math.min(...numbers);
      }

      if (fnName === "MAX") {
        const numbers = collectNumbers();
        return numbers.length === 0 ? 0 : Math.max(...numbers);
      }

      if (fnName === "IF") {
        const condition = evaluateAST(node.args[0], cellResolver);
        const truthy = Boolean(condition);
        if (truthy) {
          return node.args[1] ? evaluateAST(node.args[1], cellResolver) : true;
        } else {
          return node.args[2] ? evaluateAST(node.args[2], cellResolver) : false;
        }
      }

      if (fnName === "ROUND") {
        const numVal = evaluateAST(node.args[0], cellResolver);
        const digits = node.args[1] ? evaluateAST(node.args[1], cellResolver) : 0;
        const n = typeof numVal === "number" ? numVal : parseFloat(String(numVal)) || 0;
        const d = typeof digits === "number" ? digits : parseInt(String(digits), 10) || 0;
        const factor = Math.pow(10, d);
        return Math.round(n * factor) / factor;
      }

      if (fnName === "ABS") {
        const val = evaluateAST(node.args[0], cellResolver);
        const n = typeof val === "number" ? val : parseFloat(String(val)) || 0;
        return Math.abs(n);
      }

      if (fnName === "POWER") {
        const base = evaluateAST(node.args[0], cellResolver);
        const exp = evaluateAST(node.args[1], cellResolver);
        const b = typeof base === "number" ? base : parseFloat(String(base)) || 0;
        const e = typeof exp === "number" ? exp : parseFloat(String(exp)) || 0;
        return Math.pow(b, e);
      }

      if (fnName === "SQRT") {
        const val = evaluateAST(node.args[0], cellResolver);
        const n = typeof val === "number" ? val : parseFloat(String(val)) || 0;
        return n >= 0 ? Math.sqrt(n) : 0;
      }

      // Financial function: NPV(rate, val1, val2, ...)
      if (fnName === "NPV") {
        const rateVal = evaluateAST(node.args[0], cellResolver);
        const rate = typeof rateVal === "number" ? rateVal : parseFloat(String(rateVal)) || 0;
        const cashFlows: number[] = [];
        for (let i = 1; i < node.args.length; i++) {
          const arg = node.args[i];
          if (arg.type === "range") {
            for (const cell of arg.cells) {
              const val = cellResolver(cell.fullAddress);
              cashFlows.push(typeof val === "number" ? val : parseFloat(String(val)) || 0);
            }
          } else {
            const val = evaluateAST(arg, cellResolver);
            cashFlows.push(typeof val === "number" ? val : parseFloat(String(val)) || 0);
          }
        }

        let npv = 0;
        for (let t = 0; t < cashFlows.length; t++) {
          npv += cashFlows[t] / Math.pow(1 + rate, t + 1);
        }
        return npv;
      }

      // Financial function: IRR(values, [guess])
      if (fnName === "IRR") {
        const cashFlows: number[] = [];
        const arg = node.args[0];
        if (arg.type === "range") {
          for (const cell of arg.cells) {
            const val = cellResolver(cell.fullAddress);
            cashFlows.push(typeof val === "number" ? val : parseFloat(String(val)) || 0);
          }
        }
        let guess = 0.1;
        if (node.args[1]) {
          const g = evaluateAST(node.args[1], cellResolver);
          if (typeof g === "number") guess = g;
        }

        // Newton-Raphson method for IRR
        let rate = guess;
        for (let iter = 0; iter < 50; iter++) {
          let npv = 0;
          let dNpv = 0;
          for (let t = 0; t < cashFlows.length; t++) {
            const factor = Math.pow(1 + rate, t);
            npv += cashFlows[t] / factor;
            if (t > 0) {
              dNpv -= (t * cashFlows[t]) / Math.pow(1 + rate, t + 1);
            }
          }
          if (Math.abs(npv) < 1e-7) return rate;
          if (Math.abs(dNpv) < 1e-10) break;
          const nextRate = rate - npv / dNpv;
          if (Math.abs(nextRate - rate) < 1e-7) return nextRate;
          rate = nextRate;
        }
        return rate;
      }

      // Unknown function fallback
      return 0;
    }
  }
}
