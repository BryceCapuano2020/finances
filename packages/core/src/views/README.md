# Views

Pure view models moved out of `apps/web/src/lib` go in `views/<screen>/`. Export them from core through `views/index.ts`. Web imports them from `@finances/core`, and iOS calls them through the bridge as `core.<exportName>`.
