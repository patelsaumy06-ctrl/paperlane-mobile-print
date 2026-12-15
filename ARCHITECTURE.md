# Mobile-only architecture
Version 0.23.0. Static HTML/CSS/modules with self-hosted PDF.js; no upload backend, account service, desktop companion or external phone app.

## Document pipeline
File validation → local PDF.js or ImageBitmap rendering → preview and USB selection → page and copy validation → sequential rasterization → encoding for the selected printer → review → confirmed USB transfer.
PDF.js 6.5.438 legacy build, worker, cmaps, fonts, WASM and ICC assets are hosted under docs/vendor/pdfjs. Password-locked or invalid PDFs produce an actionable error. Image decoding preserves browser-supported orientation; user rotation is additional. PDF intrinsic page rotation is also respected.
For Samsung, each selected page renders on a 2432 x 3456 canvas with a 60-pixel margin. 64-row slices are thresholded or Bayer-dithered and doubled into a 4864 x 6912 one-bit raster, stride 608. This keeps the RGBA working canvas around 34 MB instead of allocating a full 600 dpi canvas. PDF resources and encoded page buffers add memory; lower-memory phones can still fail and must use smaller jobs.
Preview uses the same fit/rotation/mode, at lower resolution; halftone/detail can differ. Pages are sorted and deduplicated; copies are collated. Up to 20 sheets and 32 MB encoded bytes are accepted. Each Samsung page retains the complete one-page job framing already proven by the hardware test. Multiple pages are concatenated as independent jobs over one connection; physical multi-page/copy behavior remains to be verified.

## Printer formats
The MF3010 profile uses the shared page plan, clipped PDF.js and image rendering, and one dedicated module worker per job. Strips are painted at a fixed full-sheet scale and translated vertically. The worker converts each strip to aligned monochrome bands and compresses them with JBIG-KIT in bounded WebAssembly memory. The main thread frames all collated pages in one UFR II LT job, validates it again after confirmation and checks USB port status before bulk transfer. The printer receives no filename. See [MF3010 details](drivers/MF3010.md).

Color documents use a 1240 × 1754 pixel canvas with a 31-pixel margin. Classic laser and office profiles send a PDF with PJL framing or a PostScript job. IPP uses a plain PDF, PWG Raster resampled to the negotiated resolution or a JPEG for each sheet. Grayscale conversion runs locally.

spl-test.mjs retains the hardware-tested fixed-page encoder: 600 dpi QPDL v3, 4864-pixel width, 128-row bands, byte-column transpose/invert, algorithm 0x11 run/literal compression, explicit little-endian fields, checksums and one-page end records. Document mode feeds this encoder arbitrary packed pixels. No Samsung binaries or firmware are included.

## LaserJet power-on setup

The 1020 session queries the printer-class ID at selection and again after claiming the print interface. Only a matching ACL device with a firmware version can receive validated ZjStream jobs. A separate user-confirmed setup operation checks the pinned HP payload and refuses to overwrite an initialized session. The app does not store firmware. A fresh selection after initialization is mandatory. See [LaserJet 1020](drivers/LJ1020.md).

## USB language negotiation

The app checks fixed profiles and IPP first. For an unknown printer, compatibility.mjs reads the USB class device ID on a printer interface. Only a bounded allowlist of fields survives parsing. The device, alternate, endpoints, command set and selection are tied together in memory. A manual change invalidates prepared data. The transport reads the identity again before the first write. The separate access-only check does no protocol discovery.

The same worker lifecycle handles direct inkjet and monochrome laser, office and specialty raster encoders. The historical inkjet flag routes independently framed jobs to this worker. IPP uses the negotiated paper dimensions for layout and PDF, PWG or Apple Raster headers. Odd duplex PDF copies are submitted separately. UI summaries count physical sheets while the document limit counts impressions.

## Non-IPP inkjets
Direct inkjet profiles match an exact product name and vendor. When the name is empty, only a documented vendor/product pair can supply the series name. An unrecognized nonempty name remains unsupported. The same printer-class interface and endpoint checks apply in both cases.

For a matched USB inkjet the app creates a module worker per page. HP mode 10 and Epson ESC/P-R are encoded in JavaScript. Canon BJ raster and Epson ESC/P2 use a local WebAssembly build of Gutenprint with a 96 MiB linear-memory ceiling and no filesystem. Only the matching format is emitted. The main thread verifies the profile, page count, total size and USB interface before transmitting. Cancellation during preparation terminates the worker. Completed standalone sheets are collated in memory.

## USB transport
Samsung requires exact VID 04e8/PID 345b, configuration 1/interface 1/alternate 0/printer class 7/protocol 2/bulk OUT 2. Select USB printer triggers Chrome’s chooser. Confirmation opens the selected device for printing. Transfers advance in 16 KiB chunks, counting only acknowledged bytes. Operations time out; cancellation and cleanup are bounded. Ambiguous results are never retried automatically or labelled Printed. No device reset, firmware update or persistent configuration writes occur.
For printers of any brand outside the fixed profiles, selection looks for class 7, subclass 1, protocol 4 with bulk IN and OUT. A temporary session sends only Get-Printer-Attributes over HTTP on that interface. Paperlane checks for color or monochrome printing, Print-Job, compatible paper and PDF, sRGB or sGray PWG Raster or JPEG, then releases the interface. The renderer converts the document locally into the negotiated format. Confirmation uses a new session on the same device for Print-Job. Each response is read to the HTTP message boundary and matched by IPP request ID. JPEG uses one request per sheet.

The entire job is prepared before opening the print session. No document data is sent by preview, preparation or access-only diagnostics. Canceling review discards prepared bytes. Stopping transmission cannot retract bytes already received.

## State and delivery
Local File/object URLs and session activity are memory-only. Reports exclude filenames, content and serial numbers. System print delegates the selected file to a phone viewer/installed service and is independent of USB rendering settings. Versioned entry assets and ?v=11 avoid the stale HTML observed with v0.4.

## Offline releases
A relative manifest and service worker support the project path on GitHub Pages. The service worker checks SHA-256 integrity for the release including PDF.js and printer assets. A fresh install defers inkjet.wasm until first selection. Updates cache it if present in the previous release. A new worker waits until existing sessions close before replacing their cache. The fetch handler maps versioned requests and the launch URL to known files only. It never stores document blobs, USB traffic or user activity.

## Share target
The installed PWA receives an ordered list of PDFs, JPEGs and PNGs via a multipart POST to the scoped receive route. The worker copies the bytes into a short-lived IndexedDB entry before redirecting with a random URL fragment. The preview claims and deletes the entry in one transaction. Entries expire after ten minutes and are pruned on the next launch or share. Restricted-storage fallback retains the selection in worker memory for up to one minute. Startup, fragment changes and page restoration all use the same claim path and manual validation. The web manifest is refreshed from the network when available, with an offline fallback.

The USB preview and job preparation share layout.mjs. Source page ranges are applied before arranging slots in millimetres on the selected stock. Each composed sheet is encoded once and copies are collated by the existing drivers. Single-photo repeats reuse one rendered tile. System printing opens the original file.

Edits are stored per batch item as normalized source coordinates, clockwise rotation, relative size and brightness. A temporary sample of up to 1200 pixels on its longest edge drives the dialog. Thumbnail, sheet preview and USB rendering apply settings from the original bitmap, independently of filename or order.
