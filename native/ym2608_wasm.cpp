// WebAssembly wrapper around the ymfm YM2608 (OPNA) core (BSD-3-Clause,
// see native/ymfm/LICENSE). Exposes a tiny register-write + render API so
// the AudioWorklet can drive the real chip emulation for audition.
//
// The chip runs at its native rate (7.9872 MHz clock, OPN_FIDELITY_MED =
// clock/24 = 332.8 kHz) and is box-decimated to the AudioContext rate.
#include "ymfm/ymfm_opn.h"

namespace {

class Interface : public ymfm::ymfm_interface {
public:
    // No external memory (ADPCM/rhythm ROMs are unused for FM audition).
    uint8_t ymfm_external_read(ymfm::access_class, uint32_t) override { return 0; }
    void ymfm_external_write(ymfm::access_class, uint32_t, uint8_t) override {}
};

Interface g_interface;
ymfm::ym2608 g_chip(g_interface);
double g_out_rate = 48000.0;
double g_phase = 0.0; // fractional chip samples consumed
constexpr double kChipRate = 7987200.0 / 24.0; // OPN_FIDELITY_MED
constexpr int kMaxFrames = 8192;
float g_buffer[kMaxFrames * 2];

} // namespace

extern "C" {

__attribute__((used)) void ym_init(double sample_rate) {
    g_out_rate = sample_rate;
    g_phase = 0.0;
    g_chip.set_fidelity(ymfm::OPN_FIDELITY_MED);
    g_chip.reset();
    // Prescale 6 (default): write 0x2d/0x2e/0x2f sequence is handled by
    // reset defaults; ensure FM channels are audible with pan both on
    // is done per-note from JS via register 0xb4/0x1b4.
}

__attribute__((used)) void ym_write(int port, int addr, int data) {
    if (port == 0) {
        g_chip.write_address(static_cast<uint8_t>(addr));
        g_chip.write_data(static_cast<uint8_t>(data));
    } else {
        g_chip.write_address_hi(static_cast<uint8_t>(addr));
        g_chip.write_data_hi(static_cast<uint8_t>(data));
    }
}

__attribute__((used)) float *ym_buffer() { return g_buffer; }

// Render `frames` stereo frames into ym_buffer() (interleaved L/R float).
__attribute__((used)) void ym_render(int frames) {
    if (frames > kMaxFrames) frames = kMaxFrames;
    const double step = kChipRate / g_out_rate;
    for (int i = 0; i < frames; i++) {
        g_phase += step;
        int count = static_cast<int>(g_phase);
        g_phase -= count;
        if (count < 1) count = 1;
        double acc_l = 0.0, acc_r = 0.0;
        for (int s = 0; s < count; s++) {
            ymfm::ym2608::output_data out;
            g_chip.generate(&out, 1);
            acc_l += out.data[0];
            acc_r += out.data[1];
        }
        g_buffer[i * 2] = static_cast<float>(acc_l / count / 32768.0);
        g_buffer[i * 2 + 1] = static_cast<float>(acc_r / count / 32768.0);
    }
}

} // extern "C"
