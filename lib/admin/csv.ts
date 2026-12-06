/**
 * A CSV reader (RFC 4180) that works on a stream of bytes, so a big file is read as it arrives
 * instead of being held twice in memory. It copes with what real files contain: a byte-order
 * mark, quoted fields holding commas, quotes ("") and line breaks, CRLF, LF or CR endings, and
 * the semicolon that French spreadsheets write instead of a comma.
 */

export class CsvError extends Error {
  /** Line of the file the problem starts on, 1-based, or 0 when it is about the file as a whole. */
  readonly line: number;
  constructor(message: string, line = 0) {
    super(message);
    this.line = line;
  }
}

export interface CsvLimits {
  /** Longest single field, in characters. An unclosed quote would otherwise swallow the rest of the file. */
  maxFieldLength: number;
  maxColumns: number;
  maxRows: number;
}

export const DEFAULT_CSV_LIMITS: CsvLimits = { maxFieldLength: 20_000, maxColumns: 100, maxRows: 100_000 };

export interface CsvRow {
  /** The line the row starts on (a row with a line break inside a quoted field spans several). */
  line: number;
  cells: string[];
}

export interface CsvTable {
  delimiter: string;
  headers: string[];
  rows: CsvRow[];
}

const CANDIDATES = [",", ";", "\t"] as const;

/** The separator that the first line uses most, ignoring what is between quotes. A single column falls back to a comma. */
export function detectDelimiter(firstLine: string): string {
  const counts = new Map<string, number>(CANDIDATES.map((candidate) => [candidate, 0]));
  let quoted = false;
  for (const char of firstLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && counts.has(char)) counts.set(char, (counts.get(char) ?? 0) + 1);
  }
  let best: string = ",";
  let bestCount = 0;
  for (const [candidate, count] of counts) {
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/** The text of the first record, up to the first line break that is not inside quotes; null while it is still incomplete. */
function firstRecord(text: string): string | null {
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) return text.slice(0, index);
  }
  return null;
}

type Source = string | AsyncIterable<Uint8Array | string>;

async function* chunksOf(source: Source): AsyncGenerator<string> {
  if (typeof source === "string") {
    yield source;
    return;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for await (const chunk of source) {
      yield typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    }
    yield decoder.decode();
  } catch (error) {
    if (error instanceof TypeError) {
      throw new CsvError("Le fichier n'est pas en UTF-8. Dans Excel : Enregistrer sous, puis « CSV UTF-8 (délimité par des virgules) ».");
    }
    throw error;
  }
}

export async function parseCsv(source: Source, limits: CsvLimits = DEFAULT_CSV_LIMITS): Promise<CsvTable> {
  let delimiter: string | null = null;
  let pending = "";
  let headers: string[] | null = null;
  const rows: CsvRow[] = [];

  // Parser state, carried from one chunk to the next.
  let field = "";
  let cells: string[] = [];
  let quoted = false;
  let closedQuote = false; // a quoted field just ended: only a separator, a line break or another quote may follow
  let fieldStartedQuoted = false;
  let skipLineFeed = false; // the previous character was CR: a following LF belongs to the same break
  let line = 1;
  let rowLine = 1;
  let quoteLine = 1;
  let any = false; // something other than a separator was seen in the current row

  const endField = () => {
    cells.push(field);
    field = "";
    quoted = false;
    closedQuote = false;
    fieldStartedQuoted = false;
  };

  const endRow = () => {
    endField();
    const blank = !any && cells.length === 1 && cells[0] === "";
    const row = cells;
    cells = [];
    any = false;
    if (blank) return;
    if (headers === null) {
      if (row.length > limits.maxColumns) throw new CsvError(`Trop de colonnes (${row.length}, maximum ${limits.maxColumns}).`, rowLine);
      headers = row;
    } else {
      if (rows.length >= limits.maxRows) throw new CsvError(`Trop de lignes (maximum ${limits.maxRows} par fichier) : découpez le fichier en plusieurs.`, rowLine);
      rows.push({ line: rowLine, cells: row });
    }
  };

  const consume = (text: string) => {
    const separator = delimiter as string;
    // Outside quotes only these characters need a decision; everything between them is copied in one slice.
    const special = new RegExp(`["\r\n${separator}]`, "g");
    const quoteOrBreak = /["\n]/g;
    let index = 0;

    while (index < text.length) {
      if (skipLineFeed) {
        skipLineFeed = false;
        if (text[index] === "\n") {
          index++;
          continue;
        }
      }

      if (quoted) {
        quoteOrBreak.lastIndex = index;
        const hit = quoteOrBreak.exec(text);
        const end = hit ? hit.index : text.length;
        if (end > index) field += text.slice(index, end);
        if (hit === null) {
          index = text.length;
        } else if (text[end] === '"') {
          quoted = false;
          closedQuote = true;
          index = end + 1;
        } else {
          line++;
          field += "\n";
          index = end + 1;
        }
        if (field.length > limits.maxFieldLength) {
          throw new CsvError(`Un champ dépasse ${limits.maxFieldLength} caractères : guillemet fermant manquant ?`, quoteLine);
        }
        continue;
      }

      const char = text[index];

      if (closedQuote) {
        if (char === '"') {
          // "" inside a quoted field is one literal quote.
          field += '"';
          quoted = true;
          closedQuote = false;
          index++;
          continue;
        }
        if (char !== separator && char !== "\n" && char !== "\r") {
          throw new CsvError("Du texte suit un guillemet fermant : mettez le champ entre guillemets et doublez les guillemets internes.", line);
        }
        closedQuote = false;
      }

      if (char === separator) {
        any = true;
        endField();
        index++;
      } else if (char === "\n" || char === "\r") {
        if (char === "\r") skipLineFeed = true;
        endRow();
        line++;
        rowLine = line;
        index++;
      } else if (char === '"' && field === "" && !fieldStartedQuoted) {
        quoted = true;
        fieldStartedQuoted = true;
        any = true;
        quoteLine = line;
        index++;
      } else {
        // Plain text up to the next special character. A stray quote inside an unquoted field is text too.
        any = true;
        special.lastIndex = index + 1;
        const hit = special.exec(text);
        const end = hit ? hit.index : text.length;
        field += text.slice(index, end);
        index = end;
        if (field.length > limits.maxFieldLength) throw new CsvError(`Un champ dépasse ${limits.maxFieldLength} caractères.`, line);
      }
    }
  };

  let first = true;
  for await (let chunk of chunksOf(source)) {
    if (first) {
      // A byte-order mark is not part of the first column's name. (A stream decoder already drops it; a string keeps it.)
      chunk = chunk.replace(/^\uFEFF/, "");
      first = false;
    }
    if (delimiter === null) {
      pending += chunk;
      const firstLine = firstRecord(pending);
      if (firstLine === null && pending.length < 1_000_000) continue;
      delimiter = detectDelimiter(firstLine ?? pending.slice(0, 100_000));
      const text = pending;
      pending = "";
      consume(text);
    } else {
      consume(chunk);
    }
  }
  if (delimiter === null) {
    delimiter = detectDelimiter(pending);
    consume(pending);
  }

  if (quoted) throw new CsvError("Un guillemet n'est jamais refermé.", quoteLine);
  if (any || field !== "" || cells.length > 0) endRow();
  if (headers === null) throw new CsvError("Le fichier est vide : la première ligne doit contenir les noms des colonnes.");
  return { delimiter, headers, rows };
}
