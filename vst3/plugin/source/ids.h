//-----------------------------------------------------------------------------
// TuneForge — UID классов
//-----------------------------------------------------------------------------
#pragma once

#include "pluginterfaces/base/funknown.h"

namespace Steinberg {
namespace TuneForge {

// 0x54465031 = "TFP1"
static const FUID kProcessorUID(0x54465031, 0x54465032, 0x54465033, 0x54465034);
// 0x54464331 = "TFC1"
static const FUID kControllerUID(0x54464331, 0x54464332, 0x54464333, 0x54464334);

} // namespace TuneForge
} // namespace Steinberg
