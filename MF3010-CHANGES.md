# Paperlane 0.21 MF3010 changes

The integration is experimental. See [protocol and build evidence](drivers/MF3010.md) and the [Android test sequence](VALIDATION.md#mf3010-physical-checklist).

| File | Change |
| --- | --- |
| docs/printer-models.mjs | Replaces the old model refusal with identity and exact composite USB interface checks. |
| docs/usb.mjs | Reports subclass and bulk IN alongside bulk OUT without writing data. |
| docs/usb-print.mjs | Validates MF3010 framing and active endpoints. Reads class port status, handles stalls and stops ambiguous transfers. |
| docs/mf3010.mjs | Encodes A4 jobs, page transitions, band records and fragments. Parses supported framing. |
| docs/mf3010-raster.mjs | Packs monochrome rows and joins JBIG stripes using the verified image geometry. |
| docs/mf3010-render.mjs | Renders successive strips and the built-in test pattern. Handles cancellation and the job budget. |
| docs/mf3010-worker.mjs | Loads local WASM and processes transferable pixel buffers. |
| docs/mf3010.wasm | Compiled JBIG-KIT encoder with bounded memory. |
| docs/layout.mjs | Clips layout tiles to the strip being painted. |
| docs/document-render.mjs | Preserves full-page fit and translates PDF rendering into each strip. |
| docs/photo.mjs | Applies the same coordinate mapping to images and photo edits. |
| docs/batch.mjs | Updates the document renderer import. |
| docs/app.js | Routes selection, preview, preparation, review, status and reports through existing controls. |
| docs/index.html | Adds MF3010-only render resolution and port controls, help and release version. |
| docs/THIRD-PARTY.txt | Credits JBIG-KIT and points to corresponding source. |
| docs/offline-assets.js | Regenerated service-worker integrity manifest. |
| .gitattributes | Stabilizes release line endings and preserves binary fixtures. |
| drivers/jbigkit-2.1.tar.gz | Original GPL source archive and license. |
| drivers/mf3010.c | Exposes bounded single-band compression. |
| drivers/build-mf3010.mjs | Checks input hash and builds the browser module with Zig. |
| drivers/MF3010.md | Documents research, protocol evidence, reproduction, limits and licenses. |
| drivers/README.md | Links the separate laser driver build. |
| scripts/mf3010-reference.mjs | Produces eight deterministic CUPS test inputs. |
| scripts/inspect-mf3010.mjs | Inspects matching local jobs and reports hashes and band sizes. |
| scripts/preview.mjs | Serves new modules and previously missing dependencies locally. |
| scripts/test-mf3010-browser.mjs | Exercises the offline UI in isolated Chrome with simulated USB. |
| tests/fixtures/mf3010/ | Eight Canon reference jobs and four compressed raw pixel oracles. No personal data. |
| tests/mf3010.test.mjs | Replaces blanket refusal expectations with model, binary, memory and transport tests. |
| package.json | Adds build and browser commands, version and syntax checks. |
| README.md | Introduces experimental use and links hardware instructions. |
| ARCHITECTURE.md | Describes the strip, worker and transfer pipeline. |
| VALIDATION.md | Adds physical tests and diagnostics. |
