//-----------------------------------------------------------------------------
// TuneForge — контроллер (параметры, пресеты, состояние)
//-----------------------------------------------------------------------------
#pragma once

#include "public.sdk/source/vst/vsteditcontroller.h"

#include "params.h"

namespace Steinberg {
namespace TuneForge {

class TuneforgeController : public Vst::EditController {
public:
    tresult PLUGIN_API initialize(FUnknown* context) SMTG_OVERRIDE;
    tresult PLUGIN_API setComponentState(IBStream* state) SMTG_OVERRIDE;
    tresult PLUGIN_API setState(IBStream* state) SMTG_OVERRIDE;
    tresult PLUGIN_API getState(IBStream* state) SMTG_OVERRIDE;
    tresult PLUGIN_API setParamNormalized(Vst::ParamID tag, Vst::ParamValue value) SMTG_OVERRIDE;
    IPlugView* PLUGIN_API createView(FIDString name) SMTG_OVERRIDE;

    static FUnknown* createInstance(void*)
    {
        return (Vst::IEditController*)new TuneforgeController();
    }

private:
    void applyPreset(int idx);

    ::TuneForge::Params mP;
    int mPresetIdx = 0;
    bool mApplying = false;
};

} // namespace TuneForge
} // namespace Steinberg
