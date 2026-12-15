# Paperlane mobile
Version 0.23.0. Print PDFs and photos from Android Chrome directly to a supported USB printer, without a desktop agent or separate phone app.

## Compatibility and field tests

[Requested printers](REQUESTED.md) · [All descriptor profiles](PRINTERS.csv) · [Evidence and constraints](COMPATIBILITY.md) · [Test procedure](VALIDATION.md) · [Changes by file](EXPANSION.md)

Only the Samsung 04e8:345b has owner-confirmed paper output. All newly encoded formats need physical checks. Select the USB device and expand **USB setup & compatibility**. If the device reports more than one compatible language, that section offers a choice. **Export USB report** saves local JSON. Check the printer panel and actual paper before retrying.

## HP LaserJet 1020 and 1020 Plus

The experimental 600 dpi A4 driver requires USB 03f0:2b17. Select the printer. If firmware is missing, follow the prompt to save HP's separate HPLIP 3.24.4 plug-in and choose that file on your phone. Paperlane checks the original archive locally and displays the HP license before asking to send the firmware. After initialization, keep the printer on and select it again. Print one test sheet first. See the [Android setup, reference jobs and build instructions](drivers/LJ1020.md). The LaserJet Tank 1020 uses a different driver.

## Canon MF3010 experimental support
The MF3010 driver matches Canon USB 04a9:2759 and the documented bidirectional printer interface. Select the printer, open **USB setup & compatibility**, and use **Check MF3010 status** before printing one test sheet. Plain A4 only. Text uses black-and-white thresholding and Photo uses dithered grayscale. Choose 300 or 600 dpi for rendering. Both feed the same 600 × 400 printer raster measured in Canon's plain-paper output.

The encoder matches reference jobs from Canon's Linux filter. Android OTG communication, printer acceptance and physical output are unverified. See the [hardware checklist](VALIDATION.md#mf3010-physical-checklist), [changed files](MF3010-CHANGES.md) and [protocol, build and licensing notes](drivers/MF3010.md). No desktop filter is needed at print time.

## Use
1. Open https://patelsaumy06-ctrl.github.io/paperlane-mobile-print/ directly in Android Chrome.
2. Connect the powered-on printer with a USB data cable and OTG adapter if needed; load the indicated media.
3. Tap Select USB printer to enable the matching driver. On a supported color printer, choose Color or Grayscale. Choose a PDF, JPG or PNG, check its preview, and choose pages, copies, rotation and Text/Photo mode.
4. Tap Review & print. Pages are prepared locally. Confirm the sheet count and select the printer if prompted.
5. Keep Chrome open and the cable connected. Check the paper after the transfer finishes.

Start with one page when validating a new document. Sent means USB acknowledged the data; it does not prove physical completion. A stopped or failed transfer is never automatically retried. Cancel an incomplete job at the printer before retrying.

## USB compatibility
The picker discovers USB printer interfaces from any brand. IPP over USB requires a bidirectional printer interface and compatible print capabilities. Supported formats include PDF, JPEG and 8-bit sRGB or sGray PWG Raster, plus Apple Raster when its color space and resolution are advertised. Paperlane uses grayscale when color is unavailable. Legacy USB printers require a matching model profile or an explicit compatible language in the USB device ID. Try one test page first.

## Home printers (experimental)
HP DeskJet, Canon PIXMA and Epson EcoTank are families with varying USB support. Use **Select USB printer** to query the device, then **Color** and **Print a test page**. Check the four labeled swatches on A4 before sending a longer job.

If the device offers bidirectional [IPP over USB](https://github.com/OpenPrinting/ipp-usb), Paperlane checks Print-Job, color and document formats. Otherwise it looks for a built-in driver using the USB vendor and exact product name. If Chrome omits the product name, documented USB ID pairs, including the three examples below, can supply it. The direct drivers require a printer-class interface with subclass 1, protocol 1 or 2 and a bulk output endpoint. Physical color output is unverified.

| Non-IPP color driver | Examples of matching USB series |
|---|---|
| HP PCL3GUI, 300 dpi draft | DeskJet 1010, 1110, 1200, 1510, 2130, 2300 (including 2331), 3630 |
| Canon BJ raster | PIXMA iP2700, iP2800, E400, E410, MG2400, MG2500, G1000, G2000, G2010, G3000, G4000, TS3100 |
| Epson ESC/P2 | EcoTank L120, L130, L210, L310, L1300, L1800 |
| Epson ESC/P-R, 360 dpi | EcoTank L3110, L3150, L3210, L3250, ET-2720, ET-2800, ET-2850 and others |

### USB color profiles added in v0.10

- **Epson EcoTank L3210** (04b8:1188) uses the [reported ESC/P-R1 command set](https://forum.dug.net.pl/viewtopic.php?id=32450) with 360 dpi A4 plain-paper settings. The bundled reference filter has no dedicated L3210 PPD.
- **Canon PIXMA G2010** (04a9:183a) uses the [G3010 compatibility profile](https://gist.github.com/aaxyat/9b76098a9e9105f4470ee0f6ff622e1d). The bundled Gutenprint G3000 series entry uses the same internal model 17001000 and parameters as G3010.
- **HP DeskJet 2331** can appear as [DeskJet 2300 series](https://support.hp.com/ca-en/printer-setup/hp-deskjet-2300-all-in-one-printer-series/30268694/model/33691589) (03f0:3654). It uses [HP PCL 3 GUI](https://support.hp.com/my-en/product/product-specs/null/model/33691589) in 300 dpi draft mode.

See the [exact name mappings](docs/inkjet-models.mjs) for regional variants and [driver sources and build instructions](drivers/README.md). A family name alone cannot determine compatibility. If no driver matches, use Check USB access only to copy the descriptor and interface report.

Each non-IPP inkjet sheet is encoded locally as an independent A4 job. Grayscale uses neutral RGB values and can consume color ink. The browser downloads the bundled 6.5 MB WebAssembly module on demand for Canon BJ and Epson ESC/P2. Keep Chrome open while pages are prepared.

## Existing USB profiles and document limits
- Samsung USB 04e8:345b, SCX-4650 4x21S Series (the user's SCX-4021S family).
- Brother HL-L8260CDW, HL-L8360CDW, and HL-L9310CDW with a standard USB printer interface. The browser renders a 150 dpi color or grayscale PDF for the onboard interpreter. Physical verification on these models is pending. [Brother specifications](https://support.brother.com/g/b/spec.aspx?c=sg&lang=en&prod=hll8260cdn_as_cn)
- HP Color LaserJet Enterprise M553n/dn/x uses native PDF. [HP specifications](https://h30434.www3.hp.com/psg/attachments/psg/Software/324092/1/hp-clj-ent-m553-datasheet.pdf)
- Canon Color imageCLASS LBP654Cdw and LBP664Cdw use PostScript 3. [LBP654Cdw specifications](https://www.usa.canon.com/support/p/color-imageclass-lbp654cdw) · [LBP664Cdw specifications](https://downloads.canon.com/nw/printer/products/printers-and-multifunction/imageclass-series/color-imageclass-lbp664cdw/setup-sheets/ic_lbp664cdw_SpecSheet_Final.pdf)
- Epson WorkForce Pro WF-C5790 uses PostScript 3 emulation. [Epson specifications](https://epson.com/p/C11CG02201)
- Connect to the printer’s USB device port. The fixed color profiles match the USB vendor and model name and require a classic printer interface (protocol 1 or 2) with bulk OUT. Use automatic language selection or the matching printer language if the printer offers that setting. Physical verification on these models is pending.
- Up to 20 PDFs, JPGs or PNGs, 20 MB each and 50 MB total. Export Word to PDF first; export HEIC to JPG/PNG.
- PDF page selection, 1-3 collated copies, up to 20 sheets including copies.
- A4 by default. Compatible IPP printers can offer A3, A5, Letter, Legal and advertised custom sizes. Duplex is limited to IPP PDF when available. Label and receipt profiles specify their own media.
- Samsung uses 300 dpi document rendering, doubled into the proven 600 dpi printer raster. Text threshold or photo halftoning; rotation in 90-degree steps.
- Up to 32 MB encoded job size; images up to 40 megapixels. Reduce pages if a phone runs out of memory. Password-locked PDFs require an unlocked export.
- Built-in test page and access-only diagnostic remain available.
- System print opens the file for an existing phone print service; USB settings apply to Paperlane USB mode only.

The user's photo on 8 December 2026 confirms the built-in test page printed legibly, with its line pattern intact. On 11 December 2026 the owner confirmed successful black-and-white printing of a real document from Android Chrome over USB. This evidence is limited to that USB configuration. The app has no universal paper or toner monitor.

## Privacy and browser requirements
Shared files use temporary browser storage until claimed. Manual imports, previews and activity stay in memory; they are not uploaded to a document server. Bundled PDF.js runs locally. Selecting an IPP printer sends a capabilities query over USB. Document data is sent only after review and confirmation. Reports omit filenames, document contents and serial numbers. Activity resets on reload.
WebUSB requires HTTPS, a user gesture, permission, Android Chrome support and USB host/OTG. iPhone Safari does not support this USB path. The app does not revoke Chrome's saved device permission when a connection closes.

## Development
Node.js 22 or newer. No package installation needed; PDF.js assets are vendored.
- npm start: local preview on http://127.0.0.1:4322 (computer only).
- npm run test:usb: document, encoder and simulated USB tests.
- npm run check: JavaScript syntax checks.
The mobile website is served from docs/ on the main branch.

## Licenses
Paperlane's encoder and application code are GPL-2.0-only. PDF.js 6.5.438 is separately licensed under Apache-2.0, with bundled assets retaining their notices. See docs/COPYING.txt, docs/THIRD-PARTY.txt and docs/vendor/pdfjs/LICENSE. Help links to the complete mobile source bundle and credits.

## Install on Android and print offline
Open the site in Chrome while online and wait for **Ready offline**. Tap **Install app** or use Chrome’s **Add to Home screen** menu and choose **Install**. Open Paperlane from the home screen, select a local PDF or photo, then connect a compatible printer via USB OTG. Chrome still controls USB access. For Canon BJ and Epson ESC/P2, select the printer once while online after setup. This caches the optional Gutenprint module. Test an offline reload before relying on it. Clearing browser data or storage eviction may require another online setup.

Run **npm run report** after registry changes. Run **npm run offline** after every change under docs/ and commit the generated docs/offline-assets.js alongside the updated app. Run **npm run check** before release.

## Android sharing
After installation, share up to 20 downloaded PDFs, JPEGs and PNGs (20 MB each, 50 MB total) from WhatsApp, Gallery or Files using the Android Share menu. Pick Paperlane and check the preview before selecting a USB printer. Sharing alone never prints. If an older installation lacks the share target, close all Paperlane windows, reopen online to update and reinstall if necessary.

For USB printing, select multiple files in Files or Gallery and share to Paperlane, or use Choose files. Each thumbnail shows a photo or the first page of a PDF. Tap to preview, drag its dotted handle to reorder, or use Move up, Move down or Remove. PDFs move as a unit. Custom page selections follow their files. Pages run continuously across files, one sheet per photo by default. Each job allows up to 20 sheets including copies and 32 MB of encoded print data. For larger jobs choose smaller page ranges. System printing handles a single file.

## Offline smart layouts
USB jobs can fit 2, 4, 6 or 9 source pages on A4, or repeat a single photo across the grid.
Each edge has an independent 5–60 mm margin. Passport mode center-crops photos to 35 × 45, 51 × 51 or 25 × 35 mm and makes 1–20 prints per photo. ID mode places each pair in stacked 85.6 × 54 mm frames. Use tightly cropped front and back images, in that order. Check a physical sample for scaling and framing. The app does not validate official photo requirements.

## Individual photo edits
In USB mode, tap a photo and choose Edit photo. Crop on the original image, rotate in 90 degree steps, resize relative to its print area (10–150%) and set brightness (20–200%). Above 100% size the frame clips overflow. Apply edits updates the current job only. Reset photo and apply to restore the original. PDFs, system print and shared originals are unaffected.
