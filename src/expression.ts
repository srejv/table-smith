export interface ExpressionVariables {
  [name: string]: number;
}

type SymbolTokenValue = "+" | "-" | "*" | "/" | "%" | "^" | "(" | ")" | ",";

type Token =
  | { kind: "number"; value: number }
  | { kind: "identifier"; value: string }
  | { kind: "symbol"; value: SymbolTokenValue }
  | { kind: "eof" };

type ExpressionNode =
  | { kind: "number"; value: number }
  | { kind: "variable"; name: string }
  | { kind: "unary"; operator: "+" | "-"; operand: ExpressionNode }
  | { kind: "binary"; operator: "+" | "-" | "*" | "/" | "%" | "^"; left: ExpressionNode; right: ExpressionNode }
  | { kind: "call"; name: string; args: ExpressionNode[] };

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  abs: Math.abs,
  acos: Math.acos,
  asin: Math.asin,
  atan: Math.atan,
  ceil: Math.ceil,
  cos: Math.cos,
  exp: Math.exp,
  floor: Math.floor,
  log: Math.log,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  round: Math.round,
  sin: Math.sin,
  sqrt: Math.sqrt,
  tan: Math.tan,
  clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max),
};

export function evaluateExpression(expression: string, variables: ExpressionVariables): number {
  const parser = new ExpressionParser(normalizeExpression(expression));
  const ast = parser.parse();
  const result = evaluateAst(ast, variables);

  if (!Number.isFinite(result)) {
    throw new Error("Expression must evaluate to a finite number.");
  }

  return result;
}

function normalizeExpression(expression: string): string {
  return expression.replace(/\bMath\./g, "");
}

function evaluateAst(node: ExpressionNode, variables: ExpressionVariables): number {
  switch (node.kind) {
    case "number":
      return node.value;
    case "variable": {
      if (!(node.name in variables)) {
        throw new Error(`Unknown identifier: ${node.name}`);
      }

      return variables[node.name];
    }
    case "unary": {
      const operand = evaluateAst(node.operand, variables);
      return node.operator === "-" ? -operand : operand;
    }
    case "binary": {
      const left = evaluateAst(node.left, variables);
      const right = evaluateAst(node.right, variables);
      switch (node.operator) {
        case "+":
          return left + right;
        case "-":
          return left - right;
        case "*":
          return left * right;
        case "/":
          return left / right;
        case "%":
          return left % right;
        case "^":
          return left ** right;
      }

      throw new Error("Unsupported binary operator.");
    }
    case "call": {
      const fn = FUNCTIONS[node.name];
      if (!fn) {
        throw new Error(`Unsupported function: ${node.name}`);
      }

      const args = node.args.map((arg) => evaluateAst(arg, variables));
      return fn(...args);
    }
  }
}

class ExpressionParser {
  private readonly tokens: Token[];
  private position = 0;

  constructor(expression: string) {
    this.tokens = tokenize(expression);
  }

  parse(): ExpressionNode {
    const expression = this.parseAdditive();
    this.expect("eof");
    return expression;
  }

  private parseAdditive(): ExpressionNode {
    let node = this.parseMultiplicative();

    while (this.matchSymbol("+") || this.matchSymbol("-")) {
      const operator = this.previousSymbol(["+", "-"]);
      const right = this.parseMultiplicative();
      node = { kind: "binary", operator, left: node, right };
    }

    return node;
  }

  private parseMultiplicative(): ExpressionNode {
    let node = this.parsePower();

    while (this.matchSymbol("*") || this.matchSymbol("/") || this.matchSymbol("%")) {
      const operator = this.previousSymbol(["*", "/", "%"]);
      const right = this.parsePower();
      node = { kind: "binary", operator, left: node, right };
    }

    return node;
  }

  private parsePower(): ExpressionNode {
    let node = this.parseUnary();

    if (this.matchSymbol("^")) {
      const operator = this.previousSymbol(["^"]);
      const right = this.parsePower();
      node = { kind: "binary", operator, left: node, right };
    }

    return node;
  }

  private parseUnary(): ExpressionNode {
    if (this.matchSymbol("+") || this.matchSymbol("-")) {
      const operator = this.previousSymbol(["+", "-"]);
      return { kind: "unary", operator, operand: this.parseUnary() };
    }

    return this.parsePrimary();
  }

  private parsePrimary(): ExpressionNode {
    const token = this.peek();

    if (token.kind === "number") {
      this.position += 1;
      return { kind: "number", value: token.value };
    }

    if (token.kind === "identifier") {
      this.position += 1;
      if (this.matchSymbol("(")) {
        const args = this.parseCallArguments();
        return { kind: "call", name: token.value, args };
      }

      return { kind: "variable", name: token.value };
    }

    if (this.matchSymbol("(")) {
      const expression = this.parseAdditive();
      this.expectSymbol(")");
      return expression;
    }

    throw new Error("Unexpected token in expression.");
  }

  private parseCallArguments(): ExpressionNode[] {
    const args: ExpressionNode[] = [];

    if (this.matchSymbol(")")) {
      return args;
    }

    do {
      args.push(this.parseAdditive());
    } while (this.matchSymbol(","));

    this.expectSymbol(")");
    return args;
  }

  private matchSymbol(symbol: SymbolTokenValue): boolean {
    const token = this.peek();
    if (token.kind !== "symbol" || token.value !== symbol) {
      return false;
    }

    this.position += 1;
    return true;
  }

  private previousSymbol<T extends SymbolTokenValue[]>(expected: T): T[number] {
    const token = this.tokens[this.position - 1];
    if (token?.kind !== "symbol" || !expected.includes(token.value)) {
      throw new Error("Unexpected parser state.");
    }

    return token.value as T[number];
  }

  private expect(kind: Token["kind"]): void {
    const token = this.peek();
    if (token.kind !== kind) {
      throw new Error(`Expected ${kind}.`);
    }
  }

  private expectSymbol(symbol: ")"): void {
    if (!this.matchSymbol(symbol)) {
      throw new Error(`Expected '${symbol}'.`);
    }
  }

  private peek(): Token {
    return this.tokens[this.position] ?? { kind: "eof" };
  }
}

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < expression.length) {
    const current = expression[index];

    if (/\s/.test(current)) {
      index += 1;
      continue;
    }

    if (/[0-9.]/.test(current)) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(expression.slice(index));
      if (!match) {
        throw new Error("Invalid numeric literal.");
      }

      tokens.push({ kind: "number", value: Number(match[0]) });
      index += match[0].length;
      continue;
    }

    if (/[A-Za-z_]/.test(current)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(expression.slice(index));
      if (!match) {
        throw new Error("Invalid identifier.");
      }

      tokens.push({ kind: "identifier", value: match[0] });
      index += match[0].length;
      continue;
    }

    if (["+", "-", "*", "/", "%", "^", "(", ")", ","].includes(current)) {
      tokens.push({ kind: "symbol", value: current as SymbolTokenValue });
      index += 1;
      continue;
    }

    throw new Error(`Unsupported character '${current}' in expression.`);
  }

  tokens.push({ kind: "eof" });
  return tokens;
}