//-----------------------------------------------------------------------------
// TuneForge — реализация DSP
//
// Цепочка: вход → ФНЧ → детектор высоты тона (YIN) → привязка к гамме
//          → пересинтез PSOLA (лид + 2 гармонии) → дисторшн → компрессор
//          → пинг-понг дилей → реверб Шрёдера → выходной gain → soft clip
//-----------------------------------------------------------------------------
#include "dsp.h"

#include <algorithm>
#include <cmath>

namespace TuneForge {

namespace {
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline double mtof(double m) { return 440.0 * std::pow(2.0, (m - 69.0) / 12.0); }
inline float dbToGain(float db) { return std::pow(10.f, db / 20.f); }

// волна-шейпер как в веб-версии (тангенс с небольшим смещением)
inline float shape(float x)
{
    const float k = 3.f, b = 0.08f;
    const float n = std::tanh(k * (1.f + b)) - std::tanh(k * b);
    return (std::tanh(k * (x + b)) - std::tanh(k * b)) / n;
}
} // namespace

//-----------------------------------------------------------------------------
void Engine::prepare(double sampleRate)
{
    mSr = sampleRate > 0 ? sampleRate : 48000.0;
    mDec = std::max(1, (int)std::lround(mSr / 12000.0));
    mDSr = mSr / mDec;
    mW = std::max(32, (int)(0.04 * mDSr));
    mTmax = std::max(8, (int)std::ceil(mDSr / 70.0));
    mTmin = std::max(2, (int)std::floor(mDSr / 1000.0));
    mD = std::max(16, (int)std::lround(0.036 * mSr));

    mXs.assign((size_t)(mW + mTmax + 4), 0.f);
    mDd.assign((size_t)(mTmax + 4), 0.f);
    mCm.assign((size_t)(mTmax + 4), 0.f);
    mIn.assign(kRingSize, 0.f);
    mOL.assign(kRingSize, 0.f);
    mOR.assign(kRingSize, 0.f);
    mDBuf.assign(kDSize, 0.f);

    // дилей 320 мс (пинг-понг)
    mDlyLen = std::max(64, (int)(0.320 * mSr));
    mDly.assign((size_t)mDlyLen, 0.f);

    // реверб: комб-фильтры и allpass с пересчётом под частоту дискретизации
    const float combBase[kCombs] = {1557.f, 1617.f, 1491.f, 1422.f};
    const float apBase[kAllpass] = {225.f, 556.f};
    const float scale = (float)(mSr / 44100.0);
    for (int i = 0; i < kCombs; i++) {
        mCombLen[i] = std::max(32.f, std::round(combBase[i] * scale));
        mComb[i].assign((size_t)mCombLen[i], 0.f);
        mCombPos[i] = 0;
        mCombLp[i] = 0.f;
    }
    for (int i = 0; i < kAllpass; i++) {
        mApLen[i] = std::max(16.f, std::round(apBase[i] * scale));
        mAp[i].assign((size_t)mApLen[i], 0.f);
        mApPos[i] = 0;
    }

    mTmpL.reserve(8192);
    mTmpR.reserve(8192);
    reset();
}

//-----------------------------------------------------------------------------
void Engine::reset()
{
    std::fill(mIn.begin(), mIn.end(), 0.f);
    std::fill(mOL.begin(), mOL.end(), 0.f);
    std::fill(mOR.begin(), mOR.end(), 0.f);
    std::fill(mDBuf.begin(), mDBuf.end(), 0.f);
    std::fill(mDly.begin(), mDly.end(), 0.f);
    for (int i = 0; i < kCombs; i++) {
        std::fill(mComb[i].begin(), mComb[i].end(), 0.f);
        mCombPos[i] = 0;
        mCombLp[i] = 0.f;
    }
    for (int i = 0; i < kAllpass; i++) {
        std::fill(mAp[i].begin(), mAp[i].end(), 0.f);
        mApPos[i] = 0;
    }
    mWp = mRp = mDwp = 0;
    mAcc = 0.0;
    mAccN = mDetAcc = 0;
    mVoiced = false;
    mHold = 0;
    mCand = -1.0;
    mMed[0] = mMed[1] = mMed[2] = 60.0;
    mMedI = 0;
    mHasNote = false;
    mC = 0.0;
    mPinInit = false;
    mPin = 800.0;
    mCompEnv = 0.f;
    mDlyLp = 0.f;
    mDlyCount = 0;
    mLp = 0.f;
    mDetectedHz = mCorrectedHz = 0.0;
    for (int i = 0; i < 3; i++) {
        mVo[i].g = 0;
        mVo[i].first = true;
        mVo[i].active = false;
    }
}

//-----------------------------------------------------------------------------
void Engine::setParams(const Params& p)
{
    mP = p;

    int nScales = 0;
    const ScaleDef* sc = scales(nScales);
    const int si = std::max(0, std::min(nScales - 1, p.scale));
    std::fill(mMask, mMask + 12, false);
    for (int i = 0; i < sc[si].count; i++)
        mMask[(p.key + sc[si].steps[i]) % 12] = true;

    const double w = clampf(p.width, 0.f, 100.f) / 100.0;
    mVo[0].iv = 0;
    mVo[0].want = 1.0;
    mVo[0].pan = 0.0;
    mVo[1].iv = p.h1iv;
    mVo[1].want = clampf(p.h1lvl, 0.f, 100.f) / 100.0;
    mVo[1].pan = -w;
    mVo[2].iv = p.h2iv;
    mVo[2].want = clampf(p.h2lvl, 0.f, 100.f) / 100.0;
    mVo[2].pan = w;

    // дисторшн
    const float dr = clampf(p.drive, 0.f, 100.f) / 100.f;
    const float mix = std::min(1.f, dr / 0.6f);
    mDrvIn = 1.f + dr * 14.f;
    mDrvWet = (mix * 0.95f) / (1.f + dr * 2.5f);
    mDrvDry = 1.f - mix * 0.85f;

    // компрессор
    const float c = clampf(p.comp, 0.f, 100.f);
    mCompThr = 0.16f;
    mCompRatio = 1.5f + c * 0.085f;
    mCompMakeup = dbToGain(c * 0.1f);
    mCompAtk = (float)std::exp(-1.0 / (0.003 * mSr));
    mCompRel = (float)std::exp(-1.0 / (0.120 * mSr));

    // дилей и реверб
    mDelayMix = clampf(p.delayMix, 0.f, 100.f) / 100.f;
    mRevWet = clampf(p.revMix, 0.f, 100.f) / 100.f * 1.4f;
    const float decay = std::max(0.2f, p.revDecay);
    for (int i = 0; i < kCombs; i++) {
        const float dSec = mCombLen[i] / (float)mSr;
        mCombG[i] = std::pow(10.f, -3.f * dSec / decay);
    }

    mOutGain = dbToGain(p.outDb);
}

//-----------------------------------------------------------------------------
double Engine::detect()
{
    const int W = mW, tmax = mTmax, tmin = mTmin;
    if (mDwp < (uint32_t)(W + tmax + 2))
        return 0.0;

    const uint32_t start = (mDwp - (uint32_t)(W + tmax)) & kDMask;
    for (int i = 0; i < W + tmax; i++)
        mXs[(size_t)i] = mDBuf[(start + (uint32_t)i) & kDMask];

    double e = 0.0;
    for (int i = tmax; i < W + tmax; i++) {
        const double v = mXs[(size_t)i];
        e += v * v;
    }
    mRms = std::sqrt(e / (double)W);
    if (mRms < 0.004)
        return 0.0;

    mDd[0] = 0.0;
    for (int tau = 1; tau <= tmax; tau++) {
        double s = 0.0;
        for (int j = 0; j < W; j++) {
            const double df = mXs[(size_t)j] - mXs[(size_t)(j + tau)];
            s += df * df;
        }
        mDd[(size_t)tau] = s;
    }

    double run = 0.0;
    mCm[0] = 1.0;
    for (int tau = 1; tau <= tmax; tau++) {
        run += mDd[(size_t)tau];
        mCm[(size_t)tau] = run > 0.0 ? mDd[(size_t)tau] * tau / run : 1.0;
    }

    int found = -1;
    for (int tau = tmin; tau < tmax; tau++) {
        if (mCm[(size_t)tau] < 0.15) {
            while (tau + 1 < tmax && mCm[(size_t)(tau + 1)] < mCm[(size_t)tau])
                tau++;
            found = tau;
            break;
        }
    }
    if (found < 0) {
        double mn = 1e300;
        int mi = -1;
        for (int tau = tmin; tau < tmax; tau++) {
            if (mCm[(size_t)tau] < mn) {
                mn = mCm[(size_t)tau];
                mi = tau;
            }
        }
        if (mn < 0.3)
            found = mi;
        else
            return 0.0;
    }

    double t0 = (double)found;
    if (t0 > 1.0 && t0 < (double)(tmax - 1)) {
        const double a = mCm[(size_t)t0 - 1];
        const double b = mCm[(size_t)t0];
        const double c = mCm[(size_t)t0 + 1];
        const double den = a - 2.0 * b + c;
        if (std::fabs(den) > 1e-9)
            t0 = t0 + 0.5 * (a - c) / den;
    }
    return t0 * (double)mDec;
}

//-----------------------------------------------------------------------------
double Engine::snap(double midi) const
{
    const double r = std::round(midi);
    double best = r, bd = 1e300;
    for (int k = -7; k <= 7; k++) {
        const int n = (int)r + k;
        if (mMask[((n % 12) + 12) % 12]) {
            const double d = std::fabs((double)n - midi);
            if (d < bd) {
                bd = d;
                best = (double)n;
            }
        }
    }
    return best;
}

//-----------------------------------------------------------------------------
void Engine::step()
{
    const double per = detect();
    const Params& p = mP;
    const double alpha = p.retune <= 0.5f
                             ? 1.0
                             : 1.0 - std::exp(-((double)mDetInterval / mSr) * 1000.0 / (double)p.retune);

    bool ok = per > 0.0;
    const double mid = ok ? 69.0 + 12.0 * std::log2((mSr / per) / 440.0) : -1.0;

    if (ok && !mVoiced) {
        // начало фонации подтверждаем двумя согласованными замерами подряд
        if (!(mCand > 0.0 && std::fabs(mid - mCand) < 1.0))
            ok = false;
        mCand = mid;
    }
    else if (!ok) {
        mCand = -1.0;
    }

    if (ok) {
        if (!mVoiced) {
            mMed[0] = mMed[1] = mMed[2] = mid;
            mMedI = 0;
        }
        mMed[mMedI] = mid;
        mMedI = (mMedI + 1) % 3;
        const double a = mMed[0], b = mMed[1], c = mMed[2];
        const double mv = std::max(std::min(a, b), std::min(std::max(a, b), c));

        mVoiced = true;
        mHold = 4;

        if (mPinInit && std::fabs(per / mPin - 1.0) < 0.25)
            mPin += (per - mPin) * 0.6;
        else
            mPin = per;
        mPinInit = true;

        const double m = mv + (double)p.transpose;
        mMid = m;

        const double nearest = snap(m);
        if (!mHasNote || !mVoiced) {
            mNote = nearest;
            mHasNote = true;
        }
        else if (nearest != mNote && std::fabs(m - nearest) + 0.12 < std::fabs(m - mNote)) {
            mNote = nearest;
        }

        double dev = mNote - m;
        const double ad = std::fabs(dev);
        const double tol = (double)p.flex / 100.0;
        if (ad <= tol)
            dev = 0.0;
        else
            dev -= (dev > 0 ? 1.0 : -1.0) * tol;

        const double tgt = dev * ((double)p.amount / 100.0);
        mC += (tgt - mC) * alpha;
        mOutMidi = m + mC;

        mDetectedHz = mtof(m);
        mCorrectedHz = mtof(mOutMidi);
    }
    else {
        if (mHold > 0)
            mHold--;
        else
            mVoiced = false;
        mC *= 0.97;
        if (!mVoiced) {
            mDetectedHz = 0.0;
            mCorrectedHz = 0.0;
        }
    }
    updateVoices();
}

//-----------------------------------------------------------------------------
void Engine::updateVoices()
{
    const double lo = mSr / 1500.0;
    const double hi = mSr / 45.0;
    if (mVoiced) {
        double p0 = mSr / mtof(mOutMidi);
        p0 = std::max(lo, std::min(hi, p0));
        mVo[0].pOut = p0;
        mVo[0].tgt = mVo[0].want;   // лид звучит, пока есть фонация
        for (int i = 1; i < 3; i++) {
            Voice& v = mVo[i];
            const double hn = snap(mNote + v.iv);
            const double hm = hn + (mOutMidi - mNote);
            double pv = mSr / mtof(hm);
            v.pOut = std::max(lo, std::min(hi, pv));
            v.tgt = v.want;
        }
    }
    else {
        mVo[0].pOut = std::max(lo, std::min(hi, mPin));
        mVo[0].tgt = 0.0;
        mVo[1].tgt = 0.0;
        mVo[2].tgt = 0.0;
    }
}

//-----------------------------------------------------------------------------
double Engine::refine(double ref, double pred, double P) const
{
    const double h = (double)(int)(P * 0.3);
    const double R = (double)(int)(P * 0.25);
    if (pred + R + h >= (double)mWp)
        return pred;

    double best = -1e300, bestD = 0.0;
    for (double d = -R; d <= R; d += 1.0) {
        const double base = pred + d;
        double c = 0.0, e = 1e-9;
        for (double j = -h; j <= h; j += 2.0) {
            const double a = mIn[((uint32_t)(ref + j)) & kRingMask];
            const double b = mIn[((uint32_t)(base + j)) & kRingMask];
            c += a * b;
            e += b * b;
        }
        const double score = c / std::sqrt(e);
        if (score > best) {
            best = score;
            bestD = d;
        }
    }
    return pred + bestD;
}

//-----------------------------------------------------------------------------
void Engine::generate()
{
    const uint32_t wp = mWp;
    const int n = mBlkN;
    const double Pin = mPin;
    double Pg = std::min(Pin, (double)mD / 2.8);
    if (Pg < 4.0)
        Pg = 4.0;

    for (int vi = 0; vi < 3; vi++) {
        Voice& v = mVo[vi];
        v.g += (v.tgt - v.g) * 0.25;
        if (v.g < 0.002 && v.tgt == 0.0) {
            v.active = false;
            v.first = true;
            continue;
        }
        if (!v.active) {
            v.active = true;
            v.first = true;
            v.sm = (double)wp - (double)n + Pg;
        }

        double scale = std::min(1.0, v.pOut / Pg);
        if (scale < 0.25)
            scale = 0.25;
        double gl = v.g * scale;
        double gr = v.g * scale;
        if (v.pan > 0.0)
            gl *= (1.0 - 0.85 * v.pan);
        else if (v.pan < 0.0)
            gr *= (1.0 + 0.85 * v.pan);

        int guard = 0;
        while (v.sm - Pg < (double)wp && guard++ < 64) {
            const double desired = v.sm - (double)mD;
            if (v.first) {
                v.am = std::round(desired);
                v.first = false;
            }
            else {
                int g2 = 0;
                while (v.am < desired - Pin * 0.5 && g2++ < 12)
                    v.am = refine(v.am, v.am + std::round(Pin), Pin);
                if (v.am < desired - Pin * 1.5 || v.am > desired + Pin * 1.5)
                    v.am = std::round(desired);
            }

            // ── грейн с окном Ханна ──
            const double sm = v.sm;
            const int ism = (int)std::floor(sm);
            const double frac = sm - (double)ism;
            const int L = (int)std::ceil(Pg) + 1;
            for (int k = -L; k <= L; k++) {
                const double pos = (double)k - frac;
                if (pos <= -Pg || pos >= Pg)
                    continue;
                const double w = 0.5 + 0.5 * std::cos(kPi * pos / Pg);
                const double ip = v.am + pos;
                const int i0 = (int)std::floor(ip);
                if (i0 + 1 >= (int)wp)
                    continue;
                const double fr = ip - (double)i0;
                const float s = mIn[((uint32_t)i0) & kRingMask] * (float)(1.0 - fr) +
                                mIn[((uint32_t)i0 + 1u) & kRingMask] * (float)fr;
                const uint32_t o = ((uint32_t)(ism + k)) & kRingMask;
                mOL[o] += (float)(s * w * gl);
                mOR[o] += (float)(s * w * gr);
            }
            v.sm += v.pOut;
        }
    }
}

//-----------------------------------------------------------------------------
void Engine::applyFx(float* l, float* r, int n)
{
    // 1) дисторшн
    if (mDrvWet > 0.0005f || mDrvDry < 0.9995f) {
        for (int i = 0; i < n; i++) {
            const float xl = shape(l[i] * mDrvIn);
            const float xr = shape(r[i] * mDrvIn);
            l[i] = l[i] * mDrvDry + xl * mDrvWet;
            r[i] = r[i] * mDrvDry + xr * mDrvWet;
        }
    }

    // 2) компрессор (общий канал, fast attack / medium release)
    if (mCompRatio > 1.05f) {
        for (int i = 0; i < n; i++) {
            const float x = std::max(std::fabs(l[i]), std::fabs(r[i]));
            mCompEnv = x > mCompEnv ? x + (x - mCompEnv) * (1.f - mCompAtk) : x + (x - mCompEnv) * (1.f - mCompRel);
            float g = 1.f;
            if (mCompEnv > mCompThr && mCompEnv > 1e-6f)
                g = std::pow(mCompThr / mCompEnv, 1.f - 1.f / mCompRatio);
            l[i] *= g * mCompMakeup;
            r[i] *= g * mCompMakeup;
        }
    }

    // 3) пинг-понг дилей (320 мс, тёмные повторы)
    if (mDelayMix > 0.0005f && mDlyLen > 8) {
        const float mix = mDelayMix * 0.6f;
        for (int i = 0; i < n; i++) {
            const float y = mDly[mDlyWp];
            mDlyLp += (y - mDlyLp) * 0.30f; // ~4–5 кГц
            const float yd = mDlyLp;
            const float x = 0.5f * (l[i] + r[i]);
            mDly[mDlyWp] = x + 0.28f * yd;
            mDlyWp = (mDlyWp + 1u) % (uint32_t)mDlyLen;
            if ((mDlyCount++ & 1) == 0)
                l[i] += yd * mix;
            else
                r[i] += yd * mix;
        }
    }

    // 4) реверб Шрёдера (4 комб + 2 allpass)
    if (mRevWet > 0.0005f) {
        const float x0 = 0.35f * (mDelayMix > 0.0005f ? 1.f : 1.f);
        for (int i = 0; i < n; i++) {
            const float in = 0.5f * (l[i] + r[i]) * x0;
            float acc = 0.f;
            for (int c = 0; c < kCombs; c++) {
                const size_t len = mComb[c].size();
                const uint32_t pos = mCombPos[c];
                const float y = mComb[c][pos];
                mCombLp[c] = y + (mCombLp[c] - y) * 0.35f; // демпфирование верха
                mComb[c][pos] = in + mCombG[c] * mCombLp[c];
                mCombPos[c] = (pos + 1u) % (uint32_t)len;
                acc += y;
            }
            acc *= 0.25f;
            for (int a = 0; a < kAllpass; a++) {
                const size_t len = mAp[a].size();
                const uint32_t pos = mApPos[a];
                const float d = mAp[a][pos];
                const float y = d - 0.5f * acc;
                mAp[a][pos] = acc + 0.5f * y;
                mApPos[a] = (pos + 1u) % (uint32_t)len;
                acc = y;
            }
            l[i] += acc * mRevWet;
            r[i] += acc * mRevWet;
        }
    }

    // 5) выходной gain + мягкий ограничитель
    const float og = mOutGain;
    for (int i = 0; i < n; i++) {
        float a = l[i] * og;
        float b = r[i] * og;
        const float th = 0.9f;
        float aa = std::fabs(a), bb = std::fabs(b);
        if (aa > th)
            a = (a < 0 ? -1.f : 1.f) * (th + 0.1f * std::tanh((aa - th) / 0.1f));
        if (bb > th)
            b = (b < 0 ? -1.f : 1.f) * (th + 0.1f * std::tanh((bb - th) / 0.1f));
        l[i] = a;
        r[i] = b;
    }
}

//-----------------------------------------------------------------------------
void Engine::process(const float* const* inputs, int numInCh, float* const* outputs, int numOutCh, int n)
{
    if (n <= 0)
        return;

    // ── запись входа (моно-сумма) + накопление для детектора ──
    for (int i = 0; i < n; i++) {
        float s = 0.f;
        for (int c = 0; c < numInCh; c++)
            s += inputs[c][i];
        if (numInCh > 1)
            s /= (float)numInCh;

        // ФНЧ ~90 Гц перед детектором (alpha = 2*pi*fc/sr при fc = 90 Гц)
        mLp += (s - mLp) * 0.012f;
        const float hp = s - mLp;

        mIn[(mWp + (uint32_t)i) & kRingMask] = hp;
        mAcc += hp;
        if (++mAccN >= mDec) {
            mDBuf[mDwp & kDMask] = (float)(mAcc / (double)mDec);
            mDwp++;
            mAcc = 0.0;
            mAccN = 0;
        }
    }
    mWp += (uint32_t)n;
    mBlkN = n;

    mDetAcc += n;
    if (mDetAcc >= 512) {
        mDetInterval = mDetAcc;
        mDetAcc = 0;
        step();
    }

    generate();

    // ── чтение из кольцевого буфера ──
    if ((int)mTmpL.size() < n) {
        mTmpL.resize((size_t)n);
        mTmpR.resize((size_t)n);
    }
    for (int i = 0; i < n; i++) {
        const uint32_t idx = (mRp + (uint32_t)i) & kRingMask;
        mTmpL[(size_t)i] = mOL[idx];
        mTmpR[(size_t)i] = mOR[idx];
        mOL[idx] = 0.f;
        mOR[idx] = 0.f;
    }
    mRp += (uint32_t)n;

    applyFx(mTmpL.data(), mTmpR.data(), n);

    // ── запись в выход ──
    const int outCh = numOutCh > 0 ? numOutCh : 1;
    for (int i = 0; i < n; i++) {
        const float a = mTmpL[(size_t)i];
        const float b = mTmpR[(size_t)i];
        for (int c = 0; c < outCh; c++)
            outputs[c][i] = (c == 0) ? a : b;
    }
}

} // namespace TuneForge
