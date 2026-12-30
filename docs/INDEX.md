# Kagero ドキュメント索引

> 動きを変えるときは、関連する設計書も同じ変更で直す。

## プロジェクト概要

**Kagero**（プロジェクト名・リポジトリ名・パッケージ名は **`kagero-notes`**）は、端末内を正とするローカルファースト設計と、ゼロ知識エンドツーエンド暗号化（E2EE）を組み合わせた**完全個人用の秘密メモ＆クレデンシャル帳（PWA）**である。
専用データベースを持たず、暗号化済みデータのみをユーザー自身の Google Drive（`appDataFolder`）へバックグラウンドで同期する。

## ドキュメント一覧

| ドキュメント | 内容 |
| :--- | :--- |
| 論理構成図（[日本語](./images/architecture-ja.svg)、[英語](./images/architecture-en.svg)） | 何がどこにあり、誰に何が見えるか。README に載せている利用者向けの図。データの流れや保存先を変えたら、一緒に直す |
| [concept.md](./concept.md) | コアコンセプト、非目標（割り切り）、機能要件 |
| [crypto_design.md](./crypto_design.md) | 暗号化仕様、2スロット鍵階層（Password / Recovery）、AAD、マスターパスワードの生成、脅威モデル |
| [sync_design.md](./sync_design.md) | ローカルファースト DB 設計（IndexedDB）、Google Drive 差分同期、競合コピー、論理削除 |
| [auth_design.md](./auth_design.md) | ステートレス Google OAuth プロキシ（Cloudflare Pages Functions）設計 |
| [safety_net_design.md](./safety_net_design.md) | 4層セーフティネット（緊急用リカバリーキー、誤上書き防止、暗号化バックアップ、平文脱出ハッチ）と、前に保存したデータを開けるまま保つしくみ |
| [deploy_guide.md](./deploy_guide.md) | Google Cloud Console OAuth 設定・ローカル起動・Cloudflare Pages デプロイ手順 |
| [usage_design.md](./usage_design.md) | 利用数の数え方（端末を見分けない日ごとの合計）と集計の見方 |

## 技術スタック

- **フロントエンド / PWA**: Vite + React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa`
- **ローカルDB**: IndexedDB (`Dexie.js`) — 常に暗号文のみ保存
- **暗号化**: Web Crypto API (`AES-256-GCM`, `HKDF-SHA256`) + `hash-wasm` (`Argon2id` / Web Worker 実行)
- **同期先ストレージ**: Google Drive API v3 (`drive.appdata` スコープ)
- **ステートレス認証プロキシ / ホスティング**: Cloudflare Pages + Pages Functions (`Hono`) — **利用者のデータを置くDBなし**（利用数の日ごとの合計だけをD1に置く）
- **パッケージマネージャ**: `pnpm`
- **テスト**: Vitest (`happy-dom`, `fake-indexeddb`)
