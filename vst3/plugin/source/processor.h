//-----------------------------------------------------------------------------
// TuneForge — аудио-процессор (DSP сторона)
//-----------------------------------------------------------------------------
#pragma once

#include "public.sdk/source/vst/vstaudioeffect.h"

#include "dsp.h"
#include "params.h"

namespace Steinberg {
namespace TuneForge {

class TuneforgeProcessor : public Vst::AudioEffect {
public:
    TuneforgeProcessor();

    tresult PLUGIN_API initialize(FUnknown* context) SMTG_OVERRIDE;
    tresult PLUGIN_API setBusArrangements(Vst::SpeakerArrangement* inputs, int32 numIns,
                                          Vst::SpeakerArrangement* outputs, int32 numOuts) SMTG_OVERRIDE;
    tresult PLUGIN_API setupProcessing(Vst::ProcessSetup& setup) SMTG_OVERRIDE;
    tresult PLUGIN_API setActive(TBool state) SMTG_OVERRIDE;
    tresult PLUGIN_API process(Vst::ProcessData& data) SMTG_OVERRIDE;
    tresult PLUGIN_API setState(IBStream* state) SMTG_OVERRIDE;
    tresult PLUGIN_API getState(IBStream* state) SMTG_OVERRIDE;

    static FUnknown* createInstance(void*)
    {
        return (Vst::IAudioProcessor*)new TuneforgeProcessor();
    }

private:
    ::TuneForge::Engine mEng;
    ::TuneForge::Params mP;
};

} // namespace TuneForge
} // namespace Steinberg
