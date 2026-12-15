# Building the browser inkjet driver

For the separate monochrome laser encoder, see [Canon MF3010](MF3010.md).

The website ships a ready-to-run WebAssembly module. No compiler, desktop helper or external Android printing app is needed at print time.

## Reproduce the build

Use Python 3.12 and Zig 0.14.1. From the repository root run `python drivers/build.py` with Zig on PATH, or set the ZIG environment variable to its executable. The script verifies the source archive, extracts the driver inputs into a temporary folder, builds a WASI reactor and writes `docs/inkjet.wasm`. The build needs write access to Zig's cache. Run `npm test` using Node 22 or newer.

The [unmodified Gutenprint 5.3.6 source snapshot](https://deb.debian.org/debian/pool/main/g/gutenprint/gutenprint_5.3.6-2026-02-01T02-18-9b0bdf87.orig.tar.xz) is included here with its COPYING, AUTHORS and per-file notices. The SHA-256 digest is fb462bffd3f90b44a409e3bf57c3faa5c8428b7676ee7b8420b6b56a89f91bf6.

Paperlane's build changes of 12 December 2026 are implemented in build.py and render.c under GPL-2.0-only. The script selects static Canon, Epson ESC/P2 and color modules, generates build configuration and embeds Canon and Epson printer XML, media and dither data. It redirects XML lookup and file loading to that read-only collection. The adapter uses the driver's A4 printable area, RGB rows and one complete independently framed job per sheet. Browser imports, memory limits and rendering are in docs/gutenprint.mjs. The worker receives pixels only and has no USB device.

## Registry generation

Build the module first. In an empty working directory place canon.xml and escp2.xml from the archive's src/xml/printers directory. Extract the two [Epson source releases](../COMPATIBILITY.md) into their original directory names and extract the pinned brlaser revision as brlaser-master. From there run `node /absolute/path/to/drivers/profiles.mjs`. This tests a page for each distinct XML model and parameter combination, drops unsupported paper combinations, reads the PPD geometry and ink mode and extracts HBP identifiers. It rewrites docs/driver-data.mjs. Then run `npm run report`, `npm run offline`, `npm run check` and `npm test` from the repository root.

## Other formats

The JavaScript encoders are in docs/deskjet.mjs and docs/escpr.mjs. Reference materials were the open [HPLIP 3.26.4 source package](https://deb.debian.org/debian/pool/main/h/hplip/) (hpcups Pcl3Gui2, Mode10, PrinterCommands and hpcups.drv.in) and [Epson ESC/P-R 1.8.10](https://deb.debian.org/debian/pool/main/e/epson-inkjet-printer-escpr/) (epson-escpr-api, filter and plain-paper PPDs). Driver credits and license notices are in docs/THIRD-PARTY.txt and docs/COPYING.txt.

The Epson reference test uses the L3110 Series filter with a 2892 × 4125 RGB image, 360 dpi, COLOR A4 PLAIN_NORMAL None Auto 0 0 0 Printer. Input is two page-count bytes set to 1 followed by white pixels except for zero-based rows 10 (solid red) and 11 (byte index modulo 255). The reference runs with a zeroed clock. The test normalizes only the seven local-time bytes before hashing.
