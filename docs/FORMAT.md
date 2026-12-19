# BLT1 wire format — candidate, not LTS
All integers little-endian except canonical unsigned LEB128 lengths inside transforms (uint32; max 5 bytes). Files sorted lexicographically by UTF-8 bytes. No filesystem metadata. No timestamps or upstream provenance embedded; optional encoder backends produce compatible archives. All limits in src/codec.mjs.

Archive = 8 bytes magic (hex 42 4c 54 31 0d 0a 1a 0a), u32 manifest length, UTF-8 JSON manifest, chunk frames in ID order, 32 byte SHA-256 digest of all prior bytes. Manifest {v:1, files:[{name,size,sha256,refs:[chunk ID...]}], chunks:N}. Each frame = u8 mode + u32 original length + u32 payload length + payload. Chunk length 1..65,536; payload <= original; refs recover exact bytes; all unique chunks must be used. Each file hash must match. Archive digest is corruption detection, not authentication; a malicious sender can recompute it. No encryption. Decoder refuses excessive lengths, trailing bytes, invalid path, missing refs, unused chunks, invalid IDs, noncanonical T5 padding. It validates before extraction.
 
| ID | transform | subsequent codec |
|---:|---|---|
|0|none|raw|
|1|none|raw DEFLATE|
|2|none|Brotli|
|3,4|B27/T5 runs|DEFLATE/Brotli|
|5,6|T5 token dictionary|DEFLATE/Brotli|
|7,8|delta previous unique chunk|DEFLATE/Brotli|
|9|B27/T5 runs|raw|
|10|T5 token dictionary|raw|
|11|delta previous unique chunk|raw|
|12,13|fixed VI-T5 alphabet|DEFLATE/Brotli|
|14|fixed VI-T5 alphabet|raw|

B27/T5: segments uvarint (2*original byte length + tag), tag=0 literal bytes; tag=1 B27 ascii lowercase a-z / space → 3 trits per char, 5 trits per canonical T5 byte. Last group zero-digit pads (-1). Reject bytes 243..255 and nonzero padded digits. Count = byte length of ASCII decoded span, T5 byte length ceil(3*count/5). Entire segment sequence covers exact original.
Dictionary: uvarint count 1..243; then repeated uvarint length + exact original bytes. IDs 0..242 in canonical T5 domain; 243 escape followed by uvarint len and literal bytes; 244..255 invalid. Original dictionary bytes include decomposed forms, case, whitespace, punctuation. No reverse oracle required. CVNSS only affects optional ordering, not format or semantics. IDs are a 5-trit domain, not an additional compression guarantee; dictionary compression gain depends on data redundancy.
Delta: uvarint common prefix count + uvarint common suffix count + literal middle. Both spans refer to previous unique decoded chunk. Nonoverlapping; reconstructed size exact. No recursive decompression; all previous bytes cached within fixed total bound.

VI-T5 v0.1.1: alphabet insertion-order unique: printable ASCII U+0020..U+007E, TAB U+0009, LF U+000A, CR U+000D, then the exact string below, then its uppercase using Unicode simple uppercase (all listed characters have single-scalar uppercase). First occurrence wins. Total 232 symbols. Byte 0..231 gives one exact scalar's UTF-8 bytes. Byte 243 is escape + uvarint raw UTF-8 byte length + bytes, 232..242 and 244..255 rejected. No normalization of the input. Chunk boundary can split UTF-8; in that case encoder does not select this transform. Example table source:
```text
aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵđ
```
Earlier v0.1.0 candidate decoders reject the new mode IDs; candidate format not frozen. No mode is emitted unless smaller than competing candidates.
