#include "../plugin/source/dsp.h"
#include <cmath>
#include <cstdio>
#include <vector>

int main() {
    TuneForge::Engine e;
    e.prepare(48000.0);
    TuneForge::Params p;
    e.setParams(p);

    std::vector<float> in(512), oL(512), oR(512);
    const float* ip[1] = { in.data() };
    float* op[2] = { oL.data(), oR.data() };
    double phase = 0.0, w = 2.0 * M_PI * 224.49 / 48000.0;
    double peak = 0.0;
    for (int b = 0; b < 300; b++) {
        for (int i = 0; i < 512; i++) { in[i] = (float)(0.4 * std::sin(phase)); phase += w; }
        e.process(ip, 1, op, 2, 512);
        for (int i = 0; i < 512; i++) peak = std::max(peak, (double)std::fabs(oL[i]));
        if (b % 60 == 0)
            printf("blk %3d  detected %7.2f Hz  corrected %7.2f Hz  peak %.4f\n",
                   b, e.detectedHz(), e.correctedHz(), peak);
    }
    printf("итог: peak %.4f, detected %.2f, corrected %.2f (ожидается ~220)\n",
           peak, e.detectedHz(), e.correctedHz());
    return 0;
}
