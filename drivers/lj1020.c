// SPDX-License-Identifier: GPL-2.0-only
// HP 1020, 600 dpi plain A4, one plane with a 128-bit aligned stride.
// Match OpenPrinting foo2zjs model 1 JBIG parameters. No USB or host I/O.
#include <stddef.h>
#include <string.h>
#include "jbig.h"

enum { WIDTH = 4864, HEIGHT = 6824, STRIDE = WIDTH / 8 };
static unsigned char plane[STRIDE * HEIGHT];
static unsigned char stream[2 * sizeof plane + 256];
static size_t count;

unsigned char *input(void) { return plane; }
unsigned char *output(void) { return stream; }

static void collect(unsigned char *data, size_t n, void *unused) {
    if (n >= sizeof stream - count) {
        count = sizeof stream;
        return;
    }
    memcpy(stream + count, data, n);
    count += n;
}

int encode(void) {
    struct jbg_enc_state state;
    unsigned char *p = plane;
    count = 0;
    jbg_enc_init(&state, WIDTH, HEIGHT, 1, &p, collect, NULL);
    jbg_enc_options(&state, JBG_ILEAVE | JBG_SMID,
        JBG_DELAY_AT | JBG_LRLTWO | JBG_TPDON | JBG_TPBON | JBG_DPON,
        128, 16, 0);
    jbg_enc_out(&state);
    jbg_enc_free(&state);
    return count == sizeof stream ? 0 : (int)count;
}
