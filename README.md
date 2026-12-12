# Paperlane mobile
Version 0.8.0. Print PDFs and photos from Android Chrome directly to a supported USB printer, without a desktop agent or separate phone app.

## Use
1. Open https://patelsaumy06-ctrl.github.io/paperlane-mobile-print/ directly in Android Chrome.
2. Connect the powered-on printer with a USB data cable and OTG adapter if needed; load plain A4 paper.
3. Tap Select USB printer to enable the matching driver. On a supported color printer, choose Color or Grayscale. Choose a PDF, JPG or PNG, check its preview, and choose pages, copies, rotation and Text/Photo mode.
4. Tap Review & print. Pages are prepared locally. Confirm the sheet count and select the printer if prompted.
5. Keep Chrome open and the cable connected. Check the paper after the transfer finishes.

Start with one page when validating a new document. Sent means USB acknowledged the data; it does not prove physical completion. A stopped or failed transfer is never automatically retried. Cancel an incomplete job at the printer before retrying.

## Home printers (experimental)
HP DeskJet, Canon PIXMA and Epson EcoTank are families with varying USB support. Use **Select USB printer** to query the device, then **Color** and **Print a test page**. Check the four labeled swatches on A4 before sending a longer job.

Paperlane requires a bidirectional [IPP-over-USB](https://github.com/OpenPrinting/ipp-usb) interface, Print-Job and color support. It chooses printer-advertised PDF, sRGB PWG Raster at a supported resolution, or JPEG. JPEG uses one request per sheet. A printer requiring a vendor-specific driver without IPP over USB is unsupported, even if Wi-Fi printing works. No specific DeskJet, PIXMA or EcoTank model has been physically verified.

## Existing USB profiles and document limits
- Samsung USB 04e8:345b, SCX-4650 4x21S Series (the user's SCX-4021S family).
- Brother HL-L8260CDW, HL-L8360CDW, and HL-L9310CDW with a standard USB printer interface. The browser renders a 150 dpi color or grayscale PDF for the onboard interpreter. Physical verification on these models is pending. [Brother specifications](https://support.brother.com/g/b/spec.aspx?c=sg&lang=en&prod=hll8260cdn_as_cn)
- HP Color LaserJet Enterprise M553n/dn/x uses native PDF. [HP specifications](https://h30434.www3.hp.com/psg/attachments/psg/Software/324092/1/hp-clj-ent-m553-datasheet.pdf)
- Canon Color imageCLASS LBP654Cdw and LBP664Cdw use PostScript 3. [LBP654Cdw specifications](https://www.usa.canon.com/support/p/color-imageclass-lbp654cdw) · [LBP664Cdw specifications](https://downloads.canon.com/nw/printer/products/printers-and-multifunction/imageclass-series/color-imageclass-lbp664cdw/setup-sheets/ic_lbp664cdw_SpecSheet_Final.pdf)
- Epson WorkForce Pro WF-C5790 uses PostScript 3 emulation. [Epson specifications](https://epson.com/p/C11CG02201)
- Connect to the printer’s USB device port. The fixed color profiles match the USB vendor and model name and require a classic printer interface (protocol 1 or 2) with bulk OUT. Use automatic language selection or the matching printer language if the printer offers that setting. Physical verification on these models is pending.
- One PDF, JPG or PNG, up to 20 MB. Export Word to PDF first; export HEIC to JPG/PNG.
- PDF page selection, 1-3 collated copies, up to 20 sheets including copies.
- Portrait A4, whole-page fit with margins, one-sided.
- Samsung uses 300 dpi document rendering, doubled into the proven 600 dpi printer raster. Text threshold or photo halftoning; rotation in 90-degree steps.
- Up to 32 MB encoded job size; images up to 40 megapixels. Reduce pages if a phone runs out of memory. Password-locked PDFs require an unlocked export.
- Built-in test page and access-only diagnostic remain available.
- System print opens the file for an existing phone print service; USB settings apply to Paperlane USB mode only.

The user's photo on 8 December 2026 confirms the built-in test page printed legibly, with its line pattern intact. On 11 December 2026 the owner confirmed successful black-and-white printing of a real document from Android Chrome over USB. Other printers, duplex, automatic scanning/cropping and live paper/toner status are not supported.

## Privacy and browser requirements
Documents, previews and activity stay in browser memory; they are not uploaded to a document server. Bundled PDF.js runs locally. Selecting an IPP printer sends a capabilities query over USB. Document data is sent only after review and confirmation. Reports omit filenames, document contents and serial numbers. Activity resets on reload.
WebUSB requires HTTPS, a user gesture, permission, Android Chrome support and USB host/OTG. iPhone Safari does not support this USB path. The app does not revoke Chrome's saved device permission when a connection closes.

## Development
Node.js 22 or newer. No package installation needed; PDF.js assets are vendored.
- npm start: local preview on http://127.0.0.1:4322 (computer only).
- npm run test:usb: document, encoder and simulated USB tests.
- npm run check: JavaScript syntax checks.
The mobile website is served from docs/ on the main branch.

## Licenses
Paperlane's encoder and application code are GPL-2.0-only. PDF.js 6.5.438 is separately licensed under Apache-2.0, with bundled assets retaining their notices. See docs/COPYING.txt, docs/THIRD-PARTY.txt and docs/vendor/pdfjs/LICENSE. Help links to the complete mobile source bundle and credits.
