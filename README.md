# Muse4AI 2.0.0-beta.35 客户端

这些客户端由 [源码提交 1a80cfc](https://github.com/neusoftliang/muse4ai/commit/1a80cfced0c0708e577d598fc23d70e3677c8254) 构建。
在本分支选择 **Code → Download ZIP** 可一次下载所有分卷。也可以单独下载适合自己设备的分卷和校验文件。

## Mac，Apple 芯片（M 系列）

[分卷 1](mac-arm64/Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part01) · [分卷 2](mac-arm64/Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part02) · [分卷 3](mac-arm64/Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part03) · [分卷 4](mac-arm64/Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part04) · [SHA-256](mac-arm64/Muse4AI-2.0.0-beta.35-mac-arm64.dmg.sha256.txt)

将分卷和校验文件放在同一个目录，在该目录执行以下命令。

```sh
cat Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part01 Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part02 Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part03 Muse4AI-2.0.0-beta.35-mac-arm64.dmg.part04 > Muse4AI-2.0.0-beta.35-mac-arm64.dmg
shasum -a 256 -c Muse4AI-2.0.0-beta.35-mac-arm64.dmg.sha256.txt
```

校验通过后打开 DMG，将 Muse4AI 拖到「应用程序」。

## Mac，Intel 芯片

[分卷 1](mac-x64/Muse4AI-2.0.0-beta.35-mac-x64.dmg.part01) · [分卷 2](mac-x64/Muse4AI-2.0.0-beta.35-mac-x64.dmg.part02) · [分卷 3](mac-x64/Muse4AI-2.0.0-beta.35-mac-x64.dmg.part03) · [分卷 4](mac-x64/Muse4AI-2.0.0-beta.35-mac-x64.dmg.part04) · [SHA-256](mac-x64/Muse4AI-2.0.0-beta.35-mac-x64.dmg.sha256.txt)

将分卷和校验文件放在同一个目录，在该目录执行以下命令。

```sh
cat Muse4AI-2.0.0-beta.35-mac-x64.dmg.part01 Muse4AI-2.0.0-beta.35-mac-x64.dmg.part02 Muse4AI-2.0.0-beta.35-mac-x64.dmg.part03 Muse4AI-2.0.0-beta.35-mac-x64.dmg.part04 > Muse4AI-2.0.0-beta.35-mac-x64.dmg
shasum -a 256 -c Muse4AI-2.0.0-beta.35-mac-x64.dmg.sha256.txt
```

校验通过后打开 DMG，将 Muse4AI 拖到「应用程序」。

## Windows，64 位

[分卷 1](win-x64/Muse4AI-2.0.0-beta.35-win-x64.zip.part01) · [分卷 2](win-x64/Muse4AI-2.0.0-beta.35-win-x64.zip.part02) · [分卷 3](win-x64/Muse4AI-2.0.0-beta.35-win-x64.zip.part03) · [分卷 4](win-x64/Muse4AI-2.0.0-beta.35-win-x64.zip.part04) · [SHA-256](win-x64/Muse4AI-2.0.0-beta.35-win-x64.zip.sha256.txt)

将分卷和校验文件放在同一个目录，在该目录执行以下命令。

```bat
copy /b Muse4AI-2.0.0-beta.35-win-x64.zip.part01+Muse4AI-2.0.0-beta.35-win-x64.zip.part02+Muse4AI-2.0.0-beta.35-win-x64.zip.part03+Muse4AI-2.0.0-beta.35-win-x64.zip.part04 Muse4AI-2.0.0-beta.35-win-x64.zip
certutil -hashfile Muse4AI-2.0.0-beta.35-win-x64.zip SHA256
```

在命令提示符中执行后，将输出的哈希值与校验文件比对。通过后解压 ZIP，按包内安装说明操作。
