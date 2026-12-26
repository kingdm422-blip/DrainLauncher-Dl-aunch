# DrainLauncher

Electron + React launcher shell for Linux and Windows.

## Запуск в режиме разработки

```bash
npm install
npm run dev:app
```

## Что подключено в версии 0.2.0

- Поиск проектов Modrinth: моды, модпаки и ресурспаки.
- Установка последней опубликованной версии мода в `mods` и ресурспака в `resourcepacks` выбранной игровой папки (по умолчанию используется стандартная `.minecraft`).
- Импорт `.mrpack`: проверка SHA-1/SHA-512, скачивание файлов из manifest, применение `overrides` и `client-overrides`, сохранение метаданных профиля.
- Защита распаковки от `..`, абсолютных путей и символических ссылок.
- Настраиваемая папка игры, тема и боковая панель.

## Что ещё не реализовано

Импорт `.mrpack` пока подготавливает файлы профиля, но не устанавливает runtime Minecraft и модлоадер (Fabric/Forge/NeoForge/Quilt) и не запускает игру. Установка vanilla-версий, официальный Microsoft OAuth, запуск игры, CurseForge API и реальная проверка обновлений — следующие этапы. Для запуска будет использоваться официальный вход Microsoft; обход лицензии не поддерживается.

## Сборка

```bash
npm run build:linux
# или
npm run build:win
```


## Modrinth sections (0.3.0)

- Catalog: Modrinth modpacks sorted by downloads (popular first).
- Mods: only `mod` projects.
- Resource packs: only `resourcepack` projects.
- Shaders: only `shader` projects; installs into the Minecraft `shaderpacks` directory.
- Each content section loads an initial list automatically; the search field stays restricted to that section type.


## DrainLauncher 0.3.3

- Multiple local profiles: add several nicknames, switch between them, and remove profiles. The selected profile is persisted locally.
- Expanded live appearance palette: accent, background, sidebar, cards, text, secondary text, borders, home hero panel, and logo colors.
- Palette changes apply to the title bar, navigation, cards, controls, dialogs, and the large home screen panel.
- Local profiles are launcher display profiles only; official Minecraft authentication and game entitlement are still required to launch licensed game access.


## Minecraft versions (0.3.5)

The home screen reads the official Mojang version manifest and offers release, snapshot, old beta and old alpha channels. Installing a version downloads its metadata, client JAR, applicable libraries, native archives and asset objects into the selected Minecraft directory. Game launch remains gated on official Microsoft authentication; local offline nicknames are display profiles only.
