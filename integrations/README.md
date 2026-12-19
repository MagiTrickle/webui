# Подключение WebUI

```mermaid
flowchart TD
  shared["src/shared"] --> c["src/mt-c"]
  shared --> go["src/magitrickle"]
  c --> std["mt-c"]
  c --> kn["mt-c-keenetic"]
  go --> mt["magitrickle"]
  std --> pw["Playwright"]
  kn --> pw
  mt --> pw
  pw --> release["GitHub Release"]
  checks["Типы и модульные тесты"] --> release
  release -->|webui-mt-c.tar.gz| ordinary["OpenWrt и Entware"]
  release -->|webui-mt-c-keenetic.tar.gz| keenetic["Entware _kn"]
  release -->|webui-magitrickle.tar.gz| magi["MagiTrickle"]
```

## Выпуск

Опубликуйте [релиз](https://github.com/MagiTrickle/webui/releases/new) с тегом вида `0.9.3`. После тестов CI прикрепит три архива. Для предварительного выпуска отметьте **Set as a pre-release**.

## Сборка пакета

В [mt-c](https://github.com/MagiTrickle/mt-c/pull/92) версия закреплена в `WEBUI_VERSION` в Makefile. Для Entware `_kn` выбирается `mt-c-keenetic`, для остальных сборок — `mt-c`. Сабмодуль `src/frontend` нужен для разработки и теста обновления в эмуляторе.

Для подключения MagiTrickle скопируйте [webui.mk](webui.mk) в `tools/` и подключите его в Makefile.

```make
WEBUI_VERSION := 0.9.3
WEBUI_TARGET := magitrickle
FRONTEND_OUT_DIR := $(abspath ./src/frontend/dist)
include tools/webui.mk
```

`make build_frontend` скачивает архив в `.build/webui/<версия>/`, распаковывает его и подставляет версию бэкенда в `index.html`. Если архива нет ни в кэше, ни в релизе, сборка завершится ошибкой.
