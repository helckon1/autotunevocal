//-----------------------------------------------------------------------------
// TuneForge — сериализация состояния (общая для processor и controller)
//-----------------------------------------------------------------------------
#pragma once

#include "base/source/fstreamer.h"
#include "pluginterfaces/base/ibstream.h"
#include "params.h"

namespace TuneForge {

inline bool writeParams(Steinberg::IBStream* s, const Params& p)
{
    Steinberg::IBStreamer st(s, kLittleEndian);
    // копируем в локальные переменные: API стримера берёт не-const ссылки
    Steinberg::int32 key = p.key, scale = p.scale, transpose = p.transpose, h1iv = p.h1iv, h2iv = p.h2iv;
    float retune = p.retune, amount = p.amount, flex = p.flex, h1lvl = p.h1lvl, h2lvl = p.h2lvl;
    float width = p.width, drive = p.drive, comp = p.comp, delayMix = p.delayMix;
    float revMix = p.revMix, revDecay = p.revDecay, outDb = p.outDb;

    if (!st.writeInt32(key) || !st.writeInt32(scale) || !st.writeFloat(retune) || !st.writeFloat(amount) ||
        !st.writeFloat(flex) || !st.writeInt32(transpose) || !st.writeInt32(h1iv) || !st.writeFloat(h1lvl) ||
        !st.writeInt32(h2iv) || !st.writeFloat(h2lvl) || !st.writeFloat(width) || !st.writeFloat(drive) ||
        !st.writeFloat(comp) || !st.writeFloat(delayMix) || !st.writeFloat(revMix) || !st.writeFloat(revDecay) ||
        !st.writeFloat(outDb))
        return false;
    return true;
}

inline bool readParams(Steinberg::IBStream* s, Params& p)
{
    Steinberg::IBStreamer st(s, kLittleEndian);
    Params q = p;
    int32 key = 0, scale = 0, transpose = 0, h1iv = 0, h2iv = 0;
    float retune = 0, amount = 0, flex = 0, h1lvl = 0, h2lvl = 0, width = 0;
    float drive = 0, comp = 0, delayMix = 0, revMix = 0, revDecay = 0, outDb = 0;

    if (!st.readInt32(key) || !st.readInt32(scale) || !st.readFloat(retune) || !st.readFloat(amount) ||
        !st.readFloat(flex) || !st.readInt32(transpose) || !st.readInt32(h1iv) || !st.readFloat(h1lvl) ||
        !st.readInt32(h2iv) || !st.readFloat(h2lvl) || !st.readFloat(width) || !st.readFloat(drive) ||
        !st.readFloat(comp) || !st.readFloat(delayMix) || !st.readFloat(revMix) || !st.readFloat(revDecay) ||
        !st.readFloat(outDb))
        return false;

    q.key = key;
    q.scale = scale;
    q.retune = retune;
    q.amount = amount;
    q.flex = flex;
    q.transpose = transpose;
    q.h1iv = h1iv;
    q.h1lvl = h1lvl;
    q.h2iv = h2iv;
    q.h2lvl = h2lvl;
    q.width = width;
    q.drive = drive;
    q.comp = comp;
    q.delayMix = delayMix;
    q.revMix = revMix;
    q.revDecay = revDecay;
    q.outDb = outDb;
    p = q;
    return true;
}

} // namespace TuneForge
