"""The duel engine: ocgcore-wasm (EDOPro's ocgcore built for the web, by n1xx1), pinned to one npm release, plus the
small fixes this game makes to its JavaScript wrapper.

android/web/vendor/package is generated from the pinned npm package and the patches below; it is not in git. The
package is downloaded once into third_party/.cache and checked against its npm checksum (`integrity`), so a build
always gets exactly this version. The WebAssembly engine (lib/*.wasm) is used as published; only dist/index.js, the
wrapper that reads and writes the engine's messages, is patched.

Which engine this is: ocgcore-wasm 0.1.2 was published from github.com/n1xx1/ocgcore-wasm commit 9f36452
(2026-04-13), which builds EDOPro's core github.com/edo9300/ygopro-core at commit 8e5f4e4f0ab6b8ca750e8e1c91c1a58f407e3272.
Newer releases exist (0.1.7 on 2026-11-17); ocgcore-wasm fixed the select sum message itself after 0.1.2 (1dabded).

To move to a newer release: set VERSION and INTEGRITY (from https://registry.npmjs.org/ocgcore-wasm), run this tool,
and fix any patch it reports as no longer matching (the release may already contain the fix: then drop it).

Usage: py -3 tools/ocgcore_package.py   (writes android/web/vendor/package)
"""

import base64
import hashlib
import io
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.2"
INTEGRITY = "sha512-Zgjx2xIf2RJf1gjvHGR8lvcLRfw54Cq48QFMOrOxtt3SeAf+/h58IbVNoYpZbK7O5O23GCwLeNqS4T6zODHpWA=="
URL = f"https://registry.npmjs.org/ocgcore-wasm/-/ocgcore-wasm-{VERSION}.tgz"
CACHE = ROOT / f"third_party/.cache/ocgcore-wasm-{VERSION}.tgz"
TARGET = ROOT / "android/web/vendor/package"
# Source maps and TypeScript declarations are not shipped.
SKIPPED_SUFFIXES = (".map", ".ts")

# Fixes to dist/index.js, applied in order: (why, exact text in the package, replacement). Each text must occur
# exactly once, so a new release that changed the code fails loudly instead of being patched in the wrong place.
PATCHES = [
    (
        "Card queries: counters come as (counter type, count) pairs; store counters[type] = count (the package swapped them).",
        "t.counters[a]=c}}else if(s===u.OWNER&&o===1)t.owner=e.u8()",
        "t.counters[c]=a}}else if(s===u.OWNER&&o===1)t.owner=e.u8()",
    ),
    (
        "Select sum: the core sends the cards that must be selected first, and each card's place as a full location record.",
        "type:t,player:e.u8(),select_max:e.u8(),amount:e.u32(),min:e.u32(),max:e.u32(),selects:Array.from({length:e.u32()},()=>({code:e.u32(),controller:e.u8(),location:e.u8(),sequence:e.u32(),amount:e.u32()})),selects_must:Array.from({length:e.u32()},()=>({code:e.u32(),controller:e.u8(),location:e.u8(),sequence:e.u32(),amount:e.u32()",
        "type:t,player:e.u8(),select_max:e.u8(),amount:e.u32(),min:e.u32(),max:e.u32(),selects_must:Array.from({length:e.u32()},()=>({code:e.u32(),...p(e),amount:e.u32()})),selects:Array.from({length:e.u32()},()=>({code:e.u32(),...p(e),amount:e.u32()",
    ),
    (
        "Shuffle set cards: the core sends the location, a one-byte count, then every old place, then every new place.",
        "case 36:return{type:t,location:e.u8(),cards:Array.from({length:e.u32()},()=>({from:p(e),to:p(e)}))};case 37:return{type:t",
        "case 36:{const location=e.u8(),count=e.u8(),from=Array.from({length:count},()=>p(e)),to=Array.from({length:count},()=>p(e));return{type:t,location,cards:from.map((f,i)=>({from:f,to:to[i]}))}}case 37:return{type:t",
    ),
    (
        "Sort answers are the order bytes alone, with no length byte in front.",
        "t.i8(-1);break}t.i8(e.order.length);for(let r of e.order)t.i8(r)",
        "t.i8(-1);break}for(let r of e.order)t.i8(r)",
    ),
    (
        "createDuel: always restores the stack (try/finally) ...",
        "let T=c.stackSave(),R=c.stackAlloc(4),m=c.stackAlloc(104);if(Y(a(m),{...E,ptrSize:4,cardReader:0,cardReaderPayload:i,cardReaderDone:0,cardReaderDonePayload:0,errorHandler:0,errorHandlerPayload:i,scriptReader:0,scriptReaderPayload:i,enableUnsafeLibraries:!0",
        "let T=c.stackSave(),ok=false;try{let R=c.stackAlloc(4),m=c.stackAlloc(104);Y(a(m),{...E,ptrSize:4,cardReader:0,cardReaderPayload:i,cardReaderDone:0,cardReaderDonePayload:0,errorHandler:0,errorHandlerPayload:i,scriptReader:0,scriptReaderPayload:i,enableUnsafeLibraries:!0",
    ),
    (
        "... and checks the create result as its own statement ...",
        "...E,ptrSize:4,cardReader:0,cardReaderPayload:i,cardReaderDone:0,cardReaderDonePayload:0,errorHandler:0,errorHandlerPayload:i,scriptReader:0,scriptReaderPayload:i,enableUnsafeLibraries:!0}),c._ocgapiCreateDuel(R,m)!=0)return null",
        "...E,ptrSize:4,cardReader:0,cardReaderPayload:i,cardReaderDone:0,cardReaderDonePayload:0,errorHandler:0,errorHandlerPayload:i,scriptReader:0,scriptReaderPayload:i,enableUnsafeLibraries:!0});if(c._ocgapiCreateDuel(R,m)!=0)return null",
    ),
    (
        "... remembers its callback id in the handle, forgets the callbacks if creation failed, and adds destroyDuel(handle), which frees the duel and its callbacks (the package kept them forever).",
        'let h=c.getValue(R,"i32");return c.stackRestore(T),{[D]:h}},duelNewCard({[D]:E',
        'let h=c.getValue(R,"i32");ok=true;return{[D]:h,callbackId:i}}finally{c.stackRestore(T);if(!ok)O.delete(i)}},destroyDuel(handle){if(handle.callbackId==null)return;try{c._ocgapiDestroyDuel(handle[D])}finally{O.delete(handle.callbackId);handle.callbackId=null}},duelNewCard({[D]:E',
    ),
    (
        "Each message keeps its raw bytes as a hidden `wire` property (replays and the native-client bridge read them).",
        "let i=a.i32(),T=a.sub(i),R=te(T);if(!R){T.reset(),console.warn(`failed to parse a message: ${T.u8()",
        'let i=a.i32(),T=a.sub(i),wire=Array.from(new Uint8Array(T.view.buffer,T.view.byteOffset,T.view.byteLength)),R=te(T);if(R)Object.defineProperty(R,"wire",{value:wire,enumerable:false});if(!R){T.reset(),console.warn(`failed to parse a message: ${T.u8()',
    ),
    (
        "duelSetResponse sends raw response bytes as they are when given {nativeBytes} (replayed native answers).",
        "[D]:o},s){let r=ce(s),O=e.stackSave(),c=e.stackAlloc(r.length)",
        "[D]:o},s){let r=s.nativeBytes?Uint8Array.from(s.nativeBytes):ce(s),O=e.stackSave(),c=e.stackAlloc(r.length)",
    ),
    (
        "Location queries keep their raw bytes as a hidden `wire` property.",
        'let E=e.stackAlloc(4),i=e._ocgapiDuelQueryLocation(o,E,a),T=e.getValue(E,"i32"),R=new F(t(i,T));return j(R)}finally{e.stackRestore(O)',
        'let E=e.stackAlloc(4),i=e._ocgapiDuelQueryLocation(o,E,a),T=e.getValue(E,"i32"),R=new F(t(i,T));let result=j(R);Object.defineProperty(result,"wire",{value:Array.from(new Uint8Array(R.view.buffer,R.view.byteOffset,R.view.byteLength)),enumerable:false});return result}finally{e.stackRestore(O)',
    ),
    (
        "Field queries keep their raw bytes in `wire`.",
        'let r=e.stackAlloc(4),O=e._ocgapiDuelQueryField(o,r),c=e.getValue(r,"i32"),a=new F(t(O,c));return v(a)}finally{e.stackRestore(s)',
        'let r=e.stackAlloc(4),O=e._ocgapiDuelQueryField(o,r),c=e.getValue(r,"i32"),a=new F(t(O,c));let result=v(a);result.wire=Array.from(new Uint8Array(a.view.buffer,a.view.byteOffset,a.view.byteLength));return result}finally{e.stackRestore(s)',
    ),
    (
        "The native-client bridge: decode and encode with the same protocol code as the WASM client.",
        "\n//# sourceMappingURL=index.js.map\n",
        "\n//# sourceMappingURL=index.js.map\n\n// Shadow Run native-client bridge, sharing the protocol codec with the WASM client.\nexport function decodeNativeMessage(bytes){return te(new F(new DataView(Uint8Array.from(bytes).buffer)))}\nexport function decodeNativeQuery(bytes){return j(new F(new DataView(Uint8Array.from(bytes).buffer)))}\nexport function encodeNativeResponse(response){return Array.from(ce(response))}\n",
    ),
]


def package_bytes():
    """The npm tarball, downloaded once and checked against INTEGRITY."""
    if not CACHE.is_file():
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(URL, timeout=120) as response:
            data = response.read()
        CACHE.write_bytes(data)
    data = CACHE.read_bytes()
    algorithm, expected = INTEGRITY.split("-", 1)
    actual = base64.b64encode(hashlib.new(algorithm, data).digest()).decode()
    if actual != expected:
        CACHE.unlink()
        raise RuntimeError(
            f"ocgcore-wasm {VERSION}: checksum mismatch, download removed; run again"
        )
    return data


def patched_index(text):
    """dist/index.js with PATCHES applied."""
    for why, old, new in PATCHES:
        if text.count(old) != 1:
            raise RuntimeError(
                f"ocgcore-wasm patch no longer matches exactly once: {why}"
            )
        text = text.replace(old, new)
    return text


def files():
    """{path inside android/web/vendor/package: bytes} of the patched package."""
    found = {}
    with tarfile.open(fileobj=io.BytesIO(package_bytes()), mode="r:gz") as archive:
        for member in archive.getmembers():
            name = member.name.removeprefix("package/")
            if (
                not member.isfile()
                or name.endswith(SKIPPED_SUFFIXES)
                or ".." in name.split("/")
            ):
                continue
            data = archive.extractfile(member).read()
            if name == "dist/index.js":
                data = patched_index(data.decode("utf8")).encode("utf8")
            found[name] = data
    return found


def write():
    """Writes android/web/vendor/package (changed files only) and returns how many files were written."""
    written = 0
    for name, data in files().items():
        target = TARGET / name
        if not target.is_file() or target.read_bytes() != data:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            written += 1
    return written


if __name__ == "__main__":
    print(
        f"ocgcore-wasm {VERSION}: {write()} files written to {TARGET.relative_to(ROOT).as_posix()}"
    )
