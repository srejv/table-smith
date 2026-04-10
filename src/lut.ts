import { evaluateExpression } from "./expression";

export const DEFAULT_CPP_DECLARATION_PREFIX = "static constexpr";

export type LanguageProfileId = "c" | "cpp" | "rust" | "javascript" | "typescript" | "python";

export interface IteratorOptions {
  start: number;
  step: number;
  end?: number;
}

export interface LutDirective {
  indent: string;
  type?: string;
  name: string;
  size: number;
  expression: string;
  castType?: string;
  iterator: IteratorOptions;
}

export interface RewriteOptions {
  languageId?: string;
  cppDeclarationPrefix?: string;
}

export interface RewriteResult {
  text: string;
  updated: number;
  directives: number;
}

const LINE_SPLIT_REGEX = /\r?\n/;
const BLOCK_COMMENT_PREFIX_REGEX = /^\s*\/\*/;
const LINE_COMMENT_PREFIXES = [/^\s*\/\/\s*/, /^\s*#\s*/, /^\s*--\s*/];

export function parseDirectiveLine(line: string): LutDirective | undefined {
  const indentMatch = /^(\s*)/.exec(line);
  const indent = indentMatch?.[1] ?? "";
  const content = stripCommentSyntax(line);
  if (!content) {
    return undefined;
  }

  const directiveContent = content.startsWith("@lut ") ? content.slice(5) : content;
  const segments = directiveContent.split(";").map((segment) => segment.trim()).filter((segment) => segment.length > 0);
  if (segments.length < 2) {
    return undefined;
  }

  const header = parseHeaderSegment(segments[0]);
  if (!header) {
    return undefined;
  }

  let castType: string | undefined;
  let optionSegment: string | undefined;

  if (segments.length >= 3) {
    if (segments[2].includes("=")) {
      optionSegment = segments[2];
    } else {
      castType = segments[2];
    }
  }

  if (segments.length >= 4) {
    optionSegment = segments[3];
  }

  return {
    indent,
    type: header.type,
    name: header.name,
    size: header.size,
    expression: segments[1],
    castType,
    iterator: parseIteratorOptions(header.size, optionSegment),
  };
}

export function resolveLanguageProfile(languageId?: string): LanguageProfileId {
  switch (languageId) {
    case "cpp":
    case "c++":
    case "cuda-cpp":
      return "cpp";
    case "javascript":
    case "javascriptreact":
      return "javascript";
    case "typescript":
    case "typescriptreact":
      return "typescript";
    case "python":
      return "python";
    case "rust":
      return "rust";
    case "c":
    default:
      return "c";
  }
}

export function generateValues(directive: LutDirective): number[] {
  const iteratorValues = buildIterator(directive.size, directive.iterator);
  const effectiveEnd = iteratorValues[iteratorValues.length - 1];

  return iteratorValues.map((iteratorValue, index) => {
    try {
      return evaluateExpression(directive.expression, {
        i: iteratorValue,
        index,
        size: directive.size,
        start: directive.iterator.start,
        step: directive.iterator.step,
        end: effectiveEnd,
        PI: Math.PI,
        E: Math.E,
        Infinity: Number.POSITIVE_INFINITY,
        NaN: Number.NaN,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown expression error.";
      throw new Error(`Expression for ${directive.name} failed: ${message}`);
    }
  });
}

export function renderInitializer(directive: LutDirective, options: RewriteOptions & { eol?: string } = {}): string {
  const eol = options.eol ?? "\n";
  const profile = resolveLanguageProfile(options.languageId);
  const values = generateValues(directive).map((value) => formatValue(value, directive.castType, profile));
  const rows = chunk(values, 8).map((group) => `${directive.indent}    ${group.join(", ")}`);

  return [
    renderDeclarationLine(directive, profile, options),
    ...rows,
    renderClosingLine(profile, directive.indent),
  ].join(eol);
}

export function rewriteDocument(text: string, options: RewriteOptions = {}): RewriteResult {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(LINE_SPLIT_REGEX);
  const output: string[] = [];
  const profile = resolveLanguageProfile(options.languageId);
  let index = 0;
  let updated = 0;
  let directives = 0;

  while (index < lines.length) {
    const line = lines[index];
    const directive = parseDirectiveLine(line);
    if (!directive) {
      output.push(line);
      index += 1;
      continue;
    }

    directives += 1;
    output.push(line);

    const existingBlock = detectExistingInitializer(lines, index + 1, directive, profile);
    output.push(renderInitializer(directive, { ...options, eol }));
    updated += 1;

    if (existingBlock) {
      index = existingBlock.endLine + 1;
      continue;
    }

    index += 1;
  }

  return {
    text: output.join(eol),
    updated,
    directives,
  };
}

function parseIteratorOptions(size: number, optionSegment?: string): IteratorOptions {
  const iterator: IteratorOptions = {
    start: 0,
    step: 1,
  };

  if (!optionSegment) {
    return iterator;
  }

  for (const rawOption of optionSegment.split(",")) {
    const option = rawOption.trim();
    if (option.length === 0) {
      continue;
    }

    const [rawKey, rawValue] = option.split("=").map((part) => part.trim());
    if (!rawKey || rawValue === undefined) {
      throw new Error(`Invalid iterator option: ${option}`);
    }

    const numericValue = Number(rawValue);
    if (!Number.isFinite(numericValue)) {
      throw new Error(`Iterator option ${rawKey} must be numeric.`);
    }

    switch (rawKey) {
      case "start":
        iterator.start = numericValue;
        break;
      case "step":
        iterator.step = numericValue;
        break;
      case "end":
        iterator.end = numericValue;
        break;
      default:
        throw new Error(`Unsupported iterator option: ${rawKey}`);
    }
  }

  if (iterator.step === 0) {
    throw new Error("Iterator step cannot be zero.");
  }

  if (iterator.end !== undefined) {
    const generated = buildIterator(size, iterator);
    if (generated.length !== size) {
      throw new Error("Iterator configuration must produce exactly SIZE values.");
    }
  }

  return iterator;
}

function buildIterator(size: number, iterator: IteratorOptions): number[] {
  if (iterator.end === undefined) {
    return Array.from({ length: size }, (_, index) => iterator.start + (index * iterator.step));
  }

  const values: number[] = [];
  const epsilon = Math.abs(iterator.step) / 1_000_000;
  let current = iterator.start;

  if (iterator.step > 0) {
    while (current <= iterator.end + epsilon) {
      values.push(normalizeNumber(current));
      current += iterator.step;
    }
  } else {
    while (current >= iterator.end - epsilon) {
      values.push(normalizeNumber(current));
      current += iterator.step;
    }
  }

  return values;
}

function parseHeaderSegment(segment: string): { type?: string; name: string; size: number } | undefined {
  const typedHeaderMatch = /^(?<type>.+?)\s+(?<name>[A-Za-z_]\w*)\[(?<size>\d+)\]$/.exec(segment);
  if (typedHeaderMatch?.groups) {
    const size = Number.parseInt(typedHeaderMatch.groups.size, 10);
    validateSize(size, typedHeaderMatch.groups.name);
    return {
      type: typedHeaderMatch.groups.type.trim(),
      name: typedHeaderMatch.groups.name.trim(),
      size,
    };
  }

  const untypedHeaderMatch = /^(?<name>[A-Za-z_]\w*)\[(?<size>\d+)\]$/.exec(segment);
  if (!untypedHeaderMatch?.groups) {
    return undefined;
  }

  const size = Number.parseInt(untypedHeaderMatch.groups.size, 10);
  validateSize(size, untypedHeaderMatch.groups.name);
  return {
    name: untypedHeaderMatch.groups.name.trim(),
    size,
  };
}

function validateSize(size: number, name: string): void {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error(`Invalid LUT size for ${name}.`);
  }
}

function stripCommentSyntax(line: string): string | undefined {
  const trimmed = line.trim();
  for (const pattern of LINE_COMMENT_PREFIXES) {
    if (pattern.test(trimmed)) {
      return trimmed.replace(pattern, "");
    }
  }

  if (BLOCK_COMMENT_PREFIX_REGEX.test(trimmed)) {
    return trimmed.replace(/^\/\*\s*/, "").replace(/\s*\*\/$/, "");
  }

  return undefined;
}

function renderDeclarationLine(directive: LutDirective, profile: LanguageProfileId, options: RewriteOptions): string {
  switch (profile) {
    case "c":
      return `${directive.indent}${requireType(directive, profile)} ${directive.name}[${directive.size}] = {`;
    case "cpp": {
      const prefix = (options.cppDeclarationPrefix ?? DEFAULT_CPP_DECLARATION_PREFIX).trim();
      const prefixText = prefix.length > 0 ? `${prefix} ` : "";
      return `${directive.indent}${prefixText}${requireType(directive, profile)} ${directive.name}[${directive.size}] = {`;
    }
    case "rust":
      return `${directive.indent}const ${directive.name}: [${requireType(directive, profile)}; ${directive.size}] = [`;
    case "javascript":
      return `${directive.indent}const ${directive.name} = [`;
    case "typescript": {
      const typeAnnotation = directive.type ? `: ${directive.type}[]` : "";
      return `${directive.indent}const ${directive.name}${typeAnnotation} = [`;
    }
    case "python":
      return `${directive.indent}${directive.name} = [`;
  }
}

function renderClosingLine(profile: LanguageProfileId, indent: string): string {
  switch (profile) {
    case "c":
    case "cpp":
      return `${indent}};`;
    case "javascript":
    case "typescript":
    case "rust":
      return `${indent}];`;
    case "python":
      return `${indent}]`;
  }
}

function requireType(directive: LutDirective, profile: LanguageProfileId): string {
  if (!directive.type) {
    throw new Error(`Language profile '${profile}' requires a type for ${directive.name}.`);
  }

  return directive.type;
}

function detectExistingInitializer(
  lines: string[],
  startLine: number,
  directive: LutDirective,
  profile: LanguageProfileId,
): { endLine: number } | undefined {
  const cursor = findNextContentLine(lines, startLine);
  if (cursor === undefined) {
    return undefined;
  }

  switch (profile) {
    case "c":
    case "cpp":
      return detectCLikeInitializer(lines, cursor, directive, profile);
    case "rust":
      return detectRustInitializer(lines, cursor, directive);
    case "javascript":
    case "typescript":
      return detectScriptInitializer(lines, cursor, directive);
    case "python":
      return detectPythonInitializer(lines, cursor, directive);
  }
}

function findNextContentLine(lines: string[], startLine: number): number | undefined {
  let cursor = startLine;
  while (cursor < lines.length && lines[cursor].trim().length === 0) {
    cursor += 1;
  }

  return cursor < lines.length ? cursor : undefined;
}

function detectCLikeInitializer(
  lines: string[],
  cursor: number,
  directive: LutDirective,
  profile: Extract<LanguageProfileId, "c" | "cpp">,
): { endLine: number } | undefined {
  const type = requireType(directive, profile);
  const qualifierPrefix = profile === "cpp" ? "(?:(?:static|constexpr|const|constinit|inline|extern)\\s+)*" : "";
  const declarationPattern = new RegExp(
    `^\\s*${qualifierPrefix}${escapeForWhitespaceRegex(type)}\\s+${directive.name}\\s*\\[\\s*${directive.size}\\s*\\]\\s*(?:=\\s*\\{.*)?;?\\s*$`,
  );

  if (!declarationPattern.test(lines[cursor])) {
    return undefined;
  }

  if (/=\s*\{/.test(lines[cursor])) {
    return scanInitializerBlock(
      lines,
      cursor,
      /}\s*;\s*$/,
      /^\s*}\s*;\s*$/,
      `Could not find the end of LUT initializer for ${directive.name}.`,
    );
  }

  return { endLine: cursor };
}

function detectRustInitializer(lines: string[], cursor: number, directive: LutDirective): { endLine: number } | undefined {
  const declarationPattern = new RegExp(
    `^\\s*const\\s+${directive.name}\\s*:\\s*\\[\\s*${escapeForWhitespaceRegex(requireType(directive, "rust"))}\\s*;\\s*${directive.size}\\s*\\]\\s*=\\s*\\[.*$`,
  );

  if (!declarationPattern.test(lines[cursor])) {
    return undefined;
  }

  return scanInitializerBlock(
    lines,
    cursor,
    /]\s*;\s*$/,
    /^\s*]\s*;\s*$/,
    `Could not find the end of Rust LUT initializer for ${directive.name}.`,
  );
}

function detectScriptInitializer(lines: string[], cursor: number, directive: LutDirective): { endLine: number } | undefined {
  const declarationPattern = new RegExp(
    `^\\s*(?:export\\s+)?(?:const|let|var)\\s+${directive.name}(?:\\s*:\\s*[^=]+)?\\s*=\\s*\\[.*$`,
  );

  if (!declarationPattern.test(lines[cursor])) {
    return undefined;
  }

  return scanInitializerBlock(
    lines,
    cursor,
    /]\s*;\s*$/,
    /^\s*]\s*;\s*$/,
    `Could not find the end of script LUT initializer for ${directive.name}.`,
  );
}

function detectPythonInitializer(lines: string[], cursor: number, directive: LutDirective): { endLine: number } | undefined {
  const declarationPattern = new RegExp(`^\\s*${directive.name}\\s*=\\s*\\[.*$`);
  if (!declarationPattern.test(lines[cursor])) {
    return undefined;
  }

  return scanInitializerBlock(
    lines,
    cursor,
    /]\s*$/,
    /^\s*]\s*$/,
    `Could not find the end of Python LUT initializer for ${directive.name}.`,
  );
}

function scanInitializerBlock(
  lines: string[],
  startLine: number,
  inlineClosePattern: RegExp,
  closingPattern: RegExp,
  missingError: string,
): { endLine: number } {
  if (inlineClosePattern.test(lines[startLine])) {
    return { endLine: startLine };
  }

  for (let endLine = startLine + 1; endLine < lines.length; endLine += 1) {
    if (closingPattern.test(lines[endLine])) {
      return { endLine };
    }
  }

  throw new Error(missingError);
}

function escapeForWhitespaceRegex(input: string): string {
  return input
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
}

function formatValue(value: number, castType: string | undefined, profile: LanguageProfileId): string {
  const literal = Number.isInteger(value) ? value.toString() : trimTrailingZeros(value.toPrecision(12));
  if (!castType) {
    return literal;
  }

  switch (profile) {
    case "c":
    case "cpp":
      return `(${castType})(${literal})`;
    case "rust":
      return `${literal} as ${castType}`;
    case "javascript":
    case "typescript":
    case "python":
      throw new Error(`Language profile '${profile}' does not support cast types.`);
  }
}

function trimTrailingZeros(input: string): string {
  if (!input.includes(".")) {
    return input;
  }

  return input.replace(/(?:\.0+|(?:(\.[0-9]*?)0+))$/, "$1");
}

function normalizeNumber(value: number): number {
  return Number.parseFloat(value.toPrecision(12));
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
