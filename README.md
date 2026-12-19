# MagiTrickle WebUI

Веб-интерфейс для [mt-c](https://github.com/MagiTrickle/mt-c) и [MagiTrickle](https://github.com/MagiTrickle/MagiTrickle).

## Запуск

Для разработки нужен Bun 1.4.5, для проверки архивов — Python 3.

```sh
bun install --frozen-lockfile
bun run dev:frontend
```

По умолчанию запускается `mt-c`.
Если на `localhost:6969` нет бэкенда, запустите мок в отдельном терминале.

| `WEBUI_TARGET` | Платформа | Мок API |
| --- | --- | --- |
| `mt-c` | OpenWrt, Entware | `bun run dev:backend` |
| `mt-c-keenetic` | Entware `_kn` | `bun run dev:backend` |
| `magitrickle` | Все платформы MagiTrickle | `bun run dev:magitrickle` |

## Сборка

```sh
WEBUI_TARGET=magitrickle bun run build  # один вариант
bun run build:all                      # все три
bun run verify
```

Сборки лежат в `dist/<target>/`. По тегам `vX.Y.Z` и `vX.Y.Z-rc.N` CI публикует [архивы](https://github.com/MagiTrickle/webui/releases).

[Подключение к бэкенду](integrations/README.md)

## Тесты

```sh
bun run check
bun run test:unit
python3 -m unittest discover -s tools

bun x --bun --no-install playwright install chromium
WEBUI_TARGET=mt-c bun run test:e2e --grep-invert @entware_kn
WEBUI_TARGET=mt-c-keenetic bun run test:e2e --grep @entware_kn
WEBUI_TARGET=magitrickle bun run test:e2e
```
