# MagiTrickle WebUI

Веб-интерфейс для [mt-c](https://github.com/MagiTrickle/mt-c) и [MagiTrickle](https://github.com/MagiTrickle/MagiTrickle).

## Запуск

Bun 1.4.5.

```sh
bun install --frozen-lockfile
bun run dev:frontend
```

По умолчанию `bun run dev:frontend` и `bun run dev:backend` запускают MagiTrickle.
Если на `localhost:6969` нет бэкенда, запустите мок в отдельном терминале.

| `WEBUI_TARGET`  | Платформа                 | Веб-интерфейс                 | Мок API                   |
| --------------- | ------------------------- | ----------------------------- | ------------------------- |
| `magitrickle`   | Все платформы MagiTrickle | `bun run dev:frontend:mt`     | `bun run dev:backend:mt`  |
| `mt-c`          | OpenWrt, Entware          | `bun run dev:frontend:mtc`    | `bun run dev:backend:mtc` |
| `mt-c-keenetic` | Entware `_kn`             | `bun run dev:frontend:mtc:kn` | `bun run dev:backend:mtc` |

## Сборка

```sh
WEBUI_TARGET=magitrickle bun run build  # один вариант
bun run build:all                      # все три
```

Сборки лежат в `dist/<target>/`. По тегам `vX.Y.Z` и `vX.Y.Z-rc.N` CI публикует [архивы](https://github.com/MagiTrickle/webui/releases).

[Схема сборки и подключение к бэкендам](integrations/README.md)

## Тесты

```sh
bun run check
bun run test:unit

bun x --bun --no-install playwright install chromium
WEBUI_TARGET=mt-c bun run test:e2e --grep-invert @entware_kn
WEBUI_TARGET=mt-c-keenetic bun run test:e2e --grep @entware_kn
WEBUI_TARGET=magitrickle bun run test:e2e
```
