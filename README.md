# MagiTrickle WebUI

Веб-интерфейс для [MagiTrickle](https://github.com/MagiTrickle/MagiTrickle) и [mt-c](https://github.com/MagiTrickle/mt-c).

## Запуск

```sh
bun install --frozen-lockfile
bun run dev
```

Вход в мок API — `root` / `keenetic`.

| Платформа                                | Запуск               | Сборка                 | Playwright                |
| ---------------------------------------- | -------------------- | ---------------------- | ------------------------- |
| MagiTrickle для OpenWrt и Entware        | `bun run dev:mt`     | `bun run build:mt`     | `bun run test:e2e:mt`     |
| MagiTrickle для Keenetic (Entware `_kn`) | `bun run dev:mt:kn`  | `bun run build:mt:kn`  | `bun run test:e2e:mt:kn`  |
| mt-c для OpenWrt и Entware               | `bun run dev:mtc`    | `bun run build:mtc`    | `bun run test:e2e:mtc`    |
| mt-c для Keenetic (Entware `_kn`)        | `bun run dev:mtc:kn` | `bun run build:mtc:kn` | `bun run test:e2e:mtc:kn` |

## Работа с роутером

```sh
API_URL=http://192.168.1.1:6969 bun run dev:frontend:mtc
```

> [!WARNING]
> Изменения сохраняются на роутере.

## Сборка и тесты

```sh
bun run check
bun run lint
bun run test:unit
bun x --bun --no-install playwright install chromium
bun run test:e2e
bun run build:all
```

`bun run build:all` собирает по два варианта параллельно. Если одна сборка завершится с ошибкой, команда дождётся второй и пропустит следующую пару. Vite проверяет каждый вариант на наличие кода и ресурсов другого продукта, а обычные сборки также на наличие функций Keenetic.

[Схема сборки и подключение к бэкендам](integrations/README.md)
