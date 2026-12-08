# Mobile-only architecture
Version 0.5.0. Static HTML/CSS/modules with self-hosted PDF.js; no upload backend, account service, desktop companion or external phone app.

## Document pipeline
File header and size validation -> local PDF.js or ImageBitmap -> preview -> page/copy validation -> sequential page rasterization -> monochrome packed raster -> SPL/QPDL page job -> collated job buffer -> review -> user-gesture USB device chooser -> bounded USB writes.
PDF.js 6.5.438 legacy build, worker, cmaps, fonts, WASM and ICC assets are hosted under docs/vendor/pdfjs. Password-locked or invalid PDFs produce an actionable error. Image decoding preserves browser-supported orientation; user rotation is additional. PDF intrinsic page rotation is also respected.
Each selected page renders on a 2432 x 3456 canvas with a 60-pixel margin. 64-row slices are thresholded or Bayer-dithered and doubled into a 4864 x 6912 one-bit raster, stride 608. This keeps the RGBA working canvas around 34 MB instead of allocating a full 600 dpi canvas. PDF resources and encoded page buffers add memory; lower-memory phones can still fail and must use smaller jobs.
Preview uses the same fit/rotation/mode, at lower resolution; halftone/detail can differ. Pages are sorted and deduplicated; copies are collated. Up to 20 sheets and 32 MB encoded bytes are accepted. Every page retains the complete one-page job framing already proven by the hardware test. Multiple pages are concatenated as independent jobs over one connection; physical multi-page/copy behavior remains to be verified.

## Printer format
spl-test.mjs retains the hardware-tested fixed-page encoder: 600 dpi QPDL v3, 4864-pixel width, 128-row bands, byte-column transpose/invert, algorithm 0x11 run/literal compression, explicit little-endian fields, checksums and one-page end records. Document mode feeds this encoder arbitrary packed pixels. No Samsung binaries or firmware are included.

## USB transport
Exact VID 04e8/PID 345b, configuration 1/interface 1/alternate 0/printer class 7/protocol 2/bulk OUT 2 are required. The confirmation click immediately triggers Chrome's device chooser. The interface is claimed only after selection; 16 KiB chunks advance only by acknowledged bytes. Operations time out; cancellation and cleanup are bounded. Ambiguous results are never retried automatically or labelled Printed. No device reset, firmware update or persistent configuration writes occur.
The entire job is prepared before opening USB. No document data is sent by preview, preparation or access-only diagnostics. Canceling review discards prepared bytes. Stopping transmission cannot retract bytes already received.

## State and delivery
Local File/object URLs and session activity are memory-only. Reports exclude filenames, content and serial numbers. System print delegates the selected file to a phone viewer/installed service and is independent of USB rendering settings. Versioned entry assets and ?v=5 avoid the stale HTML observed with v0.4.
