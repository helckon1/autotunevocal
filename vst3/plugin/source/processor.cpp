//-----------------------------------------------------------------------------
// TuneForge — реализация процессора
//-----------------------------------------------------------------------------
#include "processor.h"

#include "ids.h"
#include "paramdefs.h"
#include "stateio.h"

#include <algorithm>
#include <cstring>

namespace Steinberg {
namespace TuneForge {

using namespace ::TuneForge;

//-----------------------------------------------------------------------------
TuneforgeProcessor::TuneforgeProcessor()
{
    setControllerClass(kControllerUID);
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::initialize(FUnknown* context)
{
    tresult r = AudioEffect::initialize(context);
    if (r != kResultOk)
        return r;
    addAudioInput(STR16("Input"), Vst::SpeakerArr::kStereo);
    addAudioOutput(STR16("Output"), Vst::SpeakerArr::kStereo);
    return kResultOk;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::setBusArrangements(Vst::SpeakerArrangement* inputs, int32 numIns,
                                                          Vst::SpeakerArrangement* outputs, int32 numOuts)
{
    if (numIns == 1 && numOuts == 1 && inputs[0] == outputs[0] &&
        (inputs[0] == Vst::SpeakerArr::kMono || inputs[0] == Vst::SpeakerArr::kStereo))
        return AudioEffect::setBusArrangements(inputs, numIns, outputs, numOuts);
    return kResultFalse;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::setupProcessing(Vst::ProcessSetup& setup)
{
    tresult r = AudioEffect::setupProcessing(setup);
    if (r != kResultOk)
        return r;
    mEng.prepare(setup.sampleRate);
    mEng.setParams(mP);
    return kResultOk;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::setActive(TBool state)
{
    if (state)
        mEng.reset();
    return AudioEffect::setActive(state);
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::process(Vst::ProcessData& data)
{
    // ── изменения параметров от хоста ──
    bool paramsChanged = false;
    if (data.inputParameterChanges) {
        const int32 n = data.inputParameterChanges->getParameterCount();
        for (int32 i = 0; i < n; i++) {
            Vst::IParamValueQueue* q = data.inputParameterChanges->getParameterData(i);
            if (!q)
                continue;
            const int32 pts = q->getPointCount();
            if (pts > 0) {
                int32 offset = 0;
                Vst::ParamValue v = 0.0;
                if (q->getPoint(pts - 1, offset, v) == kResultTrue) {
                    applyNorm(static_cast<::TuneForge::ParamID>(q->getParameterId()), v, mP);
                    paramsChanged = true;
                }
            }
        }
    }
    if (paramsChanged)
        mEng.setParams(mP);

    if (data.numSamples <= 0 || data.numOutputs <= 0 || !data.outputs)
        return kResultOk;

    Vst::AudioBusBuffers& out = data.outputs[0];
    if (!out.channelBuffers32 || out.numChannels <= 0)
        return kResultOk;

    // ── нет входа → тишина ──
    if (data.numInputs <= 0 || !data.inputs || data.inputs[0].numChannels <= 0 ||
        !data.inputs[0].channelBuffers32) {
        for (int32 c = 0; c < out.numChannels; c++)
            if (out.channelBuffers32[c])
                std::memset(out.channelBuffers32[c], 0, sizeof(float) * (size_t)data.numSamples);
        out.silenceFlags = out.numChannels >= 64 ? 0 : ((1ull << out.numChannels) - 1);
        return kResultOk;
    }

    Vst::AudioBusBuffers& in = data.inputs[0];
    const int32 maxCh = 8;
    const float* ip[maxCh];
    float* op[maxCh];
    const int32 inCh = std::min<int32>(maxCh, in.numChannels);
    const int32 outCh = std::min<int32>(maxCh, out.numChannels);
    for (int32 c = 0; c < inCh; c++)
        ip[c] = in.channelBuffers32[c];
    for (int32 c = 0; c < outCh; c++)
        op[c] = out.channelBuffers32[c];

    mEng.process(ip, inCh, op, outCh, data.numSamples);
    out.silenceFlags = 0;
    return kResultOk;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::setState(IBStream* state)
{
    if (!state)
        return kResultFalse;
    Params p = mP;
    if (!readParams(state, p))
        return kResultFalse;
    mP = p;
    mEng.setParams(mP);
    return kResultOk;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeProcessor::getState(IBStream* state)
{
    if (!state)
        return kResultFalse;
    return writeParams(state, mP) ? kResultOk : kResultFalse;
}

} // namespace TuneForge
} // namespace Steinberg
