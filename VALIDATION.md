# Validation
Version 0.5.0, 8 December 2026.

## Hardware evidence
The user's 25 November diagnostic verified Samsung 04e8:345b, interface 1, bulk OUT 2 in Android Chrome. The user's 8 December photo shows the built-in test page printed with readable text and an intact line pattern. It establishes acceptance of the existing SPL/QPDL test-page format on that printer.
It does not establish real PDF/photo, multi-page/copy performance, exact physical scale or long-job reliability. No real document was sent to hardware by the assistant.

## Automated checks
22 tests cover access diagnostics, independently decoded SPL compression and full raster reconstruction, framing/checksums, USB profile restrictions/chunks/short writes/timeouts/cancellation/cleanup, large document payloads and oversize rejection, page/copy limits and collated ordering, aspect fit, transparency, halftoning and doubled pixel packing. JavaScript syntax checks pass.

## Browser checks
At a 390 x 844 mobile viewport, a generated three-page PDF loaded locally, including a landscape page. Navigation and 90-degree rotation produced a fitted monochrome preview. Pages 1 and 3 with two copies successfully prepared a four-sheet confirmation without USB access; Not now dismissed it. Page 99 was rejected before preparation. No captured browser errors appeared in the PDF flow.
The real printer and Android memory/performance are unavailable in the browser test environment. Validate a one-page real document on the user's phone first, then multi-page jobs and copies. Check page order, margins, text, photo tones and physical sheet count.

## Dependency provenance
PDF.js 6.5.438 was downloaded from the npm registry and its tarball verified against the registry's SHA-512 integrity. Runtime assets are self-hosted; no third-party PDF service receives documents.

A generated PNG with colored gradients also loaded in Photo mode and prepared a one-sheet confirmation. Canceling returned to the enabled print controls; no captured browser errors occurred.
