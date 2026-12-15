# Changes since 3516170

## Runtime

|File|Change|
|---|---|
|docs/printer-models.mjs|Route selection through model checks, IPP and optional read-only language discovery.|
|docs/compatibility.mjs|Parse IEEE 1284, restrict manual choices and recheck the device before sending. Describe printer capabilities and exportable diagnostic fields.|
|docs/driver-data.mjs|Generated Canon, Epson and Brother profile indexes.|
|docs/driver-limits.mjs|Identify firmware and protocol blockers without registering print paths.|
|docs/usb.mjs|Bound access checks and cleanup, respect existing sessions.|
|docs/usb-print.mjs|Recheck active alternate and endpoint, clear output stalls without replay.|
|docs/app.js|Connect the selection, preview, conditional settings, USB report and disconnect handling to the existing screens.|
|docs/index.html|Add conditional driver, media and sides controls and local JSON export. Update help and version.|
|docs/media.mjs|Parse concrete PWG sizes and constrain geometry.|
|docs/layout.mjs|Use the selected dimensions and check margin feasibility.|
|docs/color-pdf.mjs|Size the page box and image transform to paper.|
|docs/ipp-codec.mjs|Read supported media, sides and URF capabilities.|
|docs/ipp-usb.mjs|Send chosen media and sides, preserve accepted page counts and handle stalls.|
|docs/home-job.mjs|Frame Apple Raster jobs and separate odd duplex copies.|
|docs/pwg-raster.mjs|Produce parameterized PWG and Apple Raster headers and shared pixel runs.|
|docs/inkjet-models.mjs|Use generated profiles and verified regional groupings. Extend HP and Epson modes and unnamed device mappings.|
|docs/inkjet-job.mjs|Forward rendering options to the page worker.|
|docs/inkjet-worker.mjs|Load the selected encoder on demand and transfer page buffers.|
|docs/inkjet.wasm|Rebuilt Canon and Epson Gutenprint module.|
|docs/deskjet.mjs|Add 600 dpi normal mode and retain 300 dpi draft.|
|docs/escpr.mjs|Set Epson monochrome mode while keeping the existing color job.|
|docs/raster-engines.mjs|Add shared bitmap sampling and Brother, Samsung, PCL5, PCL XL, ZPL, TSPL, ESC/POS and ESC/P writers.|
|docs/spl-test.mjs|Support standard-width QPDL bands alongside the original Samsung width.|
|docs/sw.js|Save Gutenprint on selection and retain previously used driver coverage on update.|
|docs/offline-assets.js|Regenerated release hashes.|
|docs/THIRD-PARTY.txt|Update source attribution and licensing notices.|

## Build, tests and documentation

|File|Change|
|---|---|
|drivers/build.py|Embed both complete printer XML families and Epson dependencies.|
|drivers/profiles.mjs|Generate profile data from source trees after exercising the built module.|
|drivers/README.md|Document toolchain and registry generation.|
|scripts/compatibility-report.mjs|Exercise descriptor matching and regenerate the CSV and requested inventory.|
|scripts/preview.mjs|Serve the additional local modules.|
|scripts/test-expansion-browser.mjs|Test fresh install, optional cache population, offline reload, workers and selection with simulated USB.|
|tests/expansion.test.mjs|Test new binary streams, USB guards, capability negotiation, media, copies and limits.|
|tests/color.test.mjs|Keep an unknown Brother negative case alongside new positive HBP coverage.|
|tests/home.test.mjs|Check missing raster capabilities independently of Letter media.|
|tests/inkjet.test.mjs|Keep unknown ID and model negatives alongside newly recognized IDs.|
|package.json|Bump local version and expose report, regression and browser commands.|
|README.md|Update user instructions and compatibility links.|
|ARCHITECTURE.md|Describe negotiation, worker, media and cache changes.|
|VALIDATION.md|Record automated results and the separate hardware checklist.|
|COMPATIBILITY.md|Document driver evidence, sources and implementation boundaries.|
|PRINTERS.csv|Generated descriptor and capability inventory.|
|REQUESTED.md|Generated status table for all requested models.|
|PROGRESS.md|Record completed research, test findings and remaining hardware work.|
|EXPANSION.md|List changes by file.|
