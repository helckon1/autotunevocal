# TuneForge VST3 — настоящий плагин для FL Studio

Это **не веб-страница в обёртке**, а реальный VST3-плагин: скомпилированный модуль,
который FL Studio загружает в слот микшера наравне с Antares Auto-Tune, Waves и прочими.

Автотюн в нём — тот же алгоритм, что в веб-версии проекта: детектор высоты тона **YIN**
→ привязка к ноте гаммы → пересинтез голоса методом **PSOLA** (лид + 2 гармонии,
панорамированные по ширине), затем дисторшн, компрессор, пинг-понг дилей и реверб Шрёдера.

## Что подтверждено проверками

| Проверка | Результат |
|---|---|
| Официальный валидатор Steinberg (`validator`) | **47 тестов пройдено, 0 провалов** |
| Собственный тест-хост (`test/verify.cpp`) | **17/17 PASS** |
| Питч-коррекция через реальный `process()` | вход 224.49 Гц (ля3 +35 ¢) → **выход 220.19 Гц** |
| `Amount = 0` | 224.49 → 224.70 Гц (коррекция отключается) |
| Смена тональности параметром `Key`/`Scale` | применяется, выход 220.19 Гц |
| Состояние `getState → setState → getState` | 68 байт, побайтово совпадает |
| Контроллер: параметры и пресеты | 18 параметров, `Preset` отдаёт строки («Utopia / Astro», «Lo-Fi / Bedroom», `Key = A`, `Scale = Minor`) |

## Сборка на GitHub (локально ничего ставить не нужно)

В репозитории уже лежит workflow **`.github/workflows/build-vst3.yml`**.

1. Создайте репозиторий на GitHub и запушьте проект (`git add -A && git commit && git push`).
2. Откройте вкладку **Actions → Build VST3** — он запустится сам на push в `main`/`master`.
3. Когда сборка станет зелёной, нажмите на прогон и скачайте **Artifacts**:

   | Артефакт | Что внутри |
   |---|---|
   | `TuneForge-vst3-windows` | `tuneforge_x86_64.vst3` — **для FL Studio на Windows** |
   | `TuneForge-vst3-linux` | `tuneforge.vst3` для Linux-версии FL Studio |
   | `TuneForge-vst3-macos` | `tuneforge.vst3` для macOS |
   | `TuneForge-web` | `index.html` — веб-версия плагина |

   Артефакты хранятся 90 дней.
4. Чтобы получить **релиз**, поставьте тег и запушьте:
   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   ```
   Workflow соберёт всё то же самое и создаст Release с этими zip-файлами.

Что делает CI: клонирует VST3 SDK (только нужные подмодули — `base`, `pluginterfaces`,
`public.sdk`, `cmake`; `vstgui4` не нужен), собирает плагин CMake'ом, а на Linux-джобе
дополнительно гоняет **валидатор Steinberg** и **17 офлайн-проверок** — если они красные,
сборка упадёт и артефакт не выдастся. Windows-сборка идёт на MSVC (`/utf-8` + `NOMINMAX`
уже прописаны в CMake, чтобы кириллица в пресетах не «кракозябрилась»).

Ручная (не через GitHub) сборка — ниже.

---

## Сборка вручную

Нужны: **CMake ≥ 3.25**, компилятор C++17, и [VST3 SDK](https://github.com/steinbergmedia/vst3sdk).

```bash
git clone --recursive https://github.com/steinbergmedia/vst3sdk
```

### Windows (для FL Studio)

```powershell
# в PowerShell из папки vst3/
.\build-windows.ps1 -SdkPath C:\путь\к\vst3sdk
# или через переменную окружения VST3_SDK_PATH
```

Готовый пакет: `build\VST3\Release\tuneforge_x86_64.vst3`.

Установка: скопировать папку `tuneforge_x86_64.vst3` в
`C:\Program Files\Common Files\VST3\`, во FL Studio: **Options → File → Manage plugins → Refresh**,
затем в микшере в слот плагина и **Browse parameters** в меню окна плагина.

### Linux

```bash
./build-linux.sh            # или: cmake -B build -DVST3_SDK_PATH=~/vst3sdk && cmake --build build -j
```

Результат: `build/VST3/Release/tuneforge.vst3/Contents/x86_64-linux/tuneforge.so`
(FL Studio на Linux ищет VST3 в `~/.vst3`).

### macOS

```bash
cmake -B build -DVST3_SDK_PATH=/путь/к/vst3sdk
cmake --build build --config Release
# результат: build/VST3/Release/tuneforge.vst3
```

## Проверка без хоста

```bash
./test/build.sh     # собирает test/verify.cpp и прогоняет 17 проверок
```

## Параметры (18)

| Параметр | Диапазон | Назначение |
|---|---|---|
| Preset | список, 29 | пресеты артистов и жанров (см. ниже) |
| Retune | 0–300 мс | скорость привязки; 0 — мгновенный «робот» |
| Amount | 0–100 % | глубина коррекции; 0 — полный bypass тюнера |
| Flex | 0–50 ¢ | допуск: внутри него голос не правится |
| Transpose | −12…+12 полутонов | сдвиг **до** привязки к гамме |
| Key | C…B | тональность бита |
| Scale | 8 гамм | хроматическая, мажор, минор, пентатоники, гарм. минор, фригийский, дорийский |
| Voice 1 / Voice 2 Int | −24…+24 | интервалы параллельных голосов (тянутся к гамме) |
| Voice 1 / Voice 2 Lvl | 0–100 % | их уровень |
| Width | 0–100 % | ширина стерео слоёв |
| Drive | 0–100 % | транзисторная насыщенность (ядро звука Yeat / Travis) |
| Comp | 0–100 % | компрессор (от мягкого до «в хлам») |
| Delay Mix | 0–100 % | пинг-понг дилей 320 мс, тёмные повторы |
| Reverb Mix / Decay | % / 0.2–6 с | реверб Шрёдера (4 комб + 2 allpass) |
| Output | −18…+6 дБ | выходной уровень |

## Пресеты (29)

Сгенерированы из `src/audio/presets.ts` скриптом `tools/gen-presets.py` — C++ и веб-версия
звучат одинаково.

- **Travis Scott:** Utopia / Astro, Highest in the Room, Goosebumps, Adlibs (Straight Up)
- **Kanye West:** 808s & Heartbreak, Runaway (аутро), Yeezus (грязный), DONDA (raw / хор)
- **Yeat:** Lyfë (melodic rage), 2 Alivë (blown-out), Talk (мелодичный)
- **madk1d:** Digicore (hyperpop), Rage (агрессия), Pitched-up (высокий)
- **Villain:** Dark Trap (тёмный), Dark Pop (кинематограф)
- **Жанры:** Melodic Trap, Rage, Hyperpop, Emo / Plug, R&B, Pop, Drill, Phonk, Cloud / Ambient, Hard-Tune (T-Pain), Хор / Harmonizer, Natural / Transparent, Lo-Fi / Bedroom

Пресет **не меняет тональность** — `Key` всегда ваш.

После правки `src/audio/presets.ts` перегенерируйте таблицу:

```bash
python3 tools/gen-presets.py
```

## Установка и работа в FL Studio

1. Поместите `.vst3` в папку VST3 (обычно `C:\Program Files\Common Files\VST3`).
2. FL Studio → **Options → File → Manage plugins → Refresh plugin list**.
3. Перетащите **TuneForge** в слот микшера (например, слот 3) на дорожке с вокалом.
4. Включите запись дорожки (R) и выберите вход с микрофона во вкладке **Audio** окна плагина.
5. Окно плагина → меню (стрелка слева сверху) → **Browse parameters**: все 18 параметров
   появятся в браузере FL, их можно крутить мышкой и назначать на любой ручкой.
6. Выберите **Preset** (там названия пресетов), задайте **Key** под минус.
7. Пишите под бит. Готовый дубль выгрузите из **Rec** веб-версии или записывайте
   в FL отдельным треком.

Полезно: **Options → Audio → Buffer length** уменьшите (128–256 сэмплов) — задержка
плагина ≈ 36 мс алгоритма плюс буфер звуковой карты. Следите, чтобы не было
обратной связи: мониторинг лучше вести в наушниках.

## Ограничения v1

- **Своего GUI нет** (`createView` возвращает `nullptr`): параметры управляются через
  generic-редактор/браузер параметров хоста. Полный интерфейс с осциллографом высоты тона,
  клавиатурой гаммы и студией записи — в веб-версии проекта.
- Своя гамма «по клавишам» и 5-полосный EQ есть только в веб-версии; здесь — 8 готовых гамм.
- DSP монофонический (как и веб-версия): стерео-вход сводится в моно для детектора.

## Структура

```
vst3/
├── CMakeLists.txt              сборка: подключает VST3 SDK и плагин
├── build-windows.ps1           сборка под Windows (Visual Studio)
├── build-linux.sh              сборка под Linux
├── plugin/
│   ├── CMakeLists.txt
│   └── source/
│       ├── dsp.h / dsp.cpp     YIN + PSOLA + drive/comp/delay/reverb
│       ├── params.h            параметры и таблица пресетов
│       ├── presets.h           СГЕНЕРИРОВАНО tools/gen-presets.py
│       ├── paramdefs.h         метаданные + «нормализованное ↔ значение»
│       ├── processor.h/.cpp    IAudioProcessor, process(), state
│       ├── controller.h/.cpp   IEditController, параметры, пресеты
│       ├── stateio.h           сериализация состояния
│       ├── factory.cpp         фабрика VST3
│       └── ids.h, version.h
└── test/
    ├── verify.cpp              17 офлайн-проверок без хоста
    ├── dsptest.cpp             проверка DSP-движка отдельно
    └── build.sh                сборка и прогон тестов
```
