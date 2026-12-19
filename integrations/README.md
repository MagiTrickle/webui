# Подключение WebUI

## Обновления

После первого публичного релиза скопируйте [update-webui.yml](update-webui.yml) в `.github/workflows/` бэкенда.
Разрешите GitHub Actions создавать PR и запустите **Update WebUI**.

Первый PR добавит установщик `tools/install-webui.py` и файл `webui.lock` с тегом и SHA-256 архивов.
Затем [action](../action.yml) раз в сутки проверяет стабильные релизы и открывает PR при обновлении.
Для отката верните предыдущий `webui.lock`.

## Makefile

Скопируйте [webui.mk](webui.mk) в `tools/`. Удалите `FRONTEND_DEPENDENCIES`, `FRONTEND_SOURCES` и `FRONTEND_BUILD_PROPERTIES`. Замените секцию `# Frontend` блоком для своего проекта.

### mt-c

```make
WEBUI_TARGET := $(if $(ENTWARE_KN),mt-c-keenetic,mt-c)
include tools/webui.mk
```

Сохраните определения `ENTWARE_KN` и `FRONTEND_OUT_DIR`.

### MagiTrickle

```make
WEBUI_TARGET := magitrickle
FRONTEND_OUT_DIR := $(abspath ./src/frontend/dist)
include tools/webui.mk
```

## Проверка

```sh
make download_frontend
make build_frontend WEBUI_OFFLINE=1
```

Кэш лежит в `.build/webui/<тег>/`. Для повторной загрузки выполните `make redownload_frontend`.

## CI

В mt-c сохраните `.build/package.env` и артефакты `frontend-generic` и `frontend-keenetic`.
Передайте `matrix.variant` через переменную `variant` и запустите скрипт из корня репозитория.

```bash
source .build/package.env
target=mt-c
if [[ "$variant" == keenetic ]]; then target=mt-c-keenetic; fi
args=()
if [[ -n "$PKG_VERSION_PRERELEASE" ]]; then args+=(--dev); fi
python3 tools/install-webui.py --target "$target" --out ".build/frontend-$variant" \
  --package-version "$PKG_VERSION_DISPLAY" "${args[@]}"
```

В MagiTrickle выполните `make download_frontend` до запуска матрицы.
Передайте `.build/webui/` всем заданиям сборки и задайте `WEBUI_OFFLINE=1`.
