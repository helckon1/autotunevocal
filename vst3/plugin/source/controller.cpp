//-----------------------------------------------------------------------------
// TuneForge — реализация контроллера
//-----------------------------------------------------------------------------
#include "controller.h"

#include "paramdefs.h"
#include "stateio.h"

#include <cmath>

namespace Steinberg {
namespace TuneForge {

using namespace ::TuneForge;
using Vst::String128;

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeController::initialize(FUnknown* context)
{
    tresult r = EditController::initialize(context);
    if (r != kResultOk)
        return r;

    // ── список пресетов ──
    auto* preset = new Vst::StringListParameter(STR16("Preset"), kPreset);
    for (int i = 0; i < kNumPresets; i++) {
        String128 s;
        utf8To16(kPresets[i].name, s, 128);
        preset->appendString(s);
    }
    parameters.addParameter(preset);

    // ── тональность ──
    auto* key = new Vst::StringListParameter(STR16("Key"), kKey);
    for (int i = 0; i < 12; i++) {
        String128 s;
        utf8To16(keyName(i), s, 128);
        key->appendString(s);
    }
    parameters.addParameter(key);

    // ── гамма ──
    int32 nScales = 0;
    const ScaleDef* sc = scales(nScales);
    auto* scale = new Vst::StringListParameter(STR16("Scale"), kScale);
    for (int i = 0; i < nScales; i++) {
        String128 s;
        utf8To16(sc[i].name, s, 128);
        scale->appendString(s);
    }
    parameters.addParameter(scale);

    // ── остальные параметры ──
    int32 n = 0;
    const ParamMeta* t = paramList(n);
    for (int32 i = 0; i < n; i++) {
        if (isListParam(t[i].id))
            continue;
        String128 title, unit;
        utf8To16(t[i].name, title, 128);
        utf8To16(t[i].unit, unit, 128);
        parameters.addParameter(title, unit, t[i].stepCount, t[i].defNorm, Vst::ParameterInfo::kCanAutomate, t[i].id);
    }

    // По умолчанию — первый пресет (как в веб-версии)
    mP = kPresets[0].p;
    mP.key = Params().key;
    mPresetIdx = 0;
    for (int32 i = 0; i < n; i++)
        setParamNormalized(t[i].id, toNorm(t[i].id, mP));
    setParamNormalized(kPreset, 0.0);
    return kResultOk;
}

//-----------------------------------------------------------------------------
void TuneforgeController::applyPreset(int idx)
{
    if (idx < 0 || idx >= kNumPresets)
        return;

    Params np = kPresets[idx].p;
    np.key = mP.key;   // пресет никогда не меняет тональность
    mP = np;

    mApplying = true;
    int32 n = 0;
    const ParamMeta* t = paramList(n);
    for (int32 i = 0; i < n; i++) {
        if (t[i].id == kPreset)
            continue;
        const Vst::ParamValue v = toNorm(t[i].id, mP);
        setParamNormalized(t[i].id, v);
        performEdit(t[i].id, v);   // хост перешлёт это в процессор
    }
    mApplying = false;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeController::setParamNormalized(Vst::ParamID tag, Vst::ParamValue value)
{
    if (tag == kPreset) {
        const int idx = kNumPresets > 1 ? (int)std::lround(value * (double)(kNumPresets - 1)) : 0;
        if (!mApplying && idx != mPresetIdx) {
            mPresetIdx = idx;
            applyPreset(idx);
        }
        else {
            mPresetIdx = idx;
        }
    }
    else if (!mApplying) {
        applyNorm(static_cast<::TuneForge::ParamID>(tag), value, mP);
    }
    return EditController::setParamNormalized(tag, value);
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeController::setComponentState(IBStream* state)
{
    if (!state)
        return kResultFalse;
    Params p = mP;
    if (!readParams(state, p))
        return kResultFalse;
    mP = p;

    int32 n = 0;
    const ParamMeta* t = paramList(n);
    for (int32 i = 0; i < n; i++)
        setParamNormalized(t[i].id, toNorm(t[i].id, mP));
    setParamNormalized(kPreset, mPresetIdx / (double)std::max(1, kNumPresets - 1));
    return kResultOk;
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeController::setState(IBStream* state)
{
    return setComponentState(state);
}

//-----------------------------------------------------------------------------
tresult PLUGIN_API TuneforgeController::getState(IBStream* state)
{
    if (!state)
        return kResultFalse;
    return writeParams(state, mP) ? kResultOk : kResultFalse;
}

//-----------------------------------------------------------------------------
IPlugView* PLUGIN_API TuneforgeController::createView(FIDString /*name*/)
{
    // Своего окна нет: в FL Studio все параметры видны в generic-редакторе
    // (окно плагина → меню → Browse parameters).
    return nullptr;
}

} // namespace TuneForge
} // namespace Steinberg
