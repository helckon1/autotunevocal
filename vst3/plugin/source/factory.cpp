//-----------------------------------------------------------------------------
// TuneForge — фабрика плагина
//-----------------------------------------------------------------------------
#include "public.sdk/source/main/pluginfactory.h"

#include "ids.h"
#include "controller.h"
#include "processor.h"
#include "version.h"

#define stringSubCategory Vst::PlugType::kFxPitchShift

BEGIN_FACTORY_DEF(stringCompanyName, stringCompanyWeb, stringCompanyEmail)

    DEF_CLASS2(INLINE_UID_FROM_FUID(Steinberg::TuneForge::kProcessorUID),
               PClassInfo::kManyInstances,
               kVstAudioEffectClass,
               stringPluginName,
               Vst::kDistributable,
               stringSubCategory,
               FULL_VERSION_STR,
               kVstVersionString,
               Steinberg::TuneForge::TuneforgeProcessor::createInstance)

    DEF_CLASS2(INLINE_UID_FROM_FUID(Steinberg::TuneForge::kControllerUID),
               PClassInfo::kManyInstances,
               kVstComponentControllerClass,
               stringPluginName " Controller",
               0,
               "",
               FULL_VERSION_STR,
               kVstVersionString,
               Steinberg::TuneForge::TuneforgeController::createInstance)

END_FACTORY
