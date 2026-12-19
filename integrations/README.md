# Подключение WebUI

## Сборка и выпуск

```mermaid
flowchart TD
  subgraph ui["MagiTrickle/webui · GitHub Actions"]
    shared["src/shared"] --> c["src/mt-c"]
    shared --> go["src/magitrickle"]
    c -->|Vite| standard["mt-c"]
    c -->|Vite| kn["mt-c-keenetic"]
    go -->|Vite| mt["magitrickle"]
    standard --> browser["Playwright"]
    kn --> browser
    mt --> browser
    browser --> release["GitHub Release по тегу"]
    check["Типы и юнит-тесты"] --> release
  end
  subgraph packages["Сборка бэкендов · make build_frontend"]
    release --> a["webui-mt-c.tar.gz"]
    release --> b["webui-mt-c-keenetic.tar.gz"]
    release --> d["webui-magitrickle.tar.gz"]
    a -->|OpenWrt и Entware| cpkg["Пакет mt-c"]
    b -->|Entware _kn| cpkg
    d -->|Все платформы| gpkg["Пакет MagiTrickle"]
  end
```

У трёх архивов один тег. Каждый бэкенд закрепляет свой `WEBUI_VERSION` и при сборке берёт только архив для своего `WEBUI_TARGET`.

## Настройка Makefile

Скопируйте [webui.mk](webui.mk) в `tools/` бэкенда. В секции `# Frontend` укажите тег [релиза](https://github.com/MagiTrickle/webui/releases) и вариант сборки.

### mt-c

```make
WEBUI_VERSION := v1.0.0
WEBUI_TARGET := $(if $(ENTWARE_KN),mt-c-keenetic,mt-c)
FRONTEND_OUT_DIR ?= $(abspath $(BUILD_DIR)/frontend)
include tools/webui.mk
```

### MagiTrickle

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
