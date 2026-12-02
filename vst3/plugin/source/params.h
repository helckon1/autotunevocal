//-----------------------------------------------------------------------------
// TuneForge — Auto-Tune аналог для VST 3 (FL Studio и другие хосты)
// Параметры плагина и таблица пресетов.
//-----------------------------------------------------------------------------
#pragma once

namespace TuneForge {

//-----------------------------------------------------------------------------
// ID параметров (должны совпадать между processor и controller)
//-----------------------------------------------------------------------------
enum ParamID : unsigned int {
    kPreset = 0,     // список пресетов
    kRetune,         // мс, 0 = мгновенно
    kAmount,         // %
    kFlex,           // центы допуска
    kTranspose,      // полутоны
    kKey,            // тональность C..B
    kScale,          // гамма
    kVoice1Int,      // полутоны
    kVoice1Lvl,      // %
    kVoice2Int,
    kVoice2Lvl,
    kWidth,          // %
    kDrive,          // %
    kComp,           // %
    kDelayMix,       // %
    kRevMix,         // %
    kRevDecay,       // сек
    kOutDb,          // дБ
    kNumParams
};

//-----------------------------------------------------------------------------
// Гаммы
//-----------------------------------------------------------------------------
struct ScaleDef {
    const char* name;
    int steps[12];
    int count;
};

inline const ScaleDef* scales(int& count) {
    static const ScaleDef s[] = {
        {"Chromatic",        {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11}, 12},
        {"Major",            {0, 2, 4, 5, 7, 9, 11, 0, 0, 0, 0, 0}, 7},
        {"Minor",            {0, 2, 3, 5, 7, 8, 10, 0, 0, 0, 0, 0}, 7},
        {"Pentatonic Minor", {0, 3, 5, 7, 10, 0, 0, 0, 0, 0, 0, 0}, 5},
        {"Pentatonic Major", {0, 2, 4, 7, 9, 0, 0, 0, 0, 0, 0, 0}, 5},
        {"Harmonic Minor",   {0, 2, 3, 5, 7, 8, 11, 0, 0, 0, 0, 0}, 7},
        {"Phrygian",         {0, 1, 3, 5, 7, 8, 10, 0, 0, 0, 0, 0}, 7},
        {"Dorian",           {0, 2, 3, 5, 7, 9, 10, 0, 0, 0, 0, 0}, 7},
    };
    count = (int)(sizeof(s) / sizeof(s[0]));
    return s;
}

inline const char* keyName(int k) {
    static const char* n[12] = {"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"};
    return n[(k < 0 ? 0 : k > 11 ? 11 : k)];
}

//-----------------------------------------------------------------------------
// Все значения параметров в одном месте (их же пишет/читает state)
//-----------------------------------------------------------------------------
struct Params {
    int key = 9;              // A
    int scale = 2;            // Minor
    float retune = 20.f;      // мс
    float amount = 100.f;     // %
    float flex = 0.f;         // центы
    int transpose = 0;        // полутоны
    int h1iv = 12;            // интервал голоса 1
    float h1lvl = 0.f;        // %
    int h2iv = 7;
    float h2lvl = 0.f;
    float width = 65.f;       // %
    float drive = 0.f;        // %
    float comp = 45.f;        // %
    float delayMix = 0.f;     // %
    float revMix = 10.f;      // %
    float revDecay = 1.8f;    // сек
    float outDb = 0.f;        // дБ
};

//-----------------------------------------------------------------------------
// Пресеты (сгенерировано из веб-версии: src/audio/presets.ts)
// Пресет НЕ меняет тональность (key) — её всегда задаёт пользователь.
//-----------------------------------------------------------------------------
struct PresetDef {
    const char* name;
    Params p;
};

#include "presets.h"   // генерируется скриптом tools/gen-presets.py

} // namespace TuneForge
