---
title: 複数のデバイス
description: 1 つまたは複数の Metro ポートで複数のアプリを監視し、--device、--serial、--udid で 1 つのアプリを選びます。
sidebar:
  order: 3
---

Metro に対して同時に複数のアプリを動かせます。たとえば 1 つの Metro に iOS シミュレーターと Android エミュレーターをつなぐ場合や、2 つのプロジェクトを 2 つの Metro ポートで動かす場合です。

## ダッシュボードはすべてのアプリにアタッチする {#the-dashboard-attaches-to-every-app}

`leaktrail`（または `leaktrail ui`）は、監視している Metro ポート上の**すべてのアプリ**にアタッチします。アプリごとに専用のデバッガー接続を使います。

```sh
leaktrail                        # every app on Metro :8081
leaktrail --port 8081,8082       # every app on two Metro servers
```

- `--port` にカンマ区切りのリストを渡せるのは `ui` だけです。ほかのコマンドはリストの最初のポートを使います。
- アプリがリロードしても、一覧での位置は変わりません。
- まだアプリがないポートは「waiting」の行として表示されます。Metro が動いていないポートは、そのことが表示されます。

### チェックはアプリごと {#checks-are-per-app}

**Check now**、**Confirm**、auto check は、一度に 1 つのアプリに対して実行されます。Confirm が一時停止させるのは、対象のアプリだけです。

### ダッシュボードでは {#in-the-dashboard}

- サイドバーに **Devices** の一覧が表示されます（「Devices 2 of 3」は、全体のうち接続中の数）。各行には点（接続中は緑）と、未解決の疑わしい箇所とリークの数を示す赤い数字があります。
- デバイスを選ぶと、その Live ページ、タイムライン、リーク、メモリが表示されます。すべてのページがそのデバイスに切り替わります。
- **All devices** では、デバイスを 1 つの表で比較できます（アプリ、デバイス、OS、状態）。

2 つのデバイス上の同じアプリは、2 回チェックされます。1 つのデバイスでだけ出るリークは、ネイティブモジュールやビューなどのプラットフォーム側のコードが原因であることがよくあります。

### ターミナルでは {#in-the-terminal}

ターミナル UI には、デバイスごとに 1 行が表示されます。各行には次のものがあります。

- 選択中のデバイスには `▸`
- 点（`●` は接続中、`○` は待機中）
- 番号と、`pixel9` や `iphone17` のような短い**タグ**。1 つのデバイスで 2 つのアプリが動いている場合は、代わりにアプリ id からタグを作ります。

各イベント行は、そのイベントが属するアプリのタグで始まります。リークのリンクにはデバイスが含まれます。たとえば `http://127.0.0.1:4410/?dev=d2#/leak/L1` です。

`1`〜`9` を押すと、`c`（check now）、`s`（confirm）、`a`（copy for agent）、`g`（growth）の対象になるアプリを選べます。

## 1 つのアプリを選ぶ {#pick-one-app}

leaktrail の対象を 1 つのアプリに絞るには、次のオプションのいずれかを使います。

| オプション | 一致するもの |
|---|---|
| `--device "<text>"` | デバイス名の一部（たとえば `"iPhone 17"` や `"Pixel"`）。ほかに、エミュレーターの AVD 名、完全一致のアプリ id、adb シリアル、シミュレーターの UDID、Metro のデバイス id にも一致します。 |
| `--serial <adb serial>` | adb シリアルで指定した 1 台の Android デバイス（たとえば `emulator-5554`）。その場合 `adb reverse` はそのデバイスにだけ追加されます。 |
| `--udid <udid>` | 1 台の iOS シミュレーター。UDID はシミュレーターのネイティブ層とアプリメモリにも使われます。 |

```sh
leaktrail --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail watch --udid 1A2B3C4D-...
```

1 つのデバイスに 2 つのアプリがある場合（たとえば Expo Go と開発ビルド）は、アプリ id で選びます: `--device host.exp.exponent`。

`--device` を指定すると、ダッシュボードはその 1 つのアプリにだけアタッチします。テキストが複数のアプリに一致する場合や、どれにも一致しない場合は、ターミナルにアプリの一覧が表示され、番号を押すよう求められます。

### ほかのコマンドでは選択が必要 {#other-commands-need-a-choice}

`watch`、`status`、`check`、`run`、`growth`、`e2e` と MCP ツールは、1 つのアプリにアタッチします。Metro に複数のアプリがあり、どれも選んでいない場合は、停止してアプリの一覧を表示します。

```
2 apps on Metro :8081: "iPhone 17" (iOS, com.example.app), "Pixel 9" (Android, com.example.app).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail が黙ってアプリを選ぶことはありません。MCP ツールでは `device` 引数を渡します。[トラブルシューティング](/ja/help/troubleshooting/#several-apps-on-metro-ambiguous)を参照してください。

## デバイス id {#device-ids}

ダッシュボードは、見つけた順にアプリを `d1`、`d2`、… と名付けます。これらの id は leaktrail の 1 回の実行の中でだけ有効です。leaktrail を起動するたびに `d1` から始まります。ダッシュボードのタブや以前の実行のリンクが、現在の実行にない id を指すことがあります。その場合の応答は `no device dN` です。ダッシュボードのページをリロードしてください。
