# Horizon iOS: импорт из Amethyst

Неофициальная сборка для iPhone и iPad. Использует нативный движок Horizon на Rust (рендеринг Metal) и SwiftUI-лаунчер существующего порта Horizon iOS. Amethyst служит источником выбранных игроком миров и ресурспаков. Код Amethyst, OpenJDK, JIT, учётные записи и Java-моды в сборку не входят.

## Как играть

1. Скачай артефакт **horizon-amethyst-ios-unsigned** в [GitHub Actions](https://github.com/bartbimpson777-netizen/Jajehejdjs/actions), если сборка завершилась успешно. `.ipa` внутри **не подписан**: перед установкой подпиши его известным тебе способом, например AltStore или SideStore. Минимум iOS / iPadOS 16; сборка новая и запуск на физическом устройстве ещё не подтверждён.
2. На компьютере открой [Horizon Desktop](https://github.com/horizon-rust/horizon/releases) и подготовь файлы своей копии Minecraft: Java Edition **26.3**. Нужна папка подготовленных файлов с `horizon-resources.json`. Из каталога установки Horizon выгрузи её в ZIP командой `horizon-client --pack-resources <prepared-folder> --out Horizon-26.3.zip`. Передай ZIP на iPhone через «Файлы». Обычный Minecraft JAR или ZIP мира не заменяет подготовленные файлы.
3. Открой приложение, нажми **Import Game Files**, выбери ZIP, дождись окончания импорта и нажми **Play**. В IPA нет игровых файлов. Сборка не выбирает сторонний сервер для их автоматической загрузки.

## Как перенести мир или ресурспак

- В «Файлах» открой **На iPhone → Amethyst → instances → имя инстанса**. Обычно это `default`. Если в профиле Amethyst задан отдельный **Game Directory**, открой соответствующую вложенную папку.
- Для мира зайди в `saves` и сожми **одну папку мира** с `level.dat` внутри. Для ресурспака выбери существующий ZIP в `resourcepacks` либо сожми папку с `pack.mcmeta`. Не импортируй всю папку Amethyst.
- В Horizon открой **Settings → Import from Amethyst → Choose ZIP from Files**. Импорт делает копию, не удаляет исходник и не заменяет существующий мир с тем же именем. Мир появится в **Singleplayer**, ресурсный пакет можно включить в игровом меню **Resource Packs**.
- Это перенос данных, не запуск Fabric/Forge и Java JAR. Для модифицированных миров и сохранений из неподдерживаемых версий совместимость не гарантируется. Начинай с резервной копии и ванильного мира.

[Официальная справка Amethyst о мирах и ресурспаках](https://wiki.angelauramc.dev/wiki/faq/INSTALLATIONOFMODSRPWORLDS.html)

## Исходники и тесты

Патч применяется только к [Kelly-Inc/horizon-ios, ios-build-126.1](https://github.com/Kelly-Inc/horizon-ios/tree/ios-build-126.1) (`e3478186f8fd2ca31e7a34ec8760e7dad42eaee4`):

```sh
git clone --branch ios-build-126.1 --depth 1 https://github.com/Kelly-Inc/horizon-ios.git horizon
PATCH=/absolute/path/to/horizon-ios/amethyst-import.patch
git -C horizon apply --check --whitespace=error "$PATCH"
git -C horizon apply "$PATCH"
```

Сборка: [инструкция Horizon iOS](https://github.com/Kelly-Inc/horizon-ios/blob/ios-build-126.1/packaging/ios/README.md) (macOS, Xcode с iOS 26 SDK, XcodeGen и Rust target `aarch64-apple-ios`). Один лишь `git apply --check` подтверждает применимость патча, не компиляцию или запуск игры. В патч добавлены тесты проверки ZIP на стороне Rust и тесты передачи локального файла через Swift bridge; запуск тестов и сборку сверяй по выводу CI.

Исходный код Horizon iOS и изменения к нему доступны под [LGPL-3.0-or-later](https://github.com/Kelly-Inc/horizon-ios/blob/ios-build-126.1/LICENSE); действуют [уведомления о сторонних компонентах](https://github.com/Kelly-Inc/horizon-ios/blob/ios-build-126.1/THIRD_PARTY_NOTICES.md). Minecraft и его игровые ресурсы не принадлежат этому проекту; не включай их в публикацию.
