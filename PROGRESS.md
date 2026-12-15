# Paperlane expansion log

Baseline 3516170 (0.21) includes the experimental MF3010 and the owner-tested Samsung 04e8:345b. The public Pages deployment of that baseline passed offline reload and upgrade checks. New work is local.

* Audited registry, renderer, protocol handlers, offline manifest and hardware records. Model detection, encoding tests and physical results are distinct.
* Consulted the bundled Gutenprint XML, Epson ESC/P-R 1.8.10, HPLIP 3.26.4, SpliX, brlaser, foo2zjs, CUPS raster sources, captdriver and the LBP6030w implementation.
* Found Epson M100 and M105 mono PPDs in archived ESC/P-R 1.4.1. Standard A4 PLAIN_NORMAL geometry matches the mono encoder. M200, M205, M1100 and M1120 have dedicated monochrome PPDs.
* CAPT requires a live exchange with printer-assigned job IDs. The investigated captdriver is GPLv3 or later. Do not link it directly into this GPL-2.0-only project.
* Rebuilt the Gutenprint module with Zig 0.14.1. 240 profile groups emitted jobs, two rejected A4. Filtered Epson PPDs and Brother HBP records. Confirmed Canon regional aliases against the manufacturer's manuals.
* Implemented new USB identity, diagnostic export, print workers, media handling and conditional offline module caching. Ran both offline browser scenarios and the full automated suite. Results are in VALIDATION.md.
* 0.22 was published at 89c48ca.
* 0.23 adds an experimental LaserJet 1020 encoder, verified HP file import and a cold-start check. Five reference jobs matched and the browser workflow passed with simulated USB. See REQUESTED.md for all 112 target names. The next evidence needed is printed test output and USB reports. Do not upgrade compatibility based on byte counts.
