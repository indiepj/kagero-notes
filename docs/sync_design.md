# ローカルファースト & Google Drive 同期設計

## 1. 基本方針

- **正（Source of Truth）は端末内の IndexedDB**。
- ユーザー操作は常に IndexedDB へ即時反映し、UI は一切ネットワーク待ちをしない。
- Google Drive（`appDataFolder`）との同期は非同期にバックグラウンド／手動トリガーで実行する。

## 2. ローカル DB スキーマ（Dexie.js / IndexedDB）

**平文は一切 IndexedDB に保存しない**。すべてのノート本文・履歴は暗号化済みオブジェクトのまま保持する。

| テーブル | 主キー / インデックス | 役割 |
| :--- | :--- | :--- |
| `vault_meta` | `id` (`"primary"`) | `vault.json` 本体、`drive_file_id`、`last_synced_md5`、`dirty` フラグ |
| `notes` | `id`, `updated_at`, `deleted_at`, `sync_status` | 暗号化済み `note_<uuid>.json` 本体、`drive_file_id`、`base_md5`、`sync_status` (`synced` / `dirty` / `conflict`) |
| `note_revisions` | `++rev_id`, `note_id`, `saved_at` | ノート編集前のローカルスナップショット（暗号化済みのまま直近20世代保持） |
| `app_meta` | `key` | `last_sync_at` など（非機密の情報のみ） |

## 3. Google Drive `appDataFolder` ファイル構成

```text
appDataFolder/
  ├─ vault.json
  ├─ note_<uuid-1>.json
  ├─ note_<uuid-2>.json
  └─ ...
```

## 4. 差分同期プロトコル（N+1 解消＋競合検知）

### ステップ 1: リモート一覧を 1 リクエストで取得
```http
GET https://www.googleapis.com/drive/v3/files
  ?spaces=appDataFolder
  &pageSize=1000
  &q=trashed=false
  &fields=nextPageToken,files(id,name,modifiedTime,md5Checksum)
```
※ 1,000 件超の場合は `nextPageToken` でページング。

### ステップ 2: `vault.json` の整合性検証（誤上書き防止の要）
1. リモートに `vault.json` が存在し、ローカルにも `vault.json` がある場合:
   - リモートの `vault.json` を確認し、**`vault_id` が一致しない場合は同期を即座に中断**する（別 Vault の誤上書きを物理ブロック）。ユーザーへ「クラウドの Vault に切り替える / ローカルをバックアップして確認する」選択を提示。
   - `vault_id` が一致し、リモート `version > ローカル version` ならリモートを取り込む（他端末でパスワード変更されたケース）。
   - 取り込む前に封印（`seal`）を `Vault Key` で検証する。リモートが偽物ならローカルの正しいほうで Google Drive を直し、両方とも確かめられなければどちらも触らずに警告する。ロック中は検証できないので、変わっていたら保留し、解錠してから取り込む（[暗号化設計](./crypto_design.md) 3章）。
   - ノートも、形、`vault_id`、ID、復号を確かめてから取り込む。
2. リモートに `vault.json` が無く、ローカルにのみある場合:
   - 初回アップロードを実行（アップロード直前に再チェック）。
3. ローカルに `vault.json` が無く、リモートにある場合:
   - 新規端末ログインとみなし、リモート `vault.json` を取り込んで Unlock 画面へ遷移。

### ステップ 3: ノート単位の 3-Way 差分判定（`md5Checksum` 比較）

各ノートについて、ローカルの `sync_status` と `base_md5`、リモートの `md5Checksum` を比較する。

| ローカル状態 | リモート状態 | 判定 | アクション |
| :--- | :--- | :--- | :--- |
| 未存在 | 存在 | **新規リモート** | リモートをダウンロード → ローカルへ保存 (`synced`, `base_md5 = remote.md5`) |
| `synced` | 存在 (`remote.md5 === base_md5`) | **変更なし** | 何もしない（通信ゼロ） |
| `synced` | 存在 (`remote.md5 !== base_md5`) | **リモート更新** | リモートをダウンロード → 現在のローカル版を `note_revisions` に退避してから上書き (`synced`) |
| `dirty` | 未存在 (`drive_file_id` なし) | **新規ローカル** | Drive へ新規作成 → `drive_file_id` と返却 `md5Checksum` を保存 (`synced`) |
| `dirty` | 存在 (`remote.md5 === base_md5`) | **ローカル更新** | Drive へ `PATCH` 更新 → 新しい `md5Checksum` を保存 (`synced`) |
| `dirty` | 存在 (`remote.md5 !== base_md5`) | **競合 (Conflict)** | **自動上書き禁止！** 下記「競合解決ルール」を実行 |
| `synced` | 未存在 | **リモートで消えた** | ほかの端末での完全削除か、事故かを区別できないため、消さずに**ゴミ箱へ移す**。ロック中は印だけ付け、開いたときに移す |

### ステップ 4: 競合解決ルール（データロスト絶対回避）
1. リモートの最新版をダウンロードし、元の `note_id` へ反映する（`synced`）。
2. ローカルで編集していた内容を **新規 UUID のノート（競合コピー）** として作成する:
   - タイトル先頭に `[競合 YYYY-MM-DD HH:mm] ` を付与（アンロック中なら即復号・再暗号化、ロック中なら `conflict` ステータスで保留しアンロック時に自動生成）。
   - 元のノートと同じ内容を失わずに次回同期でクラウドへも保存される。
3. UI にトースト＋バナーで「競合コピーを作成しました」と通知する。

## 5. 論理削除（Tombstone）とゴミ箱
- ノート削除時は物理削除せず `deleted_at = now` を設定して `dirty` にし、通常ノートと同様に同期する。
- これにより、オフライン端末が後から再接続しても削除済みノートが復活しない。
- 「ゴミ箱」画面から30日以内であればワンクリックで復元可能（`deleted_at = null`）。
- 30日経過したノートは、ロックを開いたときに端末から物理削除する（同期の有無によらない。`src/lib/trash.ts`）。Drive 側は次の同期で消すが、Drive の版がこの端末の知っている版と違うとき（別の端末で復元・編集されたとき）は消さずに取り込む。

## 6. ブラウザストレージ消去への備え
- アプリ起動時に `navigator.storage?.persist?.()` を要求し、PWA インストールを案内する。
- ヘッダーに同期ステータスを雲のアイコンで常時表示し（つないでいない・オフラインは斜線入り、同期中と未同期は上向き矢印と件数、停止中は警告と赤い文字）、未同期状態を見逃させない。

## 並び順の同期

- 並び順は各メモの暗号化ペイロードの `order`（数値、大きいほど上）に持つ。`src/lib/noteOrder.ts` を参照。
- 新しいメモは現在時刻（ミリ秒）を使うので、ほかのメモを書き換えずに一番上に入る。移動は前後の中間の値を使い、動かしたメモだけを書き換える。`order` が無い古いメモは作成日時の位置にあるものとして扱う。
- 移動では `updated_at` も変更履歴も変えない。移動だけで未同期になったメモには `moved_only` を付ける。そのあいだに別の端末が本文を書き直していたら、競合コピーを作らずに相手の本文を採用する（こちらの本文は同期済みのものと同じため）。移動した側の位置は失われる。
- 同じ内容かどうかの判定（同期・バックアップの統合）には `order` を含めない。
