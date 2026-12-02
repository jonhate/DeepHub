# P0 reliability candidate (not released)
- PWA settings writes are read-back checked before state update; unreadable configuration blocks overwrites and displays warnings.
- Session startup compares committed data and summaries, reports discrepancies without deleting data.
- Fixed the actual pre-import snapshot factory: exportArchive accepts an async iterable of real sessions, not locale or nonexistent createArchive.
- UI roundtrip exercises real file selection, confirmation, staging and committed storage; restart and injected credential storage failure tests added.
- APK shipped mixed-history context v2 is intentionally distinct from legacy text-only source v1. Both contracts must be tested separately; v2 test asserts no opaque attachment payload in summary, original history unchanged, budgets, consent, failure and cache reuse. This does not change runtime summary policy.
- Existing signed Android release is not changed. Full CI, old-worker migration, physical iOS process kill and live API acceptance remain required. No production deployment from failed candidate.
