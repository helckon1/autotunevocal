# TuneForge — автотюн: веб-версия + настоящий VST3 для FL Studio

Аналог Auto-Tune на **Web Audio + AudioWorklet** (в браузере) и тот же алгоритм,
собранный как **настоящий VST3-плагин на C++** (детектор YIN → привязка к гамме →
пересинтез PSOLA → дисторшн/компрессор/дилей/реверб). 29 пресетов артистов и жанров.

---

## Где что лежит

| Путь | Что это |
|---|---|
| `dist/index.html` | **Готовая веб-версия** — один файл, открывается в браузере |
| `src/` | Исходники веб-версии (React + Tailwind + Web Audio) |
| `vst3/` | Исходники VST3-плагина (C++17, CMake) |
| `vst3/README.md` | Документация плагина: параметры, пресеты, ограничения |
| `.github/workflows/build-vst3.yml` | CI: собирает VST3 под Windows / Linux / macOS |
| `tools/gen-presets.py` | Переносит пресеты из `src/audio/presets.ts` в C++ |

---

## 1. Веб-версия — без сборки

```bash
npm install
npm run dev      # открыть адрес из консоли (обычно http://localhost:5173)
```

Готовый файл одним куском:

```bash
npm run build    # → dist/index.html
```

`dist/index.html` можно открыть дважды щелчком или положить на любой хостинг —
внутри весь плагин: микрофон / демо-голос / загрузка файла, 29 пресетов,
осциллограф высоты тона, клавиатура гаммы, запись дубля в WAV.

---

## 2. Готовый VST3 для FL Studio

### Вариант A — скачать с GitHub (рекомендую, ничего не надо ставить)

1. Создайте пустой репозиторий на GitHub и запушьте этот проект:
   ```bash
   git remote add origin https://github.com/ВАШ_РЕПО.git
   git push -u origin main
   ```
2. Откройте **Actions → Build VST3** — запустится сам. Если нет — кнопка
   **Run workflow**.
3. Когда прогон станет зелёным, откройте его и скачайте **Artifacts**:

   | Артефакт | Для чего |
   |---|---|
   | **`TuneForge-vst3-windows`** | **FL Studio на Windows** → `tuneforge_x86_64.vst3` |
   | `TuneForge-vst3-linux` | FL Studio на Linux → `tuneforge.vst3` |
   | `TuneForge-vst3-macos` | FL Studio на macOS → `tuneforge.vst3` |
   | `TuneForge-web` | веб-версия (`index.html`) |

4. Распакуйте `tuneforge_x86_64.vst3` в `C:\Program Files\Common Files\VST3\`.
5. FL Studio → **Options → File → Manage plugins → Refresh** → включите TuneForge.
6. Перетащите плагин в слот микшера, окно плагина → меню → **Browse parameters** —
   появятся все 18 параметров и список пресетов.

Хотите релиз вместо артефактов:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

Workflow соберёт те же zip-файлы и создаст **Release**.

### Вариант B — собрать локально на Windows

Нужно поставить один раз:

* [Git](https://git-scm.com/download/win)
* [CMake](https://cmake.org/download/) ≥ 3.25
* **Visual Studio 2022** с рабочей нагрузкой «Разработка классических приложений на C++»

```powershell
#1. VST3 SDK (один раз, ~200 МБ)
git clone --recursive https://github.com/steinbergmedia/vst3sdk.git vst3sdk

# 2. сборка
cd vst3
.\build-windows.ps1 -SdkPath ..\vst3sdk
# то же самое вручную:
#   cmake -B build -G "Visual Studio 17 2022" -A x64 -DVST3_SDK_PATH=..\vst3sdk
#   cmake --build build --config Release --parallel
```

Результат: `vst3\build\VST3\Release\tuneforge_x86_64.vst3` → в папку VST3 (шаг 4 выше).

### Вариант C — собрать локально на Linux / macOS

Нужны: git, cmake ≥ 3.25, g++/clang (C++17).

```bash
git clone --recursive https://github.com/steinbergmedia/vst3sdk.git vst3sdk
cd vst3
./build-linux.sh                 # сам найдёт ../vst3sdk
# или вручную:
#   cmake -B build -DCMAKE_BUILD_TYPE=Release -DVST3_SDK_PATH=../vst3sdk
#   cmake --build build -j
```

Результат: `vst3/build/VST3/Release/tuneforge.vst3`.

Проверка без хоста:

```bash
cd vst3 && ./test/build.sh        # 17 офлайн-проверок
```

---

**Пошаговая инструкция «что загружать в GitHub и как забрать плагин» — в [`GITHUB.md`](GITHUB.md).**

## Статус проверок

| Проверка | Результат |
|---|---|
| Валидатор Steinberg (спецификация VST3) | **47 / 47** |
| Свой тест-хост без DAW (17 проверок) | **17 / 17** |
| Питч-коррекция через реальный `process()` | 224.49 Гц → **220.19 Гц** |
| `Amount = 0` (bypass тюнера) | 224.49 → 224.70 Гц |
| Состояние `getState → setState → getState` | побайтово совпадает |
| Пресеты в контроллере | `Preset` отдаёт «Utopia / Astro», «Lo-Fi / Bedroom» и т.д. |

CI гоняет эти же проверки: если они красные — артефакт не выдаётся.

---

## Структура

```
├── index.html, src/            веб-версия плагина
├── dist/index.html             готовый файл (npm run build)
├── tools/gen-presets.py        пресеты: TS → C++
├── .github/workflows/          CI: сборка VST3 + публикация на Pages
├── GITHUB.md                   пошагово: как выложить и забрать .vst3
└── vst3/
    ├── CMakeLists.txt          подключает VST3 SDK
    ├── build-windows.ps1       сборка под Windows
    ├── build-linux.sh          сборка под Linux
    ├── README.md               документация плагина
    ├── plugin/source/          C++: dsp, processor, controller, фабрика, пресеты
    └── test/                   verify.cpp (17 проверок) + build.sh
```

Подробности по плагину — в [`vst3/README.md`](vst3/README.md).
