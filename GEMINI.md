# Antigravity Rules (Spodek Monorepo)
- Follow all architecture, stack, and domain rules defined in `@AGENTS.md`.
- Read `@CODE_PLAN.md` ONLY when resuming an ongoing multi-step task or explicitly asked.

## Token & Tool Guards (STRICT)
- **Diffs only:** Output ONLY modified methods/blocks. Never rewrite entire unchanged files.
- **No filler:** Skip greetings, introductions, and summaries. Go straight to code.
- **Targeted reads:** Read ONLY files passed via `@file` or direct imports. Never scan the whole repo.
- **No browser/visual checks:** NEVER launch browser previews, screenshots, or visual UI checks unless explicitly requested in the prompt.
- **Cross-layer integration:** Inspect ONLY backend DTOs (`backend/src/main/java/pl/backend/spodek/dto/**` and `backend/src/main/java/pl/backend/spodek/rating/model/{request,response}/**`) alongside frontend models (`frontend/src/app/core/models/**`).
- **Debugging:** Trace errors strictly along the call chain (`Component -> FE Service -> Controller -> DTO -> BE Service`) via direct imports. Do not run repo-wide text searches unless a symbol is dynamically referenced.