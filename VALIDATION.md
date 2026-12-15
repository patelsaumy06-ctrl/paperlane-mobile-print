# Validation

## LaserJet 1020 release 0.23

The [hardware checklist](drivers/LJ1020.md) covers a cold printer, HP archive selection, confirmation, re-selection, a first test sheet and offline operation. No LaserJet hardware print has been confirmed.

Automated checks passed for 113 Node tests including the 96-test USB subset, the generated inventory, syntax and 254 manifest entries. The 1020 encoder matched five full reference job hashes after timestamp normalization. A simulated USB device in offline Chrome exercised the wrong-file rejection, verification of the actual HP archive, license display, cancellation, simulated firmware transfer, re-selection with FWVER, a test page, PNG, JPEG, two-page PDF and two collated copies. The existing offline MF3010 and expansion Chrome regressions passed as well.

## Expansion 0.22

Automated checks on 15 December 2026 passed. The 109 Node tests include the 92-test USB subset. The syntax, generated inventory and 251-entry asset manifest checks passed. The manifest contains one optional Gutenprint module. The browser tests run in headless desktop Chrome at 390 × 844 with a simulated USB device. The MF3010 scenario exercised offline JBIG generation, test sheet, image/PDF batch, copies and cancellation. The expansion scenario confirmed the deferred module was absent on clean install, saved on first selection and usable after offline reload. MG3010, M100, DCP-L2520D and manual PCL XL selection reached the expected stream headers. These runs did not use a cable, Android hardware or physical printers.

Run `npm run report`, `npm run offline`, `npm run check`, `npm test` and `npm run test:usb`. For the two optional browser tests, install Chrome and provide playwright-core via PLAYWRIGHT_PATH or local Node module resolution. Run `npm run test:mf3010:browser` and `npm run test:expansion:browser`. Both scripts start their own local preview server.

### Hardware workflow for each new driver

1. Use the HTTPS build that shows **v0.22** in Help. Close older tabs or installed instances and reopen online. Wait for **Ready offline**. Record phone model, Android and Chrome versions, exact printer label, firmware if known and USB adapter.
2. Power on and attach the printer to the phone with a data cable and OTG. Choose **USB cable**. In **USB setup & compatibility** tap **Check USB access only**, select the device and approve access. Check that the claim succeeds. This test sends no print job.
3. Tap **Select USB printer**. Compare the model name, USB ID, class/subclass/protocol and bulk endpoint numbers in the setup section with the expected profile. Export the report after selection. If the driver is unavailable or the name conflicts, stop and keep the report. Never choose a similar model.
4. Check initialization. For MF3010 use **Check MF3010 status** and follow the dedicated checklist below. For IPP check the returned document format and media. For negotiated printers inspect the reported languages and select only a listed option. For a one-way profile, printer status may remain unavailable.
5. Load plain A4 for direct office tests. For IPP select a loaded advertised size. Use calibrated 100 × 150 mm labels for ZPL/TSPL, 80 mm roll for TM-T20II or A4 single sheets for LX-310. Use sacrificial stock. Stop at blank, garbled, clipped or repeated output. Cancel pending pages on the printer before retrying.
6. Print a one-page PDF containing a single large word. Confirm that it appears once on paper and is upright. Print the built-in test page and a PNG with a black square, six thin lines and a white border. Check edges, band joins, polarity and spacing. For color output compare the labeled red, green, blue and black blocks. For mono compare the four tones.
7. Print a JPG in portrait and landscape, then a PDF with distinct numbered pages. Check one page first, then a range and two collated copies. Test the available media controls. For duplex PDF use three pages and two copies. Each copy should start on a fresh sheet.
8. Reload in airplane mode after online driver selection. Repeat the test page. Disconnect and reconnect, select again and repeat. Cancel during preparation and verify zero output. With expendable stock, stop a larger transfer and check for partial output. Do not retry until the printer is idle.
9. Export **USB setup & compatibility → Export USB report** after the job, before running a separate access probe. Review the JSON. Keep a photo of synthetic test output and note requested versus actual sheets, language, settings, errors and which stages succeeded. Never include private customer documents. Record each physical result separately below.

### Physical evidence

|Configuration|Evidence|Scope|
|---|---|---|
|Samsung 04e8:345b|Owner photo on 8 December 2026 and user confirmation on 11 December 2026|Earlier build, test sheet and mono document|
|MF3010 and all newly added profiles|Pending|No physical run recorded for 0.22|


## MF3010 physical checklist

Local validation on 15 December 2026 passed 96 repository tests, including the 79-test USB suite. The syntax and offline checks passed for 246 cached assets. On desktop Chrome at 390 × 844 with simulated USB, the installed service worker served the app after an offline reload. Status, test pattern, PNG, JPEG, two-page PDF, collated copies, rotation, range selection, cancellation and retry reached the expected results. No real USB transfers occurred. See [changed files](MF3010-CHANGES.md).

**Pending on hardware.** Use the 0.21 or later build served from docs/ over HTTPS. Confirm the version in Help and wait for Ready offline. Close older Paperlane windows and reopen if necessary. Use non-private test documents and plain A4. Stop on a fault, unexpected page, or blank sheet. Cancel any partial job at the printer before retrying.

1. Connect the powered-on MF3010 through USB OTG. In Android Chrome open **USB setup & compatibility** and **Check USB access only**. Confirm that Canon MF3010 appears.
2. Allow USB access in Chrome and Android. Record the phone, Android and Chrome versions.
3. Copy **Connection details**. Expect vendor 1193 (04a9), product 10073 (2759), configuration 1, interface 1, alternate 0, subclass 1, protocol 2, bulk OUT 1 and IN 2. Verify access and no cleanup warning.
4. Tap **Select USB printer**, choose MF3010, then **Check MF3010 status**. Copy the result. This requests USB printer port status without sending a document. Resolve any paper, offline or error indication. A missing response leaves status unverified.
5. Load A4 and tap **Print a test page**. Review the settings. Initialization is part of the confirmed job. There is no documented separate MF3010 initialization acknowledgement. To verify it independently, compare a printer-only USB trace against a working Canon job. A transfer receipt alone cannot establish initialization.
6. Confirm once. Keep Chrome open. Check the printed title and bottom text, watch for extra sheets and photograph the complete page.
7. Measure the 20 mm square, count six horizontal rules and inspect for clipping or repeated bands. Record any scale error.
8. Print a landscape JPG and a PNG with transparency, one at a time. Try Photo and Text. Check tone, orientation and white background.
9. Print one simple PDF page with 300 dpi rendering, then 600 dpi. Check fine text and lines crossing the page.
10. Print a numbered three-page PDF with range 1,3. Verify two sheets in the intended order.
11. Repeat with two copies and verify 1,3,1,3.
12. With Ready offline confirmed, disable networking, reopen the installed PWA and repeat the single-page PDF.
13. Unplug after completion, reconnect and reselect. Repeat the status check and one test sheet.
14. Stop preparation, then cancel a review. Neither should transfer a job. Finally test Stop during a larger transfer. Already received pages may finish. Check the printer and verify no automatic retry.

For each attempt save **Connection details** before the next action, actual sheet count, panel indications and a photo of synthetic output. If the first job transfers but paper does not appear, the most useful next evidence is the MF3010-only USB trace of a successful equivalent Canon test job including control transfers, bulk OUT and bulk IN. Redact identifiers and avoid personal documents, which can be reconstructed from traces.

## Earlier validation (0.5.0, 8 December 2026)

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
