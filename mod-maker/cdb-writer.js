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
  'CREATE TABLE datas(id integer primary key,ot integer,alias integer,setcode integer,type integer,atk integer,def integer,level integer,race integer,attribute integer,category integer)';
const TEXTS_SQL =
  'CREATE TABLE texts(id integer primary key,name text,desc text,' +
  Array.from({ length: 16 }, (_, i) => `str${i + 1} text`).join(',') +
  ')';
// Column order of the datas table after id; must match DATAS_SQL. Values come from a card row's fields of the same name
// (ot, alias, setcode, type, atk, def, level, race, attribute, category: EDOPro's numeric card data).
const DATA_COLS = ['ot', 'alias', 'setcode', 'type', 'atk', 'def', 'level', 'race', 'attribute', 'category'];
const utf8 = new TextEncoder();

// SQLite varints are big-endian 7-bit groups; the 9th byte carries a full 8 bits so any 64-bit value fits.
function varint(v) {
  let n = BigInt.asUintN(64, BigInt(v));
  if (n >> 56n) {
    const out = new Array(9);
    out[8] = Number(n & 0xffn);
    n >>= 8n;
    for (let i = 7; i >= 0; i--) {
      out[i] = Number(n & 0x7fn) | 0x80;
      n >>= 7n;
    }
    return out;
  }
  const out = [Number(n & 0x7fn)];
  n >>= 7n;
  while (n) {
    out.unshift(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  return out;
}
// Any number-like value -> BigInt (non-numbers become 0, fractions are cut off).
const toInt = v => (typeof v === 'bigint' ? BigInt.asIntN(64, v) : BigInt(Math.trunc(Number(v) || 0)));

// Smallest integer serial type, as SQLite itself picks (8/9 = literal 0/1, allowed from schema format 4).
function intField(v) {
  v = toInt(v);
  if (v === 0n) return [8, []];
  if (v === 1n) return [9, []];
  for (const [t, bytes] of [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 6]
  ]) {
    const lim = 1n << BigInt(bytes * 8 - 1);
    if (v >= -lim && v < lim) return [t, be(v, bytes)];
  }
  return [6, be(v, 8)];
}
// Big-endian two's-complement bytes of v, `bytes` long.
function be(v, bytes) {
  const out = new Array(bytes);
  let n = BigInt.asUintN(bytes * 8, v);
  for (let i = bytes - 1; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

// A record: header (its own size, then serial types) followed by the values. Values: null, integer (number/BigInt) or string.
function record(values) {
  const types = [],
    bodies = [];
  for (const v of values) {
    if (v === null) {
      types.push(0);
      continue;
    }
    if (typeof v === 'string') {
      const b = utf8.encode(v);
      types.push(2 * b.length + 13);
      bodies.push(b);
      continue;
    }
    const [t, b] = intField(v);
    types.push(t);
    bodies.push(b);
  }
  const typeBytes = types.flatMap(varint);
  let hsz = typeBytes.length + 1;
  while (varint(hsz).length + typeBytes.length !== hsz) hsz = varint(hsz).length + typeBytes.length; // header size counts its own varint
  const size = hsz + bodies.reduce((s, b) => s + b.length, 0),
    out = new Uint8Array(size);
  let o = 0;
  for (const b of [varint(hsz), typeBytes, ...bodies]) {
    out.set(b, o);
    o += b.length;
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

  // Table leaf cell: payload size, rowid, the part that fits locally, then the first overflow page.
  function leafCell(rowid, payload) {
    const P = payload.length;
    let local = P;
    if (P > MAX_LOCAL) {
      const K = MIN_LOCAL + ((P - MIN_LOCAL) % (U - 4));
      local = K <= MAX_LOCAL ? K : MIN_LOCAL;
    }
    const head = [...varint(P), ...varint(rowid)],
      cell = new Uint8Array(head.length + local + (local < P ? 4 : 0));
    cell.set(head);
    cell.set(payload.subarray(0, local), head.length);
    if (local < P) {
      // Overflow pages: 4-byte next-page pointer, then U-4 payload bytes; the chain is allocated in order so each links to the next.
      let first = 0,
        prev = null;
      for (let o = local; o < P; o += U - 4) {
        const n = newPage();
        if (prev) new DataView(prev.buffer).setUint32(0, n);
        else first = n;
        pages[n].set(payload.subarray(o, Math.min(P, o + U - 4)), 4);
        prev = pages[n];
      }
      new DataView(cell.buffer).setUint32(cell.length - 4, first);
    }
    return cell;
  }

  // Lays out one b-tree page: header, cell pointers in key order, cells packed from the end so there is no free space to account for.
  function writePage(n, leaf, cells, right = 0) {
    const p = pages[n],
      dv = new DataView(p.buffer),
      h = n === 1 ? 100 : 0;
    let end = PAGE;
    cells.forEach((c, i) => {
      end -= c.length;
      p.set(c, end);
      dv.setUint16(h + (leaf ? 8 : 12) + 2 * i, end);
    });
    p[h] = leaf ? 0x0d : 0x05;
    dv.setUint16(h + 3, cells.length);
    dv.setUint16(h + 5, end);
    if (!leaf) dv.setUint32(h + 8, right);
  }

  // Builds a table b-tree bottom-up and puts its top node in the root page reserved up front (sqlite_master needs the number first).
  function buildTable(root, rows) {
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
      const c = leafCell(rowid, payload);
      if (used + c.length + 2 > room) flush();
      cells.push(c);
      cells.key = rowid;
      used += c.length + 2;
    }
    flush();
    if (level.length <= 1) {
      writePage(root, true, level[0]?.cells || []);
      return;
    }
    level = level.map(l => {
      const n = newPage();
      writePage(n, true, l.cells);
      return { page: n, key: l.key };
    });
    for (;;) {
      // Interior nodes: one cell (left child, its largest key) per child except the last, which is the right-most pointer.
      // Children are spread evenly, so no interior page is left holding a lone child.
      const per = Math.floor((PAGE - 12) / (2 + 4 + Math.max(...level.map(c => varint(c.key).length))));
      const groups = Math.ceil(level.length / per),
        top = groups === 1,
        next = [];
      for (let g = 0, i = 0; g < groups; g++) {
        const take = Math.floor((level.length - i) / (groups - g)),
          kids = level.slice(i, i + take);
        i += take;
        const icells = kids.slice(0, -1).map(k => {
          const v = varint(k.key),
            c = new Uint8Array(4 + v.length);
          new DataView(c.buffer).setUint32(0, k.page);
          c.set(v, 4);
          return c;
        });
        const n = top ? root : newPage();
        writePage(n, false, icells, kids.at(-1).page);
        next.push({ page: n, key: kids.at(-1).key });
      }
      if (top) return;
      level = next;
    }
  }

  const sorted = [...cards].sort((a, b) => Number(a.id) - Number(b.id));
  for (let i = 1; i < sorted.length; i++)
    if (Number(sorted[i].id) === Number(sorted[i - 1].id)) throw new Error(`Duplicate card id ${sorted[i].id}`);

  newPage(); // reserves page 1 for sqlite_master
  const datasRoot = newPage(),
    textsRoot = newPage(); // page 1 = sqlite_master; table roots get fixed numbers
  // The id column aliases the rowid, so SQLite stores it as NULL in the record.
  buildTable(
    datasRoot,
    sorted.map(c => ({ rowid: Number(c.id), payload: record([null, ...DATA_COLS.map(k => c[k] ?? 0)]) }))
  );
  buildTable(
    textsRoot,
    sorted.map(c => ({
      rowid: Number(c.id),
      payload: record([
        null,
        String(c.name ?? ''),
        String(c.desc ?? ''),
        ...Array.from({ length: 16 }, (_, i) => String(c.strings?.[i] ?? ''))
      ])
    }))
  );
  writePage(1, true, [
    leafCell(1, record(['table', 'datas', 'datas', datasRoot, DATAS_SQL])),
    leafCell(2, record(['table', 'texts', 'texts', textsRoot, TEXTS_SQL]))
  ]);

  // Database header (first 100 bytes of page 1).
  const p1 = pages[1],
    dv = new DataView(p1.buffer);
  p1.set(utf8.encode('SQLite format 3\0'));
  dv.setUint16(16, PAGE);
  p1[18] = 1;
  p1[19] = 1; // legacy journal mode (no WAL)
  p1[21] = 64;
  p1[22] = 32;
  p1[23] = 32; // payload fractions: fixed by the format
  dv.setUint32(24, 1); // file change counter
  dv.setUint32(28, pages.length - 1); // size in pages; trusted only because 92 matches 24
  dv.setUint32(40, 1); // schema cookie
  dv.setUint32(44, 4); // schema format 4 (needed for serial types 8/9)
  dv.setUint32(56, 1); // UTF-8
  dv.setUint32(92, 1);
  dv.setUint32(96, 3046000); // version of SQLite that "wrote" the file (3.46.0)

  const out = new Uint8Array((pages.length - 1) * PAGE);
  for (let n = 1; n < pages.length; n++) out.set(pages[n], (n - 1) * PAGE);
  return out;
}
