//-----------------------------------------------------------------------------
// TuneForge — описание параметров и преобразования «нормализованное ↔ значение»
//
// Один источник правды для processor и controller: значения в хосте всегда
// совпадают с тем, что реально стоит в Params.
//-----------------------------------------------------------------------------
#pragma once

#include "params.h"

#include "pluginterfaces/base/fstrdefs.h"
#include "pluginterfaces/vst/ivstparameterchanges.h"

#include <cmath>

namespace TuneForge {

// типы VST живут в namespace Steinberg
using Steinberg::int32;
using Steinberg::uint32;
using Steinberg::Vst::TChar;

//-----------------------------------------------------------------------------
// UTF-8 → UTF-16 для имён пресетов (в таблице пресетов кириллица)
//-----------------------------------------------------------------------------
inline void utf8To16(const char* src, TChar* dst, int32 maxLen)
{
    int32 o = 0;
    while (*src && o < maxLen - 1) {
        const unsigned char c = (unsigned char)*src;
        uint32 cp = 0;
        int32 extra = 0;
        if (c < 0x80) {
            cp = c;
            extra = 0;
        }
        else if ((c & 0xE0) == 0xC0) {
            cp = c & 0x1F;
            extra = 1;
        }
        else if ((c & 0xF0) == 0xE0) {
            cp = c & 0x0F;
            extra = 2;
        }
        else {
            cp = 0xFFFD;
            extra = 0;
        }
        src++;
        for (int32 i = 0; i < extra && *src; i++) {
            cp = (cp << 6) | ((unsigned char)*src & 0x3F);
            src++;
        }
        if (cp > 0xFFFF)
            cp = 0xFFFD;
        dst[o++] = (TChar)cp;
    }
    dst[o] = 0;
}

//-----------------------------------------------------------------------------
// Метаданные: название, единица, число шагов (0 = непрерывный), умолчание
//-----------------------------------------------------------------------------
struct ParamMeta {
    ParamID id;
    const char* name;
    const char* unit;
    int32 stepCount;
    double defNorm;
};

inline const ParamMeta* paramList(int32& count)
{
    static const ParamMeta t[] = {
        // id             name              unit   steps   default
        {kPreset,        "Preset",         "",    0,      0.0},                 // список (StringListParameter)
        {kRetune,        "Retune",         "ms",  0,      20.0 / 300.0},
        {kAmount,        "Amount",         "%",   0,      1.0},
        {kFlex,          "Flex",           "ct",  0,      0.0},
        {kTranspose,     "Transpose",      "st",  0,      0.5},
        {kKey,           "Key",            "",    0,      9.0 / 11.0},         // список
        {kScale,         "Scale",          "",    0,      2.0 / 7.0},          // список
        {kVoice1Int,     "Voice 1 Int",    "st",  0,      36.0 / 48.0},
        {kVoice1Lvl,     "Voice 1 Lvl",    "%",   0,      0.0},
        {kVoice2Int,     "Voice 2 Int",    "st",  0,      31.0 / 48.0},
        {kVoice2Lvl,     "Voice 2 Lvl",    "%",   0,      0.0},
        {kWidth,         "Width",          "%",   0,      0.65},
        {kDrive,         "Drive",          "%",   0,      0.0},
        {kComp,          "Comp",           "%",   0,      0.45},
        {kDelayMix,      "Delay Mix",      "%",   0,      0.0},
        {kRevMix,        "Reverb Mix",     "%",   0,      0.10},
        {kRevDecay,      "Reverb Decay",   "s",   0,      1.6 / 5.8},
        {kOutDb,         "Output",         "dB",  0,      18.0 / 24.0},
    };
    count = (int32)(sizeof(t) / sizeof(t[0]));
    return t;
}

inline bool isListParam(ParamID id)
{
    return id == kPreset || id == kKey || id == kScale;
}

//-----------------------------------------------------------------------------
// Нормализованное значение хоста → физическое
//-----------------------------------------------------------------------------
inline void applyNorm(ParamID id, double v, Params& p)
{
    switch (id) {
        case kPreset: break; // пресет применяется в контроллере
        case kRetune: p.retune = (float)(v * 300.0); break;
        case kAmount: p.amount = (float)(v * 100.0); break;
        case kFlex: p.flex = (float)(v * 50.0); break;
        case kTranspose: p.transpose = (int)std::lround(v * 24.0) - 12; break;
        case kKey: p.key = (int)std::lround(v * 11.0); break;
        case kScale: p.scale = (int)std::lround(v * 7.0); break;
        case kVoice1Int: p.h1iv = (int)std::lround(v * 48.0) - 24; break;
        case kVoice1Lvl: p.h1lvl = (float)(v * 100.0); break;
        case kVoice2Int: p.h2iv = (int)std::lround(v * 48.0) - 24; break;
        case kVoice2Lvl: p.h2lvl = (float)(v * 100.0); break;
        case kWidth: p.width = (float)(v * 100.0); break;
        case kDrive: p.drive = (float)(v * 100.0); break;
        case kComp: p.comp = (float)(v * 100.0); break;
        case kDelayMix: p.delayMix = (float)(v * 100.0); break;
        case kRevMix: p.revMix = (float)(v * 100.0); break;
        case kRevDecay: p.revDecay = (float)(0.2 + v * 5.8); break;
        case kOutDb: p.outDb = (float)(-18.0 + v * 24.0); break;
        default: break;
    }
}

//-----------------------------------------------------------------------------
// Физическое → нормализованное (для отображения в контроллере)
//-----------------------------------------------------------------------------
inline double toNorm(ParamID id, const Params& p)
{
    switch (id) {
        case kRetune: return p.retune / 300.0;
        case kAmount: return p.amount / 100.0;
        case kFlex: return p.flex / 50.0;
        case kTranspose: return (p.transpose + 12) / 24.0;
        case kKey: return p.key / 11.0;
        case kScale: return p.scale / 7.0;
        case kVoice1Int: return (p.h1iv + 24) / 48.0;
        case kVoice1Lvl: return p.h1lvl / 100.0;
        case kVoice2Int: return (p.h2iv + 24) / 48.0;
        case kVoice2Lvl: return p.h2lvl / 100.0;
        case kWidth: return p.width / 100.0;
        case kDrive: return p.drive / 100.0;
        case kComp: return p.comp / 100.0;
        case kDelayMix: return p.delayMix / 100.0;
        case kRevMix: return p.revMix / 100.0;
        case kRevDecay: return (p.revDecay - 0.2) / 5.8;
        case kOutDb: return (p.outDb + 18.0) / 24.0;
        default: return 0.0;
    }
}

} // namespace TuneForge
