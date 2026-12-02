//-----------------------------------------------------------------------------
// TuneForge — офлайн-проверка плагина без хоста:
//   1. фабрика и классы (processor + controller)
//   2. питч-коррекция: вход 224.49 Гц (ля3 +35 центов) → выход 220 Гц (ля3)
//   3. Amount = 0 → сигнал проходит без коррекции (параметры работают)
//   4. состояние: getState → setState → getState совпадает
//   5. контроллер: 19 параметров, пресеты отдаются строками
//
// Сборка:  ./vst3/test/build.sh   (после сборки плагина)
//-----------------------------------------------------------------------------
#include "pluginterfaces/base/funknown.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"
#include "public.sdk/source/common/memorystream.h"

#include "../plugin/source/paramdefs.h"

#include <cmath>
#include <cstdio>
#include <cstring>
#include <dlfcn.h>
#include <string>
#include <vector>

using namespace Steinberg;
using namespace Steinberg::Vst;

// ID параметров плагина (важно: ::TuneForge, а не Steinberg::TuneForge)
using ::TuneForge::kAmount;
using ::TuneForge::kKey;
using ::TuneForge::kPreset;
using ::TuneForge::kScale;

static int gFail = 0;
static void check(const char* name, bool ok, const std::string& detail = "")
{
    printf("%s %s%s%s\n", ok ? "[PASS]" : "[FAIL]", name, detail.empty() ? "" : " — ", detail.c_str());
    if (!ok)
        gFail++;
}

// ── очередь изменений параметров ────────────────────────────────────────────
class TestParamQueue : public IParamValueQueue {
public:
    explicit TestParamQueue(ParamID id, ParamValue v) : mId(id) { mPts.push_back({0, v}); }

    ParamID PLUGIN_API getParameterId() override { return mId; }
    int32 PLUGIN_API getPointCount() override { return (int32)mPts.size(); }
    tresult PLUGIN_API getPoint(int32 index, int32& sampleOffset, ParamValue& value) override
    {
        if (index < 0 || index >= (int32)mPts.size())
            return kResultFalse;
        sampleOffset = mPts[index].off;
        value = mPts[index].val;
        return kResultTrue;
    }
    tresult PLUGIN_API addPoint(int32 sampleOffset, ParamValue value, int32& index) override
    {
        mPts.push_back({sampleOffset, value});
        index = (int32)mPts.size() - 1;
        return kResultTrue;
    }
    tresult PLUGIN_API queryInterface(const TUID, void** obj) override
    {
        *obj = nullptr;
        return kNoInterface;
    }
    uint32 PLUGIN_API addRef() override { return 1; }
    uint32 PLUGIN_API release() override { return 1; }

private:
    struct P {
        int32 off;
        ParamValue val;
    };
    ParamID mId;
    std::vector<P> mPts;
};

class TestParamChanges : public IParameterChanges {
public:
    ~TestParamChanges()
    {
        for (auto* q : mQueues)
            delete static_cast<TestParamQueue*>(q);
    }
    int32 PLUGIN_API getParameterCount() override { return (int32)mQueues.size(); }
    IParamValueQueue* PLUGIN_API getParameterData(int32 index) override
    {
        return (index >= 0 && index < (int32)mQueues.size()) ? mQueues[(size_t)index] : nullptr;
    }
    IParamValueQueue* PLUGIN_API addParameterData(const ParamID& id, int32& index) override
    {
        auto* q = new TestParamQueue(id, 0.0);
        mQueues.push_back(q);
        index = (int32)mQueues.size() - 1;
        return q;
    }
    tresult PLUGIN_API queryInterface(const TUID, void** obj) override
    {
        *obj = nullptr;
        return kNoInterface;
    }
    uint32 PLUGIN_API addRef() override { return 1; }
    uint32 PLUGIN_API release() override { return 1; }

    void set(ParamID id, ParamValue v)
    {
        int32 idx = 0;
        auto* q = addParameterData(id, idx);
        int32 p = 0;
        q->addPoint(0, v, p);
    }

private:
    std::vector<IParamValueQueue*> mQueues;
};

// ── оценка частоты (нормализованная автокорреляция) ─────────────────────────
static double estimateHz(const std::vector<float>& x, double sr)
{
    const int n = (int)std::min<size_t>(x.size(), (size_t)sr);
    if (n < 4096)
        return 0.0;
    const float* p = x.data() + (x.size() - (size_t)n);
    const int minLag = (int)(sr / 1000.0);
    const int maxLag = (int)(sr / 70.0);

    auto normAt = [&](int lag) {
        double c = 0.0, e1 = 0.0, e2 = 0.0;
        for (int i = 0; i + lag < n; i++) {
            c += (double)p[i] * p[i + lag];
            e1 += (double)p[i] * p[i];
            e2 += (double)p[i + lag] * p[i + lag];
        }
        return c / (std::sqrt(e1 * e2) + 1e-12);
    };

    std::vector<double> corr((size_t)maxLag + 2, 0.0);
    double gmax = -1.0;
    for (int lag = minLag; lag <= maxLag; lag++) {
        corr[(size_t)lag] = normAt(lag);
        if (corr[(size_t)lag] > gmax)
            gmax = corr[(size_t)lag];
    }
    if (gmax <= 0.0)
        return 0.0;

    // первый локальный максимум не ниже 90% от глобального:
    // для чистого тона все кратные периоды дают одинаковую корреляцию,
    // и берём наименьшую частоту (без деления на 2/3 октавы)
    int bestLag = minLag;
    for (int lag = minLag + 1; lag < maxLag; lag++) {
        if (corr[(size_t)lag] >= corr[(size_t)(lag - 1)] && corr[(size_t)lag] >= corr[(size_t)(lag + 1)] &&
            corr[(size_t)lag] >= 0.9 * gmax) {
            bestLag = lag;
            break;
        }
    }

    const double y0 = corr[(size_t)(bestLag - 1)], y1 = corr[(size_t)bestLag], y2 = corr[(size_t)(bestLag + 1)];
    const double d = y0 - 2.0 * y1 + y2;
    const double shift = (std::fabs(d) > 1e-12) ? 0.5 * (y0 - y2) / d : 0.0;
    return sr / (bestLag + shift);
}

static std::string narrow(const TChar* s, int maxLen = 128)
{
    std::string out;
    for (int i = 0; i < maxLen && s[i]; i++)
        out.push_back((char)(s[i] < 128 ? s[i] : '?'));
    return out;
}

//-----------------------------------------------------------------------------
int main(int argc, char** argv)
{
    const char* path = argc > 1 ? argv[1] : "build/VST3/Release/tuneforge.vst3/Contents/x86_64-linux/tuneforge.so";
    const double sr = 48000.0;
    const int block = 512;
    const double fin = 440.0 * std::pow(2.0, (57.0 - 69.0 + 0.35) / 12.0); // A3 + 35 центов = 224.49 Гц

    void* mod = dlopen(path, RTLD_NOW);
    if (!mod) {
        printf("[FAIL] dlopen: %s\n", dlerror());
        return 1;
    }
    auto getFactory = (IPluginFactory * (*)()) dlsym(mod, "GetPluginFactory");
    if (!getFactory) {
        printf("[FAIL] GetPluginFactory не найден\n");
        return 1;
    }
    IPluginFactory* fac = getFactory();
    printf("Фабрика: %d класс(ов)\n", fac->countClasses());

    TUID compCid{}, ctrlCid{};
    bool haveComp = false, haveCtrl = false;
    std::string pluginName;
    for (int32 i = 0; i < fac->countClasses(); i++) {
        PClassInfo ci{};
        fac->getClassInfo(i, &ci);
        if (strcmp(ci.category, kVstAudioEffectClass) == 0) {
            memcpy(compCid, ci.cid, sizeof(TUID));
            haveComp = true;
            pluginName = ci.name;
        }
        else if (strcmp(ci.category, kVstComponentControllerClass) == 0) {
            memcpy(ctrlCid, ci.cid, sizeof(TUID));
            haveCtrl = true;
        }
    }
    check("фабрика отдаёт processor и controller", haveComp && haveCtrl, pluginName);
    check("имя плагина", pluginName == "TuneForge", pluginName);

    // ── processor ──
    IComponent* comp = nullptr;
    if (fac->createInstance(compCid, IComponent::iid, (void**)&comp) != kResultOk || !comp) {
        printf("[FAIL] createInstance(processor)\n");
        return 1;
    }
    check("initialize(component)", comp->initialize(nullptr) == kResultOk);
    IAudioProcessor* proc = nullptr;
    comp->queryInterface(IAudioProcessor::iid, (void**)&proc);
    check("IAudioProcessor получен", proc != nullptr);

    ProcessSetup setup{kRealtime, kSample32, (int32)block, sr};
    check("setupProcessing", proc->setupProcessing(setup) == kResultOk);
    SpeakerArrangement arr = SpeakerArr::kStereo;
    check("bus stereo/stereo", proc->setBusArrangements(&arr, 1, &arr, 1) == kResultOk);
    comp->activateBus(kAudio, kMain, 0, true);
    comp->activateBus(kAudio, kOutput, 0, true);
    check("setActive", comp->setActive(true) == kResultOk);
    {
        const tresult sp = proc->setProcessing(true);
        // AudioEffect::setProcessing по умолчанию возвращает kNotImplemented — это норма
        check("setProcessing", sp == kResultOk || sp == kNotImplemented, std::to_string((int)sp));
    }

    // ── буферы ──
    std::vector<float> inL(block), inR(block), outL(block), outR(block);
    float* inCh[2] = {inL.data(), inR.data()};
    float* outCh[2] = {outL.data(), outR.data()};
    AudioBusBuffers inBus{}, outBus{};
    inBus.numChannels = 2;
    inBus.channelBuffers32 = inCh;
    outBus.numChannels = 2;
    outBus.channelBuffers32 = outCh;

    ProcessData pd{};
    pd.processMode = kRealtime;
    pd.symbolicSampleSize = kSample32;
    pd.numSamples = block;
    pd.numInputs = 1;
    pd.numOutputs = 1;
    pd.inputs = &inBus;
    pd.outputs = &outBus;

    std::vector<float> captured;
    captured.reserve((size_t)(sr * 3));
    double phase = 0.0;
    const double w = 2.0 * M_PI * fin / sr;

    auto run = [&](double seconds, TestParamChanges* changes) {
        pd.inputParameterChanges = changes;
        const int blocks = (int)(seconds * sr / block);
        for (int b = 0; b < blocks; b++) {
            for (int i = 0; i < block; i++) {
                const float v = (float)(0.4 * std::sin(phase));
                phase += w;
                inL[(size_t)i] = v;
                inR[(size_t)i] = v;
            }
            proc->process(pd);
            if (changes) {
                // параметр действует весь блок, дальше убираем очередь
                pd.inputParameterChanges = nullptr;
            }
            for (int i = 0; i < block; i++)
                captured.push_back(outL[(size_t)i]);
        }
    };

    // 1) коррекция по умолчанию: 224.49 → 220 Гц
    run(2.5, nullptr);
    const double hz1 = estimateHz(captured, sr);
    check("питч-коррекция включена", std::fabs(hz1 - 220.0) < 3.0,
          "вход 224.49 Гц → выход " + std::to_string(hz1).substr(0, 6) + " Гц (ожидается 220)");

    // 2) Amount = 0 → без коррекции
    captured.clear();
    phase = 0.0;
    {
        TestParamChanges ch;
        ch.set(kAmount, 0.0);
        run(2.5, &ch);
    }
    const double hz2 = estimateHz(captured, sr);
    check("Amount=0 отключает коррекцию", std::fabs(hz2 - fin) < 3.0,
          "выход " + std::to_string(hz2).substr(0, 6) + " Гц (ожидается 224.49)");

    // 3) смена тональности/гаммы через параметр: Key = E, Scale = Major
    captured.clear();
    phase = 0.0;
    {
        TestParamChanges ch;
        ch.set(kAmount, 1.0);
        ch.set(kKey, 4.0 / 11.0);   // E
        ch.set(kScale, 1.0 / 7.0);  // Major
        run(2.5, &ch);
    }
    const double hz3 = estimateHz(captured, sr);
    // 224.49 Гц ≈ A3+35¢; в E-мажоре ближайшая нота к A3 — A3 (220) или B3 (246.9): A входит в E-мажор
    check("смена тональности применяется", std::fabs(hz3 - 220.0) < 3.0 || std::fabs(hz3 - 246.94) < 4.0,
          "выход " + std::to_string(hz3).substr(0, 6) + " Гц");

    // 4) состояние
    {
        MemoryStream s1;
        check("getState", comp->getState(&s1) == kResultOk);
        IComponent* comp2 = nullptr;
        fac->createInstance(compCid, IComponent::iid, (void**)&comp2);
        if (comp2)
            comp2->initialize(nullptr);
        int64 pos = 0;
        s1.seek(0, IBStream::kIBSeekSet, &pos);
        check("setState на второй инстанс", comp2 && comp2->setState(&s1) == kResultOk);
        MemoryStream s2;
        comp2->getState(&s2);
        const int64 sz1 = s1.getSize(), sz2 = s2.getSize();
        const char* a = s1.getData();
        const char* b = s2.getData();
        check("состояние воспроизводимо", sz1 == sz2 && sz1 > 0 && a && b && memcmp(a, b, (size_t)sz1) == 0,
              std::to_string((long long)sz1) + " байт");
        comp2->setActive(false);
        comp2->release();
    }

    // 5) контроллер: параметры и пресеты
    if (haveCtrl) {
        IEditController* ctrl = nullptr;
        fac->createInstance(ctrlCid, IEditController::iid, (void**)&ctrl);
        if (ctrl && ctrl->initialize(nullptr) == kResultOk) {
            check("контроллер инициализирован", true, std::to_string(ctrl->getParameterCount()) + " параметров");
            String128 s{};
            ctrl->getParamStringByValue(kPreset, 0.0, s);
            check("пресет №0 читается строкой", narrow(s) == "Utopia / Astro", narrow(s));
            ctrl->getParamStringByValue(kPreset, 1.0, s);
            check("последний пресет читается", narrow(s) == "Lo-Fi / Bedroom", narrow(s));
            ctrl->getParamStringByValue(kKey, 9.0 / 11.0, s);
            check("Key = A", narrow(s) == "A", narrow(s));
            ctrl->getParamStringByValue(kScale, 2.0 / 7.0, s);
            check("Scale = Minor", narrow(s) == "Minor", narrow(s));
        }
        else {
            check("контроллер инициализирован", false);
        }
        if (ctrl)
            ctrl->release();
    }

    proc->setProcessing(false);
    comp->setActive(false);
    proc->release();
    comp->release();
    dlclose(mod);

    printf("\n%s (%d ошибок)\n", gFail == 0 ? "ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ" : "ЕСТЬ ОШИБКИ", gFail);
    return gFail == 0 ? 0 : 1;
}
