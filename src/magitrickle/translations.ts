import { locales } from "../shared/data/locale.svelte";

import ru from "./locales/ru.json" with { type: "json" };

Object.assign(locales.ru, ru);
