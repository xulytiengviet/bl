# BL development gates
- v0.1.1: VI-T5 fixed Vietnamese alphabet, original chunker, reference decoder, adaptive codec, executable TritLang policy/T5, optional real CDCABI / CVNSS oracle, local tests.
- v0.2: purpose-built reversible CVNSS token transform (explicit exception sidecar, no oracle dependency for restore), Unicode syllable corpus, dictionary with smaller ternary widths, entropy coding study and ablation, compare t5 vs UTF-8 vs zstd/7z.
- v0.3: C/C++ decoder, bounded streaming, random access and query.
- v0.4: extend TritLang with binary IO and compression FFI after upstream approval; move more codec logic into DSL, verify VM/native parity.
- v1.0 gate: corpus independent split, 100% hash roundtrip, no sanitizer/fuzz failures, reasonable memory/time, independently audited wire format/rights. Do not equate experimental compression ratio with readiness.

## Provenance and rights
BL is independently implemented; HyperFold SDK Community was inspected/benchmarked but no source or binary distributed. No claim of interoperability, no commercial mode copied. CDCABI public repository lacks a blanket redistributable license per THIRD_PARTY.md: use via optional user-provided pinned file, do not redistribute. TritLang GPL-3.0-only stays upstream; integration loads authorized unmodified runtime locally, no upstream copy in BL. Evaluate combined distribution obligations before shipping bundles. CVNSS4.0 converter original creators Kiều Trường Lâm and Trần Tư Bình; supplied audit-safe converter stays external. No new project license assigned without owner decision. Dependencies are not released or relicensed by BL.
