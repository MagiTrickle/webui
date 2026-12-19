# Подключение WebUI

Скопируйте [webui.mk](webui.mk) в `tools/` бэкенда. В секции `# Frontend` укажите тег [релиза](https://github.com/MagiTrickle/webui/releases) и вариант сборки.

## mt-c

```make
WEBUI_VERSION := v1.0.0
WEBUI_TARGET := $(if $(ENTWARE_KN),mt-c-keenetic,mt-c)
FRONTEND_OUT_DIR ?= $(abspath $(BUILD_DIR)/frontend)
include tools/webui.mk
```

## MagiTrickle

```make
WEBUI_VERSION := v1.0.0
WEBUI_TARGET := magitrickle
FRONTEND_OUT_DIR := $(abspath ./src/frontend/dist)
include tools/webui.mk
```

`make build_frontend` скачивает выбранный архив в `.build/webui/<тег>/`, распаковывает его и подставляет версию бэкенда в `index.html`. Для обновления или отката измените `WEBUI_VERSION`.

## CI

Скачайте архив один раз для каждого варианта и передайте кэш в задания сборки пакетов.

```sh
make download_frontend
make build_frontend WEBUI_OFFLINE=1
```
