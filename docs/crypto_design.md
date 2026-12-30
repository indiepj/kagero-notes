# 暗号化設計仕様書

## 1. 鍵階層構造（2スロット Envelope Encryption）

完全個人用と割り切るため、ECDH 鍵ペアは廃止し、**2つの鍵スロットで共通の `Vault Key` を包む構造**を採用する。

```mermaid
graph TD
    MP["マスターパスワード (ユーザー記憶)"] -->|"Argon2id 64MiB / t=3 / p=1 (Web Worker)"| KEK_P["Password KEK (AES-256-GCM)"]
    RK["緊急用リカバリーキー (256-bit 乱数 + 16-bit Checksum)"] -->|HKDF-SHA256| KEK_R["Recovery KEK (AES-256-GCM)"]

    KEK_P -->|Wrap + AAD| SLOT_P["vault.json: slots.password"]
    KEK_R -->|Wrap + AAD| SLOT_R["vault.json: slots.recovery"]

    SLOT_P -->|Unwrap| VK["Vault Key (AES-256-GCM / メモリ常駐のみ)"]
    SLOT_R -->|Unwrap| VK

    VK -->|Wrap / Unwrap + AAD| NK["Note Key (メモごとにランダム生成 AES-256-GCM)"]
    NK -->|Encrypt / Decrypt + AAD| PAYLOAD["Encrypted Note Payload (JSON: title, content)"]
```

## 2. 暗号プリミティブ

マスターパスワードからの鍵の導出には GPU 耐性の高い **Argon2id**（`hash-wasm` / Web Worker 実行）を採用し、対称暗号・HKDF・ハッシュはブラウザ標準の **Web Crypto API** を使用する。

| 用途 | アルゴリズム | パラメータ |
| :--- | :--- | :--- |
| マスターパスワードからの導出 | `Argon2id` (`hash-wasm`) | `memorySize = 65536` (64 MiB), `iterations = 3`, `parallelism = 1`, `hashLength = 32`, `salt = 16 bytes` (CSPRNG) |
| 緊急用リカバリーキーからの導出 | `HKDF` (`SHA-256`) | 256-bit ランダム鍵 + `salt = 16 bytes`, `info = "kagero-v1/recovery"` |
| Vault Key / Note Key | `AES-GCM` | `256-bit`, `iv = 12 bytes` (毎暗号化で新規 CSPRNG 生成) |
| 整合性チェックサム | `SHA-256` | 緊急用リカバリーキー入力チェックサム & バックアップマニフェスト検証用 |

> **アルゴリズム・アジリティ**: `vault.json` の `slots.password` に `kdf` とパラメータを明示保存する。将来のハードウェア性能向上に合わせて `memorySize` / `iterations` を引き上げる場合も、マスターパスワードの変更時に `slots.password` を再作成するだけで全メモの再暗号化なしに移行できる。

## 3. 暗号形式IDとAAD（Additional Authenticated Data）による文脈拘束

### 形式ID（`FORMAT_ID`）の永久固定ポリシー

暗号ドメイン分離に用いる形式IDは **`kagero-v1`**（`src/lib/crypto/formatId.ts`の`FORMAT_ID`）として1か所に定義し、パッケージ名やUI表示名からは組み立てない。
**形式ID `kagero-v1`は製品名から独立していて、永久に固定する。この値を変えると既存の全データが復号不能になる。**（変更防止のため、生成されるAADおよびHKDF infoのバイト列を固定値で検証するユニットテストをCIに組み込んでいる。）
これとは別に、2026-12-31に保存した見本データ（端末、バックアップ、Google Driveの形）が今のコードで開けることも、CIで確かめている（`src/lib/__tests__/keepOpening.test.ts`）。

### 各層のAAD

AES-GCMの暗号化時にAADを必ず指定し、**暗号文のすり替え（例：メモAの暗号文をメモBへ差し替える攻撃）**や**メタデータ（`created_at` / `updated_at` / `deleted_at`）の改ざん**を検知可能にする。

- **Key Slotのラップ時**: `AAD = UTF8("kagero-v1/vault-slot:" + JSON.stringify([vault_id, slot_type, schema_version]))`
- **Note Keyのラップ時**: `AAD = UTF8("kagero-v1/note-key:" + JSON.stringify([vault_id, note_id]))`
- **Note Payloadの暗号化時**: `AAD = UTF8("kagero-v1/note-payload:" + JSON.stringify([vault_id, note_id, created_at, updated_at, deleted_at]))`
- **`vault.json`の封印**: `AAD = UTF8("kagero-v1/vault-seal:" + JSON.stringify([schema_version, vault_id, version, created_at, updated_at, slots.password の全項目, slots.recovery の全項目]))`。空の平文を`Vault Key`で暗号化し、認証タグだけを`seal`に残す。`Vault Key`を持つ人だけが作れて確かめられる。解錠時、同期の取り込み前、以前の鍵へ戻すときに検証する。封印のない以前の形のVaultには、次に解錠したときに付ける
- **OAuthプロキシCookieの封印時（Functions側）**: `AAD = UTF8("kagero-v1/cookie:" + cookie_name)`

## 4. データフォーマット

### `vault.json`（ローカル IndexedDB & Google Drive 共通）

```json
{
  "schema_version": 1,
  "vault_id": "550e8400-e29b-41d4-a716-446655440000",
  "version": 1,
  "created_at": "2026-12-03T00:00:00.000Z",
  "updated_at": "2026-12-03T00:00:00.000Z",
  "slots": {
    "password": {
      "kdf": "argon2id",
      "memory_kib": 65536,
      "iterations": 3,
      "parallelism": 1,
      "salt": "<base64-16bytes>",
      "iv": "<base64-12bytes>",
      "wrapped_key": "<base64-ciphertext>"
    },
    "recovery": {
      "kdf": "hkdf-sha256",
      "salt": "<base64-16bytes>",
      "iv": "<base64-12bytes>",
      "wrapped_key": "<base64-ciphertext>",
      "created_at": "2026-12-03T00:00:00.000Z"
    }
  },
  "seal": {
    "iv": "<base64-12bytes>",
    "tag": "<base64-16bytes>"
  }
}
```

### `note_<uuid>.json`（暗号化メモ）

タイトルと本文を **1つの JSON ペイロードにまとめて暗号化** する（フィールド単位のメタデータ漏洩や不整合を防ぐ）。

```json
{
  "schema_version": 1,
  "vault_id": "550e8400-e29b-41d4-a716-446655440000",
  "id": "note-uuid",
  "created_at": "2026-12-03T00:00:00.000Z",
  "updated_at": "2026-12-03T00:05:00.000Z",
  "deleted_at": null,
  "wrapped_note_key": {
    "iv": "<base64-12bytes>",
    "ciphertext": "<base64>"
  },
  "payload": {
    "iv": "<base64-12bytes>",
    "ciphertext": "<base64-encrypted-json>"
  }
}
```

復号後の `payload` 中身:
```json
{
  "title": "AWS Production Root",
  "content": "- **ID**: `...`\n- **Pass**: `...`",
  "pinned": false,
  "order": 1798118400000
}
```

## 5. 緊急用リカバリーキーの表記形式

- 生エントロピー: **256-bit**（32 bytes）+ 16-bit チェックサム（SHA-256 先頭2バイト）＝ 34 bytes（272 bits → Base32 55文字）
- エンコード: 視認ミスを防ぐ **Crockford Base32**（`0123456789ABCDEFGHJKMNPQRSTVWXYZ`。紛らわしい `I, L, O, U` を除外し、入力時は `I/L→1`, `O→0` へ自動正規化）
- 表記例: `KG1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXX`
  - プレフィックス `KG1-` でフォーマットバージョンを識別
  - 入力時はハイフン・空白・大文字小文字を正規化し、チェックサムでタイポを復号試行前に即検知する

## 6. マスターパスワードの生成

「ランダムな単語で作る」で、6語をハイフンでつないだマスターパスワードを作る（`src/lib/passphrase/`）。

- **単語表**：日本語（ローマ字つづり）と英語が、それぞれちょうど 1,024 語。絵に描ける名詞だけを収める。表も語数も公開が前提で、強度は引き方のランダムさだけで決まる。
- **引き方**：`crypto.getRandomValues` と棄却サンプリングで、偏りなく選ぶ。同じ語は2回使わない。
- **強度**：約 60 ビット（1,024 × 1,023 × … × 1,019 通り）。Argon2id（64 MiB、3回）と合わせると、RTX 4090 が1万枚あっても、当たるまでに平均で約 1,000 年かかる（1枚が毎秒 1,700 回試せるとした計算）。
- **覚えるための文**：6語を引いた順のまま、10種類の文の型のどれかに入れて見せる（`scene.ts`）。型を変えても6語は変わらないので、強度は下がらない。文は、マスターパスワードを書き写す画面にいる間だけ持ち、どこにも保存しない。
- **生成AIで絵にする案内**：6語が全部外に出るので、おすすめしない理由を先に書く。Kagero からは送らない。

## 7. 鍵運用ポリシー

- **マスターパスワード変更**:
  1. 現在のマスターパスワードで `Vault Key` を復号
  2. 新しいマスターパスワード + 新規 Salt/IV で `slots.password` のみ再暗号化（`version` インクリメント）
  3. 個別メモの再暗号化は不要
- **マスターパスワード忘却時の復旧**:
  1. 緊急用リカバリーキーで `slots.recovery` から `Vault Key` を復号
  2. 新しいマスターパスワードで `slots.password` を再作成
- **緊急用リカバリーキー再発行**:
  1. アンロック済み `Vault Key` を使い、新しい緊急用リカバリーキーで `slots.recovery` を上書き。前の緊急用リカバリーキーでは今の Vault を開けなくなるが、以前のバックアップと Google Drive に残る過去の `vault.json` は開ける
- **暗号鍵を作り直す**（`src/lib/rekey.ts`）：マスターパスワードや緊急用リカバリーキーを人に知られたおそれがあるとき
  1. 新しい `vault_id`、`Vault Key`、マスターパスワード、緊急用リカバリーキーを作る
  2. Google Drive につないでいれば先に同期し、ほかの端末の変更を取り込む。同期できなければ、何も変えずにやめる
  3. ゴミ箱と書き直す前の内容も含めて全メモを暗号化し直し、1つのトランザクションで置き換える。その間に保存されたメモがあればやり直す。開けないメモがあればやめる
  4. Google Drive の前のデータを消し、新しいデータを送る。途中で失敗したら、一覧の上の案内から続けられる
  5. 以後、前の `vault_id` のメモは端末に保存できない。前の暗号鍵のまま開いている別のタブは、次の同期か表示のときにロックする。別の端末は `vault_id` の不一致で同期を止めるので、「Google Driveのデータに切り替える」を選ぶ

## 8. 脅威モデルと限界

Kagero は第三者による監査を受けていない。以下は開発者自身による整理である。

### 防げる脅威

- **保存された暗号データの流出**：Google Drive、端末の IndexedDB、バックアップファイルから暗号データだけが漏れても、マスターパスワードを当てないかぎり読めない。総当たりの速さは Argon2id（64 MiB）で抑えるが、弱いマスターパスワードは守れない。
- **暗号文のすり替えと改ざん**：メモの本文・鍵・日時・ID は AAD で結び付けてあり、別のメモの暗号文との入れ替えや一部の書き換えは、復号時に検知する。
- **`vault.json` の偽造**：Google Drive に書き込める攻撃者が、鍵のスロットを開けないものに替えたり、前のスロットに大きい `version` を付けて置いたりしても、解錠中の端末は封印で見破って取り込まず、正しいほうで Google Drive を直す。形や鍵の合わない `note_<uuid>.json` も取り込まない。
- **通信の盗聴**：HTTPS に加えて、メモは端末を出る前に暗号化されている。
- **離席時ののぞき見**：30秒（緊急用リカバリーキーを書き写す画面だけは2分）で画面を隠し、5分でロックする。端末がスリープしていた時間も数える。

### 防げない脅威

- **覚えるための文を外に渡したとき**：文にはマスターパスワードの6語が全部入っている。生成AIに渡すと、その会社と利用履歴に残りうる。Kagero は送らず、おすすめしない理由を先に書いて案内するだけにする。
- **配信元の不正・乗っ取り**：Web アプリのコードは配信元（Cloudflare と、このリポジトリに書き込める開発者）から届く。悪意のあるコードが配られれば、入力されたマスターパスワードや復号後のメモを盗める。Service Worker は「更新」を押すまで版を切り替えないが、これは利便性のためのもので、防御にはならない。
- **端末の侵害**：OS のマルウェア、キーロガー、悪意のあるブラウザ拡張機能。
- **XSS**：成功すれば、アンロック中の `Vault Key` を使われうる（書き出し不可の `CryptoKey` なので、鍵の値そのものは取り出せない）。対策として、`unsafe-eval` とインラインスクリプトを禁じる CSP（WASM 用の `'wasm-unsafe-eval'` のみ許可）、Markdown の HTML 無効化と `DOMPurify`、`pnpm-lock.yaml` による依存の固定を置く。
- **古い版への差し戻し（ロールバック）**：Google Drive に書き込める攻撃者が、以前の正しい `note_<uuid>.json` に戻すと、正規の更新と区別できない。同期で取り込まれ、直前のローカル版は `note_revisions` に残る。
- **Google Drive 上での削除**：攻撃者がファイルを消すと、端末ではゴミ箱へ移る（30日で消える）。
- **封印の届かない `vault.json`**：封印の検証には `Vault Key` が要る。次の場合は偽物を見分けられない。
  - まだ何も入っていない端末が、Google Drive から初めて取り込むとき。封印のない古い形式や、以前の正しい `vault.json` を置かれると、そのまま取り込む。本物の `Vault Key` でないと既存のメモは開けないので、偽の鍵では「開けない」ことで気づける。
  - ロック中の端末。鍵が変わっていたら取り込まずに保留し、解錠してから確かめる。
- **過去に鍵を手に入れた人**：前のマスターパスワードと前の `vault.json` を持つ人は、マスターパスワードを変えたあとのメモも読める。`Vault Key` が同じだからである。緊急用リカバリーキーの再発行も同じ。断ち切るには「暗号鍵を作り直す」（7章）を使う。すでに持ち出されたデータは取り返せない。
- **クリップボード**：コピーした内容は、OS のクリップボードやその履歴に残る。
- **暗号化していない情報**：メモの件数、暗号文の長さ、作成・更新・削除の日時、`vault_id` は、保存先を見られる人に分かる。

### 実装上の限界

- リロード時の鍵の引き継ぎ：書き出し不可の `CryptoKey` を Service Worker のメモリに最大10秒置く。ディスクには書かないが、その間は鍵のある場所が1つ増える。引き換えの札は `sessionStorage` に置く乱数で、鍵そのものではない。
- JavaScript ではメモリの消去を保証できない。ロック時に参照を破棄し、可能な箇所では `Uint8Array.fill(0)` で上書きする。マスターパスワードの文字列は上書きできない。
