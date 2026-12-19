# Подключение WebUI

```mermaid
flowchart TD
  shared["src/shared"] --> c["src/mt-c"]
  shared --> go["src/magitrickle"]
  c --> regular["mt-c"]
  c --> kn["mt-c-keenetic"]
  go --> mt["magitrickle"]
  regular --> e2e["Playwright"]
  kn --> e2e
  mt --> e2e
  e2e --> release["GitHub Release по тегу"]
  checks["Типы и модульные тесты"] --> release
```

## mt-c · сабмодуль

В [PR #92](https://github.com/MagiTrickle/mt-c/pull/92) версия WebUI закреплена коммитом в `src/frontend`. Команда `make build_frontend` собирает вариант для выбранной платформы. CI собирает оба варианта по одному разу и передаёт их в задания сборки пакетов.

```mermaid
flowchart TD
  source["src/frontend"] --> generic["mt-c"]
  source --> kn["mt-c-keenetic"]
  version["Версия пакета"] --> generic
  version --> kn
  generic --> ow["OpenWrt"]
  generic --> ent["Entware"]
  kn --> keenetic["Entware _kn"]
```

## Подключение по тегу

Каждый [релиз](https://github.com/MagiTrickle/webui/releases) содержит три архива `webui-<вариант>.tar.gz`. Для подключения скопируйте [webui.mk](webui.mk) в `tools/` бэкенда. Для MagiTrickle укажите в Makefile тег нужного релиза вместо `v1.0.0`.

```make
WEBUI_VERSION := v1.0.0
WEBUI_TARGET := magitrickle
FRONTEND_OUT_DIR := $(abspath ./src/frontend/dist)
include tools/webui.mk
```

`make build_frontend` скачивает выбранный архив в `.build/webui/<тег>/` и подставляет версию бэкенда в `index.html`. В CI кэш можно передать между заданиями.

```sh
make download_frontend
make build_frontend WEBUI_OFFLINE=1
```
