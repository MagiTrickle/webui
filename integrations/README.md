# Сборка WebUI

[MagiTrickle (Go)](https://github.com/MagiTrickle/MagiTrickle) и [mt-c (C)](https://github.com/MagiTrickle/mt-c) подключают WebUI как подмодуль `src/frontend`. Каждый репозиторий закрепляет свой коммит WebUI. В окне «О программе» отображается версия пакета.

## Выбор сборки

Для локальной сборки выполните `make build_frontend` в корне репозитория бэкенда. Makefile выбирает `WEBUI_TARGET` по значениям `PLATFORM` и `TARGET` из `.config`. Оба интерфейса используют общие компоненты из `src/shared`.

| Бэкенд           | Исходники в WebUI | OpenWrt и обычный Entware | Entware с суффиксом `_kn` |
| ---------------- | ----------------- | ------------------------- | ------------------------- |
| MagiTrickle (Go) | `src/magitrickle` | `magitrickle`             | `magitrickle-keenetic`    |
| mt-c (C)         | `src/mt-c`        | `mt-c`                    | `mt-c-keenetic`           |

## Сборка пакетов в GitHub Actions

[Сборка MagiTrickle](https://github.com/MagiTrickle/MagiTrickle/blob/develop/.github/workflows/build.yml) и [сборка mt-c](https://github.com/MagiTrickle/mt-c/blob/main/.github/workflows/build-frontend.yml) используют [действие из подмодуля](../action.yml). Для обычной сборки MagiTrickle добавьте этот шаг после `actions/checkout` с параметром `submodules: true`.

```yaml
- uses: ./src/frontend
  with:
    target: magitrickle
    reuse: true
```

При `reuse: true` действие ищет артефакт `webui-<target>` в успешном запуске [WebUI CI](../.github/workflows/webui.yml) для закреплённого коммита в `main`. Если артефакт недоступен, действие собирает выбранный вариант из исходников подмодуля. Так собирается `magitrickle-keenetic`, поскольку сейчас WebUI CI запускает сборку и Playwright только для `magitrickle`, `mt-c` и `mt-c-keenetic`.

```mermaid
flowchart TD
  pin["Коммит src/frontend и target"] --> lookup{"Есть готовый артефакт?"}
  lookup -->|Да| artifact["Скачать артефакт"]
  lookup -->|Нет| source["Собрать из исходников"]
  artifact --> version["Подставить версию пакета"]
  source --> version
  version --> package["Включить WebUI в пакет бэкенда"]
```

Действие сохраняет результат в `src/frontend/dist/<target>/`. Перед упаковкой передайте версию пакета в [Makefile WebUI](../Makefile). Эта команда работает и для скачанного артефакта без установки Bun.

```sh
make -C src/frontend set-version OUT_DIR="$PWD/src/frontend/dist/$WEBUI_TARGET" \
  PKG_VERSION_DISPLAY="$PKG_VERSION_DISPLAY" PKG_VERSION_PRERELEASE="$PKG_VERSION_PRERELEASE"
```

Цель `set-version` подставляет `PKG_VERSION_DISPLAY` в `index.html` и помечает сборку как предварительную, если задана непустая `PKG_VERSION_PRERELEASE`.

## Обновление подмодуля

Запишите SHA выбранного коммита WebUI в переменную `WEBUI_COMMIT`. Выполните команды в корне репозитория бэкенда.

```sh
git submodule update --init -- src/frontend
git -C src/frontend fetch origin
git -C src/frontend switch --detach "$WEBUI_COMMIT"
git add src/frontend
git diff --cached --submodule=short -- src/frontend
```

Проверьте и зафиксируйте изменение `src/frontend` в этом репозитории. Чтобы обновить оба бэкенда, повторите эти шаги во втором репозитории.
