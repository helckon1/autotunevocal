//-----------------------------------------------------------------------------
// TuneForge — DSP: детектор высоты тона (YIN) + пересинтез (PSOLA) + FX
//-----------------------------------------------------------------------------
#pragma once

#include "params.h"
#include <cstdint>
#include <vector>

namespace TuneForge {

class Engine {
public:
    void prepare(double sampleRate);
    void reset();
    void setParams(const Params& p);

    // inputs[0..numInCh-1] → outputs[0..numOutCh-1], n сэмплов на канал
    void process(const float* const* inputs, int numInCh, float* const* outputs, int numOutCh, int n);

    // для тестов
    double detectedHz() const { return mDetectedHz; }
    double correctedHz() const { return mCorrectedHz; }

private:
    double detect();                 // период в сэмплах или 0
    double snap(double midi) const;  // ближайшая нота гаммы
    void step();
    void updateVoices();
    void generate();
    double refine(double ref, double pred, double P) const;
    void applyFx(float* l, float* r, int n);

    static constexpr int kRingBits = 16;
    static constexpr int kRingSize = 1 << kRingBits;
    static constexpr int kRingMask = kRingSize - 1;
    static constexpr int kDBits = 13;
    static constexpr int kDSize = 1 << kDBits;
    static constexpr int kDMask = kDSize - 1;
    static constexpr double kPi = 3.14159265358979323846;

    double mSr = 48000.0;
    int mDec = 4;
    double mDSr = 12000.0;
    int mW = 480;
    int mTmax = 171, mTmin = 36;
    int mD = 1728;

    std::vector<float> mIn, mOL, mOR, mDBuf, mXs, mDd, mCm, mTmpL, mTmpR;
    uint32_t mWp = 0, mRp = 0, mDwp = 0;
    double mAcc = 0.0;
    int mAccN = 0, mBlkN = 128, mDetAcc = 0, mDetInterval = 512;

    bool mVoiced = false;
    int mHold = 0;
    double mCand = -1.0;
    double mMed[3] = {60, 60, 60};
    int mMedI = 0;
    double mMid = 60.0, mNote = 60.0;
    bool mHasNote = false;
    double mC = 0.0, mOutMidi = 60.0;
    double mRms = 0.0;
    double mDetectedHz = 0.0, mCorrectedHz = 0.0;

    double mPin = 800.0;
    bool mPinInit = false;

    struct Voice {
        double iv = 0;
        double want = 0;
        double tgt = 0;
        double g = 0;
        double pan = 0;
        double sm = 0, am = 0;
        bool first = true, active = false;
        double pOut = 800;
    };
    Voice mVo[3];

    Params mP;
    bool mMask[12] = {true, true, true, true, true, true, true, true, true, true, true, true};

    // FX: входной ФНЧ
    float mLp = 0.f;
    // FX: дисторшн
    float mDrvIn = 1.f, mDrvWet = 0.f, mDrvDry = 1.f;
    // FX: компрессор
    float mCompEnv = 0.f, mCompThr = 0.16f, mCompRatio = 5.f, mCompMakeup = 1.f, mCompAtk = 0.f, mCompRel = 0.f;
    // FX: пинг-понг дилей (320 мс)
    std::vector<float> mDly;
    uint32_t mDlyWp = 0;
    int mDlyLen = 15360;
    float mDlyLp = 0.f;
    int mDlyCount = 0;
    float mDelayMix = 0.f;
    // FX: реверб Шрёдера
    static constexpr int kCombs = 4;
    static constexpr int kAllpass = 2;
    std::vector<float> mComb[kCombs];
    uint32_t mCombPos[kCombs] = {0, 0, 0, 0};
    float mCombLp[kCombs] = {0, 0, 0, 0};
    std::vector<float> mAp[kAllpass];
    uint32_t mApPos[kAllpass] = {0, 0};
    float mCombLen[kCombs] = {1557, 1617, 1491, 1422};
    float mApLen[kAllpass] = {225, 556};
    float mCombG[kCombs] = {0.8f, 0.8f, 0.8f, 0.8f};
    float mRevWet = 0.f;
    float mOutGain = 1.f;
};

} // namespace TuneForge
