# Как выложить в GitHub и получить плагин

Пошагово: какие файлы загружать, куда нажимать, где забирать готовый `.vst3`.

---

## 1. Какие файлы загружать, а какие — нет

Загружайте **всё содержимое проекта** (папку целиком), кроме исключений —
они уже перечислены в `.gitignore` и не попадут в коммит:

| Загружать | Зачем |
|---|---|
| `.github/workflows/build-vst3.yml` | **обязательно** — сборка VST3 на серверах GitHub |
| `.github/workflows/deploy-pages.yml` | веб-версия на GitHub Pages (необязательно, но полезно) |
| `vst3/` — `CMakeLists.txt`, `plugin/source/*.cpp|*.h`, `test/`, `build-windows.ps1`, `build-linux.sh`, `README.md` | **исходники плагина** — именно из них CI собирает `.vst3` |
| `src/`, `index.html`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts` | веб-версия |
| `tools/gen-presets.py` | перегенерация пресетов |
| `README.md`, `.gitignore` | документация |

| НЕ загружать | Почему |
|---|---|
| `node_modules/` | ставится по `package.json`, ~200 МБ мусора |
| `dist/` | пересобирается CI за 20 секунд |
| `vst3/build/` | артефакты сборки, у каждого свои |
| `vst3sdk/` | **200+ МБ**, CI клонирует сам на этапе сборки |

Это важно: если закоммитить SDK или `node_modules`, push займёт десятки минут,
а репозиторий станет unusable. `.gitignore` уже всё это исключает.

Структура в репозитории должна выглядеть так (ровно эти пути — workflow
ищет папку `vst3` в корне):

```
ИМЯ_РЕПО/
├── .github/workflows/build-vst3.yml
├── .github/workflows/deploy-pages.yml
├── .gitignore
├── README.md
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── src/…
├── tools/gen-presets.py
└── vst3/
    ├── CMakeLists.txt
    ├── README.md
    ├── build-windows.ps1
    ├── build-linux.sh
    ├── plugin/source/…      (11 файлов .cpp/.h)
    └── test/{verify.cpp, build.sh}
```

---

## 2. Способ A — через сайт GitHub (без командной строки)

1. Зайдите на github.com под своим аккаунтом → **+** (справа сверху) →
   **New repository**.
2. Название, например `tuneforge`. Ставьте **Private** или **Public** — как хотите.
   **Не** отмечайте «Add a README file» (репозиторий должен быть пустым).
3. Нажмите **Create repository**.
4. На открывшейся странице нажмите ссылку **uploading an existing file**.
5. Откройте папку проекта в проводнике, выделите все файлы и папки **кроме
   `node_modules`, `dist`, `vst3/build` и `vst3sdk`** и перетащите их в окно
   браузера.
   - Папки `.github`, `src`, `vst3`, `tools` перетащатся вместе с содержимым —
     GitHub сохраняет структуру.
   - Загружайте именно содержимое папки проекта, а не саму папку, иначе в
     репозитории получится лишний уровень вложенности и workflow не найдёт `vst3/`.
6. Дождитесь загрузки, внизу в поле **Commit changes** напишите что-нибудь
   вроде `первый коммит` и нажмите **Commit changes**.

Если файлов много и браузер тормозит — используйте способ B.

---

## 3. Способ B — через git (надёжнее)

```bash
cd ПАПКА_ПРОЕКТА

git init -b main
git add -A
git commit -m "TuneForge: веб-версия + VST3"

git remote add origin https://github.com/ВАШ_ЛОГИН/tuneforge.git
git push -u origin main
```

Если просит логин/пароль — используйте **Personal Access Token** вместо пароля
(GitHub → Settings → Developer settings → Tokens). Либо поставьте
[GitHub Desktop](https://desktop.github.com) — он сам всё сделает кнопками.

Проверить, что загрузилось ровно то, что нужно:

```bash
git ls-files            # список файлов в коммите
```

Не должно быть `node_modules/…`, `dist/…`, `vst3/build/…`, `vst3sdk/…`.
Должны быть `.github/workflows/build-vst3.yml` и все `vst3/plugin/source/*.cpp`.

---

## 4. Что происходит после push

На странице репозитория появится вкладка **Actions** (сверху). В ней — workflow
**Build VST3** с пятью задачами:

| Джоба | Сервер | Что делает |
|---|---|---|
| Веб-версия | ubuntu | `npm ci && npm run build` |
| VST3 · Linux | ubuntu | клон SDK → CMake → **валидатор Steinberg** → 17 тестов |
| **VST3 · Windows** | windows | MSVC x64 → **тот самый `.vst3` для FL Studio** |
| VST3 · macOS | macos | clang (может упасть — не блокирует остальное) |
| Релиз | — | только по тегу `v*` |

Время: 5–15 минут. Если какая-то джоба красная — откройте её и посмотрите лог;
артефакт с красной джобы не выдаётся.

---

## 5. Где забрать готовый плагин

1. Откройте **Actions → Build VST3 → последний зелёный прогон**.
2. Прокрутите страницу вниз до блока **Artifacts**.
3. Скачайте нужный zip (хранятся 90 дней):

| Артефакт | Внутри |
|---|---|
| **`TuneForge-vst3-windows`** | `tuneforge.vst3` — для FL Studio на Windows |
| `TuneForge-vst3-linux` | `tuneforge.vst3` — FL Studio на Linux |
| `TuneForge-vst3-macos` | `tuneforge.vst3` — FL Studio на macOS |
| `TuneForge-web` | `index.html` — веб-версия одним файлом |

4. Распакуйте zip.

---

## 6. Установка в FL Studio (Windows)

1. Скопируйте полученный `tuneforge.vst3` (папку или файл — как выдала сборка)
   в `C:\Program Files\Common Files\VST3\`.
2. FL Studio → **Options → File → Manage plugins** → слева внизу **Refresh** (или
   начните печатать `TuneForge` в поиске).
3. Если плагин не появился — включите галку показа **Unverified plugins** и
   нажмите **Find installed plugins**.
4. Перетащите TuneForge в слот микшера на дорожке с вокалом.
5. Откройте окно плагина → меню (стрелка слева сверху) → **Browse parameters** —
   появятся все 18 параметров и список пресетов (`Preset`, `Key`, `Retune`, …).
6. Задайте `Key` под тональность минуса и выберите `Preset`.

Если хочется релиз вместо артефактов:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Workflow соберёт всё то же и создаст **Releases → v1.0.0** с zip-файлами —
такие ссылки не протухают через 90 дней.

---

## 7. Бонус: веб-версия на своём адресе

Workflow **Deploy Pages** (второй файл в `.github/workflows/`) выкладывает
`dist/index.html` на GitHub Pages.

1. В репозитории: **Settings → Pages → Build and deployment → Source** →
   выберите **GitHub Actions**.
2. Сделайте push (или **Actions → Deploy Pages → Run workflow**).
3. Через минуту плагин откроется по адресу
   `https://ВАШ_ЛОГИН.github.io/tuneforge/`.

Там всё работает в браузере: микрофон, демо-голос, 29 пресетов, осциллограф
высоты тона, запись дубля в WAV. Для VST3 это не нужно — это отдельная вещь.

---

## 8. Если что-то пошло не так

| Симптом | Причина и решение |
|---|---|
| Actions не запускается | Файлов нет по пути `.github/workflows/build-vst3.yml`. Проверьте `git ls-files`. |
| «VST3 SDK не найден» | В репозитории нет папки `vst3/` в корне. Workflow ищет её там. |
| Красная джоба **Linux** | Лог в Actions; обычно это мои тесты поймали регресс — смотрите `verify` |
| Красная джоба **Windows** | Откройте лог, найдите строку `error C…` — пришлите её, поправлю |
| Плагин не виден во FL | Не та папка, нет прав администратора, или не нажали Refresh |
| Артефакта нет | Джоба красная — артефакт выдаётся только с зелёной сборки |
| `dist/index.html` пустой | Это нормально: он собирается в CI, в git не хранится |

---

## 9. Как вносить изменения

```bash
# правите файлы локально, затем
git add -A
git commit -m "что изменил"
git push
```

Каждый push пересобирает плагин. Пресеты лежат в `src/audio/presets.ts`;
после их правки выполните `python3 tools/gen-presets.py` — он обновит
`vst3/plugin/source/presets.h` (его тоже нужно закоммитить).
