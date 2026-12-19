# MagiTrickle WebUI

Веб-интерфейс для [MagiTrickle](https://github.com/MagiTrickle/MagiTrickle) и [mt-c](https://github.com/MagiTrickle/mt-c).

## Запуск

Bun 1.4.5.

```sh
bun install --frozen-lockfile
bun run dev
```

`dev` запускает Vite и мок API. Логин и пароль мока — `root` и `keenetic`. Ctrl+C останавливает оба сервера.

| Платформа                  | Запуск               | Сборка                 | Playwright                |
| -------------------------- | -------------------- | ---------------------- | ------------------------- |
| MagiTrickle                | `bun run dev:mt`     | `bun run build:mt`     | `bun run test:e2e:mt`     |
| mt-c для OpenWrt и Entware | `bun run dev:mtc`    | `bun run build:mtc`    | `bun run test:e2e:mtc`    |
| mt-c для Entware `_kn`     | `bun run dev:mtc:kn` | `bun run build:mtc:kn` | `bun run test:e2e:mtc:kn` |

Без суффикса запускается MagiTrickle. Для отдельных процессов есть `dev:frontend` с теми же суффиксами и `dev:backend:mt` или `dev:backend:mtc`. Оба варианта mt-c используют один мок. По умолчанию отдельный мок слушает порт 6969.

## Работа с роутером

```sh
API_URL=http://192.168.1.1:6969 bun run dev:frontend:mtc
```

Укажите адрес без `/api/v1`. Vite слушает только локальный адрес и проксирует запросы к API, включая потоки событий. Изменения сохраняются на роутере.

## Сборка и тесты

```sh
bun run check
bun run test:unit
bun x --bun --no-install playwright install chromium
bun run test:e2e
bun run build:all
```

Сборки лежат в `dist/magitrickle/`, `dist/mt-c/` и `dist/mt-c-keenetic/`. По тегам `vX.Y.Z` и `vX.Y.Z-rc.N` CI публикует [архивы](https://github.com/MagiTrickle/webui/releases).

[Схема сборки и подключение к бэкендам](integrations/README.md)
