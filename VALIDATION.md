# Validation
Version 0.5.0, 8 December 2026.

## Hardware evidence
The user's 25 November diagnostic verified Samsung 04e8:345b, interface 1, bulk OUT 2 in Android Chrome. The user's 8 December photo shows the built-in test page printed with readable text and an intact line pattern. It establishes acceptance of the existing SPL/QPDL test-page format on that printer.
On 11 December 2026 the owner also confirmed real-document output in black and white on the same Android USB setup. The file type, page count and copy settings were unspecified.

## Automated checks
22 tests cover access diagnostics, independently decoded SPL compression and full raster reconstruction, framing/checksums, USB profile restrictions/chunks/short writes/timeouts/cancellation/cleanup, large document payloads and oversize rejection, page/copy limits and collated ordering, aspect fit, transparency, halftoning and doubled pixel packing. JavaScript syntax checks pass.

## Browser checks
At a 390 x 844 mobile viewport, a generated three-page PDF loaded locally, including a landscape page. Navigation and 90-degree rotation produced a fitted monochrome preview. Pages 1 and 3 with two copies successfully prepared a four-sheet confirmation without USB access; Not now dismissed it. Page 99 was rejected before preparation. No captured browser errors appeared in the PDF flow.
The real printer and Android memory/performance are unavailable in the browser test environment. Multi-page order and collated copies still need separate hardware verification. Check page order, margins, text, photo tones and physical sheet count.

## Dependency provenance
PDF.js 6.5.438 was downloaded from the npm registry and its tarball verified against the registry's SHA-512 integrity. Runtime assets are self-hosted; no third-party PDF service receives documents.

A generated PNG with colored gradients also loaded in Photo mode and prepared a one-sheet confirmation. Canceling returned to the enabled print controls; no captured browser errors occurred.

## Brother color USB update (v0.6)
The three Brother profiles match the vendor and reported USB model, then use a standard printer interface with a bulk OUT endpoint. A simulated Brother selection exposed the color controls in the browser. The 25 automated tests cover RGB and grayscale samples, page and copy ordering, PDF offsets and job framing, alternate endpoints, model mismatch and the existing Samsung path. Poppler independently rendered the four-page sample with the expected RGB and gray values in collated order. A physical print on each Brother model is pending.

## HP, Canon and Epson USB profiles (v0.7)
31 tests pass. Simulated printer descriptors and bulk endpoints exercised HP M553 PDF jobs and Canon LBP654Cdw/LBP664Cdw and Epson WF-C5790 PostScript jobs. The test suite checks color and grayscale data, copy order, refusal of similar unsupported model names, and the 32 MB limit. An independent Ghostscript interpreter rendered four collated A4 PostScript pages with correctly oriented red, green, blue, black and grayscale samples. The new models require on-device validation of Android USB access, the advertised model descriptor, firmware language selection, and physical output.

## Home printer IPP over USB (v0.8)
39 automated tests passed. Simulated HP, Canon and Epson devices exercised color capability negotiation and PDF, PWG Raster and JPEG transfers. Tests decode PWG rows, check page counts and RGB samples, exercise fragmented HTTP responses, and stop after partial rejection. A simulated screen flow covers selection, cancelling a test page, confirming a document, blocking an unsupported model and returning to Samsung. The JPEG transport test uses a stub encoder. No physical DeskJet, PIXMA or EcoTank output has been verified.

## Non-IPP inkjet USB update (v0.9)
62 tests passed. Tests include exact descriptor matching, IPP priority, USB endpoint and driver mismatch rejection, HP mode 10 decoding, a normalized Epson ESC/P-R reference digest, full framing from 11 Canon and 6 Epson Gutenprint profiles, collation, grayscale, worker loading and cancellation. USB devices and the browser surface were simulated. A separate worker run rendered a 1240 × 1754 RGBA A4 gradient through PCL3GUI (4,859,139 bytes), ESC/P-R (11,399,851 bytes), Canon G2000 (11,319,587 bytes) and Epson L130 (9,879,363 bytes). The browser module and local source are bundled. Physical Android inkjet access, margins, ink color and multi-sheet feeding still require hardware tests.

## Epson L3210, Canon G2010 and HP DeskJet 2331 (v0.10)
66 automated tests passed. The new model checks cover exact descriptors, missing-name USB IDs, unsupported lookalikes, vendor mismatch and IPP priority. A separate worker run prepared a 1240 × 1754 color gradient for each model. Simulated composite devices accepted 11,399,851 bytes for L3210, 11,319,587 bytes for G2010 and 4,859,139 bytes for 2331. Each job went to the printer interface, leaving the simulated scanner interface untouched. The Epson 1.8.10 reference filter produced the same normalized test frame when given the L3210 series name and the existing 360 dpi settings. This comparison checks the encoder only. Physical USB delivery, paper alignment and color still require device testing.

## Installable offline release (v0.12)
Isolated Chrome reported no installability errors. With the local test server stopped and network disabled, a fresh page opened from the project root, showed the offline-ready state, navigated a three-page PDF, and generated Canon, HP, Epson and Samsung printer data. Android installation and physical printing offline require on-device verification.

## Android share target (v0.13)
Chrome installed the service worker under the project subpath and reported no installability errors. With the network disabled, multipart form navigations matching the share manifest opened a PDF, JPEG and PNG in preview. Page navigation worked. Multiple files and an invalid PDF produced errors. Reloading after receipt did not reopen the document. Tests also check simultaneous transfers, replay prevention, empty input and size limits. Android WebAPK registration, the WhatsApp and Gallery share menus, and physical offline USB printing require a phone test.

## Incoming files in v0.14

Desktop Chrome offline simulation passed with multipart share requests. Close the page
and stop the worker after staging a PDF, then open the redirect and verify preview.
With that PDF open, share a JPEG into the same window. Check manual PDF and JPEG
selection, invalid input, replay of a consumed ID, and absence of automatic printing.

Physical Android checks pending. Install from Chrome and wait for Ready offline.
With Paperlane closed and again while open, share one PDF from Files, a JPEG from
Gallery or Photos, and a downloaded attachment from WhatsApp, Gmail or Drive.
Verify Paperlane appears, the correct file previews once after rotation and resume,
and printing requires confirmation. Repeat offline and check Choose a file.

## Cross-brand USB selection and editing in v0.20

Offline Chrome simulation exercised an edited two-photo A4 sheet on HP DeskJet 2331,
Canon PIXMA G2010, Epson L3210 and L120, Brother HL-L8260CDW, Canon LBP664Cdw
and Samsung SCX-4650 4x21S. Sampled both full-resolution tiles and verified writes
started only after confirmation. The Node tests cover unlisted IPP devices,
grayscale PDF and single-channel PWG Raster, color PDF, RGB PWG Raster and JPEG.
Physical printer checks for this release remain pending. Check the mode reported
after selection, one A4 test sheet, then a mixed edited batch on each device.
