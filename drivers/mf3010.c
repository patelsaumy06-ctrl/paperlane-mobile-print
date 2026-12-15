// SPDX-License-Identifier: GPL-2.0-only
// One MF3010 band. No host I/O. JBIG-KIT owns its temporary buffers.
#include <stddef.h>
#include <string.h>
#include "jbig.h"

enum { WIDTH = 4968, ROWS = 256, STRIDE = WIDTH / 8 };
static unsigned char pixels[ROWS * STRIDE];
static unsigned char compressed[2 * sizeof pixels + 256];
static size_t used;

unsigned char *input(void) { return pixels; }
unsigned char *output(void) { return compressed; }

static void append(unsigned char *p, size_t n, void *unused) {
    if (n > sizeof compressed - used) {
        used = sizeof compressed;
        return;
    }
    memcpy(compressed + used, p, n);
    used += n;
}

int encode(int rows) {
    if (rows != ROWS && rows != 68) return 0;
    struct jbg_enc_state state;
    unsigned char *plane = pixels;
    used = 0;
    jbg_enc_init(&state, WIDTH, rows, 1, &plane, append, NULL);
    jbg_enc_options(&state, 0, JBG_LRLTWO | JBG_TPBON, 128, 0, 0);
    jbg_enc_out(&state);
    jbg_enc_free(&state);
    return used == sizeof compressed ? 0 : (int)used;
}
