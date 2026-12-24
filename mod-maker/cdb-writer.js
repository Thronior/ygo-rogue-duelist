// EDOPro card database (.cdb) writer: builds the SQLite 3 file bytes directly, so the Maker needs no sql.js/wasm download.
// Format reference: https://www.sqlite.org/fileformat2.html. Writes a fresh, fully packed file: no freelist, no WAL, no indexes
// (both tables key on an INTEGER PRIMARY KEY, which SQLite keeps as the rowid without an index).
// Used only by edopro.js, for the "export as an EDOPro expansion" ZIP (expansions/<id>.cdb). It is not part of the
// game's mod.json format: the game's own mod loader reads cards/cards.json, never a .cdb.

// Page size in bytes (written into the header at offset 16).
const PAGE = 4096,
  U = PAGE; // no reserved bytes, so usable size = page size
// SQLite's payload limits for a table leaf cell: a longer record spills into overflow pages.
const MAX_LOCAL = U - 35; // table leaf: largest payload kept fully on the page
const MIN_LOCAL = Math.floor(((U - 12) * 32) / 255) - 23;
// The two tables EDOPro expects, with the exact CREATE statements it (and sqlite_master) record.
const DATAS_SQL =
  "CREATE TABLE datas(id integer primary key,ot integer,alias integer,setcode integer,type integer,atk integer,def integer,level integer,race integer,attribute integer,category integer)";
const TEXTS_SQL =
  "CREATE TABLE texts(id integer primary key,name text,desc text," +
  Array.from({ length: 16 }, (_, i) => `str${i + 1} text`).join(",") +
  ")";
// Column order of the datas table after id; must match DATAS_SQL. Values come from a card row's fields of the same name
// (ot, alias, setcode, type, atk, def, level, race, attribute, category: EDOPro's numeric card data).
const DATA_COLS = [
  "ot",
  "alias",
  "setcode",
  "type",
  "atk",
  "def",
  "level",
  "race",
  "attribute",
  "category",
];
const utf8 = new TextEncoder();
// The database header at the start of page 1, in bytes.
const DATABASE_HEADER_SIZE = 100;
// B-tree page types (first byte of a page header), and the page header sizes: an interior page adds the right-most
// child's page number.
const LEAF_TABLE_PAGE = 0x0d;
const INTERIOR_TABLE_PAGE = 0x05;
const LEAF_HEADER_SIZE = 8;
const INTERIOR_HEADER_SIZE = 12;
// Record serial types: NULL, the integers 0 and 1 stored with no bytes, and 64-bit integer. Text is 13 + 2 * length.
const SERIAL_NULL = 0;
const SERIAL_ZERO = 8;
const SERIAL_ONE = 9;
const SERIAL_INT64 = 6;
const SERIAL_TEXT_BASE = 13;
// An overflow page starts with the 4-byte number of the next one.
const OVERFLOW_POINTER_SIZE = 4;
// "SQLite version number" in the header: 3.46.0.
const SQLITE_VERSION = 3046000;

// SQLite varints are big-endian 7-bit groups; the 9th byte carries a full 8 bits so any 64-bit value fits.
// (A value of 57 bits or more takes all 9 bytes.) Returns the bytes as an array of numbers.
function varint(value) {
  let rest = BigInt.asUintN(64, BigInt(value));
  if (rest >> 56n) {
    const out = new Array(9);
    out[8] = Number(rest & 0xffn);
    rest >>= 8n;
    for (let i = 7; i >= 0; i--) {
      out[i] = Number(rest & 0x7fn) | 0x80;
      rest >>= 7n;
    }
    return out;
  }
  const out = [Number(rest & 0x7fn)];
  rest >>= 7n;
  while (rest) {
    out.unshift(Number(rest & 0x7fn) | 0x80);
    rest >>= 7n;
  }
  return out;
}
// Any number-like value -> BigInt (non-numbers become 0, fractions are cut off).
const toInt = (value) =>
  typeof value === "bigint"
    ? BigInt.asIntN(64, value)
    : BigInt(Math.trunc(Number(value) || 0));

// Smallest integer serial type, as SQLite itself picks (8/9 = literal 0/1, allowed from schema format 4).
// Returns [serial type, bytes].
function intField(value) {
  value = toInt(value);
  if (value === 0n) return [SERIAL_ZERO, []];
  if (value === 1n) return [SERIAL_ONE, []];
  // [serial type, its size in bytes]
  for (const [serialType, bytes] of [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 6],
  ]) {
    const limit = 1n << BigInt(bytes * 8 - 1);
    if (value >= -limit && value < limit)
      return [serialType, bigEndian(value, bytes)];
  }
  return [SERIAL_INT64, bigEndian(value, 8)];
}
// Big-endian two's-complement bytes of value, `bytes` long.
function bigEndian(value, bytes) {
  const out = new Array(bytes);
  let rest = BigInt.asUintN(bytes * 8, value);
  for (let i = bytes - 1; i >= 0; i--) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

// A record: header (its own size, then serial types) followed by the values. Values: null, integer (number/BigInt) or string.
function record(values) {
  const types = [],
    bodies = [];
  for (const value of values) {
    if (value === null) {
      types.push(SERIAL_NULL);
      continue;
    }
    if (typeof value === "string") {
      const bytes = utf8.encode(value);
      types.push(2 * bytes.length + SERIAL_TEXT_BASE);
      bodies.push(bytes);
      continue;
    }
    const [serialType, bytes] = intField(value);
    types.push(serialType);
    bodies.push(bytes);
  }
  const typeBytes = types.flatMap(varint);
  let headerSize = typeBytes.length + 1;
  // The header size counts its own varint.
  while (varint(headerSize).length + typeBytes.length !== headerSize)
    headerSize = varint(headerSize).length + typeBytes.length;
  const size =
      headerSize + bodies.reduce((sum, bytes) => sum + bytes.length, 0),
    out = new Uint8Array(size);
  let offset = 0;
  for (const bytes of [varint(headerSize), typeBytes, ...bodies]) {
    out.set(bytes, offset);
    offset += bytes.length;
  }
  return out;
}

// cards: rows like {id, ot, alias, setcode (BigInt allowed: four 16-bit set codes), type, atk, def, level, race,
// attribute, category, name, desc, strings[16]} (edopro.js builds them in cdbRow). Returns the .cdb file bytes.
// Throws on a duplicate id.
export function writeCdb(cards) {
  const pages = [null]; // pages[n] = bytes of page n (1-based, like SQLite)
  // Adds an empty page and returns its number.
  const newPage = () => (pages.push(new Uint8Array(PAGE)), pages.length - 1);

  // Table leaf cell: payload size, rowid, the part that fits locally, then the first overflow page. P (payload size),
  // K and U are the names the SQLite file format document uses.
  function leafCell(rowid, payload) {
    const P = payload.length;
    let local = P;
    if (P > MAX_LOCAL) {
      const K = MIN_LOCAL + ((P - MIN_LOCAL) % (U - 4));
      local = K <= MAX_LOCAL ? K : MIN_LOCAL;
    }
    const head = [...varint(P), ...varint(rowid)],
      cell = new Uint8Array(
        head.length + local + (local < P ? OVERFLOW_POINTER_SIZE : 0),
      );
    cell.set(head);
    cell.set(payload.subarray(0, local), head.length);
    if (local < P) {
      // Overflow pages: 4-byte next-page pointer, then U-4 payload bytes; the chain is allocated in order so each links to the next.
      let first = 0,
        previousPage = null;
      for (let offset = local; offset < P; offset += U - 4) {
        const pageNumber = newPage();
        if (previousPage)
          new DataView(previousPage.buffer).setUint32(0, pageNumber);
        else first = pageNumber;
        pages[pageNumber].set(
          payload.subarray(offset, Math.min(P, offset + U - 4)),
          OVERFLOW_POINTER_SIZE,
        );
        previousPage = pages[pageNumber];
      }
      new DataView(cell.buffer).setUint32(
        cell.length - OVERFLOW_POINTER_SIZE,
        first,
      );
    }
    return cell;
  }

  // Lays out one b-tree page: header, cell pointers in key order, cells packed from the end so there is no free space to account for.
  // Page header: +0 page type, +3 cell count, +5 start of the cell area, +8 right-most child (interior pages only).
  // Page 1's header comes after the database header.
  function writePage(pageNumber, leaf, cells, right = 0) {
    const page = pages[pageNumber],
      view = new DataView(page.buffer),
      headerOffset = pageNumber === 1 ? DATABASE_HEADER_SIZE : 0;
    let end = PAGE;
    cells.forEach((cell, i) => {
      end -= cell.length;
      page.set(cell, end);
      view.setUint16(
        headerOffset + (leaf ? LEAF_HEADER_SIZE : INTERIOR_HEADER_SIZE) + 2 * i,
        end,
      );
    });
    page[headerOffset] = leaf ? LEAF_TABLE_PAGE : INTERIOR_TABLE_PAGE;
    view.setUint16(headerOffset + 3, cells.length);
    view.setUint16(headerOffset + 5, end);
    if (!leaf) view.setUint32(headerOffset + 8, right);
  }

  // Builds a table b-tree bottom-up and puts its top node in the root page reserved up front (sqlite_master needs the number first).
  function buildTable(root, rows) {
    // Bytes a leaf page has for cells and their 2-byte pointers.
    const room = PAGE - 8;
    let level = [],
      cells = [],
      used = 0;
    const flush = () => {
      if (cells.length) level.push({ cells, key: cells.key });
      cells = [];
      used = 0;
    };
    for (const { rowid, payload } of rows) {
      const cell = leafCell(rowid, payload);
      if (used + cell.length + 2 > room) flush();
      cells.push(cell);
      cells.key = rowid;
      used += cell.length + 2;
    }
    flush();
    if (level.length <= 1) {
      writePage(root, true, level[0]?.cells || []);
      return;
    }
    level = level.map((leafPage) => {
      const pageNumber = newPage();
      writePage(pageNumber, true, leafPage.cells);
      return { page: pageNumber, key: leafPage.key };
    });
    for (;;) {
      // Interior nodes: one cell (left child, its largest key) per child except the last, which is the right-most pointer.
      // Children are spread evenly, so no interior page is left holding a lone child.
      // Children per interior page: a cell is a 2-byte pointer, a 4-byte page number and the key's varint.
      const perPage = Math.floor(
        (PAGE - 12) /
          (2 + 4 + Math.max(...level.map((child) => varint(child.key).length))),
      );
      const groups = Math.ceil(level.length / perPage),
        top = groups === 1,
        next = [];
      for (let group = 0, i = 0; group < groups; group++) {
        const take = Math.floor((level.length - i) / (groups - group)),
          children = level.slice(i, i + take);
        i += take;
        const interiorCells = children.slice(0, -1).map((child) => {
          const keyBytes = varint(child.key),
            cell = new Uint8Array(4 + keyBytes.length);
          new DataView(cell.buffer).setUint32(0, child.page);
          cell.set(keyBytes, 4);
          return cell;
        });
        const pageNumber = top ? root : newPage();
        writePage(pageNumber, false, interiorCells, children.at(-1).page);
        next.push({ page: pageNumber, key: children.at(-1).key });
      }
      if (top) return;
      level = next;
    }
  }

  const sorted = [...cards].sort((a, b) => Number(a.id) - Number(b.id));
  for (let i = 1; i < sorted.length; i++)
    if (Number(sorted[i].id) === Number(sorted[i - 1].id))
      throw new Error(`Duplicate card id ${sorted[i].id}`);

  newPage(); // reserves page 1 for sqlite_master
  const datasRoot = newPage(),
    textsRoot = newPage(); // page 1 = sqlite_master; table roots get fixed numbers
  // The id column aliases the rowid, so SQLite stores it as NULL in the record.
  buildTable(
    datasRoot,
    sorted.map((card) => ({
      rowid: Number(card.id),
      payload: record([null, ...DATA_COLS.map((column) => card[column] ?? 0)]),
    })),
  );
  buildTable(
    textsRoot,
    sorted.map((card) => ({
      rowid: Number(card.id),
      payload: record([
        null,
        String(card.name ?? ""),
        String(card.desc ?? ""),
        ...Array.from({ length: 16 }, (_, i) =>
          String(card.strings?.[i] ?? ""),
        ),
      ]),
    })),
  );
  writePage(1, true, [
    leafCell(1, record(["table", "datas", "datas", datasRoot, DATAS_SQL])),
    leafCell(2, record(["table", "texts", "texts", textsRoot, TEXTS_SQL])),
  ]);

  // Database header (first 100 bytes of page 1).
  const firstPage = pages[1],
    view = new DataView(firstPage.buffer);
  firstPage.set(utf8.encode("SQLite format 3\0"));
  view.setUint16(16, PAGE);
  firstPage[18] = 1;
  firstPage[19] = 1; // legacy journal mode (no WAL)
  firstPage[21] = 64;
  firstPage[22] = 32;
  firstPage[23] = 32; // payload fractions: fixed by the format
  view.setUint32(24, 1); // file change counter
  view.setUint32(28, pages.length - 1); // size in pages; trusted only because 92 matches 24
  view.setUint32(40, 1); // schema cookie
  view.setUint32(44, 4); // schema format 4 (needed for serial types 8/9)
  view.setUint32(56, 1); // UTF-8
  view.setUint32(92, 1); // "version-valid-for": the change counter (24) the size at 28 belongs to
  view.setUint32(96, SQLITE_VERSION); // version of SQLite that "wrote" the file (3.46.0)

  const out = new Uint8Array((pages.length - 1) * PAGE);
  for (let pageNumber = 1; pageNumber < pages.length; pageNumber++)
    out.set(pages[pageNumber], (pageNumber - 1) * PAGE);
  return out;
}
