# Сборка WebUI

Версия интерфейса в [mt-c](https://github.com/MagiTrickle/mt-c/pull/92) закреплена коммитом сабмодуля `src/frontend`. В «О программе» отображается версия пакета.

```mermaid
flowchart TD
  shared["src/shared"] --> c["src/mt-c"]
  shared --> go["src/magitrickle"]
  c --> std["mt-c"]
  c --> kn["mt-c-keenetic"]
  go --> mt["magitrickle"]
  std --> tests["Playwright"]
  kn --> tests
  mt --> tests
  tests --> success["Успешный запуск CI"]
  checks["Типы и модульные тесты"] --> success
```

## Сборка пакетов mt-c

```mermaid
flowchart TD
  pin["Коммит src/frontend"] --> lookup{"Есть готовая сборка этого коммита?"}
  lookup -->|Да| artifact["Артефакт из GitHub Actions"]
  lookup -->|Нет| source["Сборка из сабмодуля"]
  artifact --> version["Подстановка версии пакета"]
  source --> version
  version -->|mt-c| plain["OpenWrt и Entware"]
  version -->|mt-c-keenetic| keenetic["Entware _kn"]
```

В GitHub Actions после checkout с `submodules: true` вызовите действие из сабмодуля.

```yaml
- uses: ./src/frontend
  with:
    target: mt-c
    reuse: true
```

Вариант собирается в `dist/mt-c/`. Для подстановки версии пакета используйте `sh src/frontend/tools/set-version.sh src/frontend/dist/mt-c` с переменными `PKG_VERSION_DISPLAY` и `PKG_VERSION_PRERELEASE`.

Локально `make build_frontend` собирает интерфейс из исходников. Для обновления в репозитории `mt-c` задайте `WEBUI_COMMIT` и зафиксируйте изменение сабмодуля.

```sh
git submodule update --init -- src/frontend
git -C src/frontend fetch origin
git -C src/frontend switch --detach "$WEBUI_COMMIT"
git add src/frontend
```

Вариант `magitrickle` предназначен для Go-бэкенда. Его сборка в [MagiTrickle](https://github.com/MagiTrickle/MagiTrickle) пока использует собственный `src/frontend`.
