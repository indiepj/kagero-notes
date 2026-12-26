# ステートレス Google OAuth プロキシ設計

## 1. なぜプロキシが必要か（批判的根拠）

Google Identity Services (GIS) の純クライアント Token Model は `refresh_token` を返さず、アクセストークンが約 1 時間（またはページリロード）で失効する。PWA、特に iOS ホーム画面追加モードでは毎回ポップアップ再認証を強いられ実用にならない。

一方で Supabase 等の DB を戻す必要はない。**Cloudflare Pages Functions 上に「Refresh Token を暗号化 Cookie に封入するだけ」の極小ステートレス API** を置くことで、**DBゼロ・運用コストゼロ・ゼロ知識維持** のまま自動トークン更新を実現する。

## 2. ゼロ知識の境界線

- **プロキシが触れるもの**: Google OAuth の `code`, `access_token`, `refresh_token` のみ。
- **プロキシが絶対に触れないもの**: マスターパスワード、`Vault Key`、緊急用リカバリーキー、メモ暗号文（Google Drive API 通信はブラウザから `https://www.googleapis.com` へ直接行う）。

## 3. エンドポイント仕様（`functions/api/[[route]].ts`）

| Method & Path | 役割 |
| :--- | :--- |
| `GET /api/auth/login` | PKCE (`code_verifier`, `code_challenge`) と `state` を生成し、短命な `HttpOnly` Cookie へ保存した上で Google OAuth 同意画面へリダイレクト（`scope=https://www.googleapis.com/auth/drive.appdata`, `access_type=offline`, `prompt=select_account consent`） |
| `GET /api/auth/callback` | `state` 検証 → Google `/token` エンドポイントで `code` + `code_verifier` + `GOOGLE_CLIENT_SECRET` を交換 → 取得した `refresh_token` を `COOKIE_ENCRYPTION_KEY` (AES-256-GCM / AAD `kagero-v1/cookie:kg_rt`) で暗号化し `HttpOnly; Secure; SameSite=Lax` Cookie (`kg_rt`) へ保存 → `/` へリダイレクト |
| `POST /api/auth/refresh` | `Origin` ヘッダ検証 → `kg_rt` Cookie を復号して `refresh_token` を取り出し → Google `/token` で新しい `access_token` を取得 → `{ access_token, expires_in }` を JSON 返却（クライアントはメモリ上のみ保持） |
| `POST /api/auth/logout` | `Origin` ヘッダ検証 → Google `/revoke` 呼び出し（ベストエフォート）→ `kg_rt` Cookie を削除 |
| `GET /api/auth/status` | `kg_rt` Cookie の有無と復号可否のみを確認し `{ connected: boolean }` を返却（オフライン起動後の再接続判断に利用）。`X-Kagero-Usage` ヘッダがあれば利用数に足す（[利用数の数え方](./usage_design.md)） |

## 4. セキュリティ設計

- **Cookie 属性**:
  - `HttpOnly`: JS（万一の XSS）から `refresh_token` を読み取れない
  - `Secure`: HTTPS 必須（ローカル開発 `localhost` のみ環境分岐）
  - `SameSite=Lax`: OAuth コールバックのリダイレクトを許容しつつ外部サイトからの POST CSRF を遮断
  - `Max-Age`: 180日（更新時に延長）
- **CSRF / Origin 検証**:
  - `POST /api/auth/refresh`および`POST /api/auth/logout`は、`Origin`ヘッダが`APP_ORIGIN`と完全一致することを強制し、さらにカスタムヘッダ（`X-Requested-With: kagero-notes`）を要求する。
- **キャッシュ禁止**:
  - `/api/auth/*` の全レスポンスに `Cache-Control: no-store` を付与（Service Worker にもキャッシュさせない）。

## 5. Google Cloud Console 運用上の注意点

- OAuth 同意画面の公開ステータスが **「テスト（Testing）」** のままだと、Google の仕様により **`refresh_token` が 7 日間で強制失効** する。
- 実用時は「本番（In production）」へ公開すること（`drive.appdata` スコープはアプリ自身の隠し領域のみにアクセスする非機密/低リスク扱いだが、審査要件の変更有無は公開時に確認する）。
- ローカル開発では `.dev.vars` に環境変数を置き、`pnpm dev:pages`（`wrangler pages dev`）でフロントと Functions を同一オリジンで動作させる。
