# デプロイ＆運用ガイド

Kagero（プロジェクト名：`kagero-notes`）は **Cloudflare Pages + Pages Functions** と **Google Drive API (`drive.appdata`)** で動作する。

---

## 1. Google Cloud Console 設定

1. Google Cloud Console でプロジェクトを作成し、**Google Drive API** を有効化する。
2. **OAuth 同意画面（Google Auth Platform）** を構成する：
   - User Type: **外部（External）**
   - スコープ: `https://www.googleapis.com/auth/drive.appdata` のみ追加
   - テストユーザーに自分の Google アカウントを追加
   - **重要**: 「テスト（Testing）」状態のままだと Refresh Token が **7 日間で失効** する。長期運用する場合は、動作確認後に公開ステータスを **「本番（In production）」** へ切り替えること。
3. **認証情報 → OAuth クライアント ID（ウェブアプリケーション）** を作成する：
   - 承認済みの JavaScript 生成元:
     - ローカル開発: `http://localhost:8788`
     - 本番: `https://kagero.indiepj.com`
   - 承認済みのリダイレクト URI:
     - ローカル開発: `http://localhost:8788/api/auth/callback`
     - 本番: `https://kagero.indiepj.com/api/auth/callback`
   - 発行された `Client ID` と `Client Secret` を記録しておく。

---

## 2. ローカル開発（Google Drive 同期込み）

1. Cookie 暗号化用の 32 バイトランダム鍵を生成する：
   ```bash
   openssl rand -base64 32
   ```
2. プロジェクト直下に `.dev.vars` を作成する（`.gitignore` 済み）：
   ```env
   GOOGLE_CLIENT_ID="xxxx.apps.googleusercontent.com"
   GOOGLE_CLIENT_SECRET="GOCSPX-xxxx"
   COOKIE_ENCRYPTION_KEY="<手順1で生成した32バイトBase64>"
   APP_ORIGIN="http://localhost:8788"
   ```
3. ビルド＆ローカル Pages Functions 起動：
   ```bash
   pnpm install
   pnpm dev:pages   # ビルドしてから http://localhost:8788 で起動
   ```
   ※ `APP_ORIGIN` と、手順 1 で Google に登録した URL と、ブラウザで開く URL の 3 つを一致させる。1 つでも違うとログインできない。
   ※ ソースを変えたら `Control + C` で止めて起動し直す（ビルド済みファイルを配信するため HMR は効かない）。
   ※ `Address already in use` と出たら、以前の wrangler が残っている。`lsof -nP -iTCP:8788 -sTCP:LISTEN` で確認して止める。
   ※ Google Drive 同期を使わずローカル完結動作のみ確認したい場合は `pnpm dev`（`http://localhost:5173`）単体で動作する。

### スマホ・遠隔からの HTTPS テスト（Tailscale Serve）

Web Crypto API（`crypto.subtle`）および Service Worker（PWA）は **HTTPS（Secure Context）が必須** であるため、LAN IP の HTTP ではなく `tailscale serve` 経由の HTTPS を使用する。

同じホスト名をほかのプロジェクトと分け合えるように、Kagero は 4180 番だけを使う（`tailscale:down` も 4180 番だけを止める）。ポートが違えば別のサイトとして扱われるので、端末内のメモもプロジェクトごと、ポートごとに分かれる。

```bash
pnpm build
pnpm preview:ts        # 別ターミナルまたはバックグラウンドで 127.0.0.1:4180 を起動
pnpm tailscale:up      # https://<hostname>.<tailnet>.ts.net:4180 へリバースプロキシ公開
pnpm tailscale:status  # 公開 URL の確認
```

この方法は画面だけを配信するため、Google Drive 同期は試せない。同期も試す場合は次のようにする：

1. Google Cloud の OAuth クライアントに `https://<hostname>.<tailnet>.ts.net:4180`（生成元）と `https://<hostname>.<tailnet>.ts.net:4180/api/auth/callback`（リダイレクト URI）を登録し、`.dev.vars` の `APP_ORIGIN` を同じ URL にする。
2. ターミナルを分けて起動する：
   ```bash
   pnpm dev:pages           # ターミナル 1
   pnpm dev:relay           # ターミナル 2
   pnpm tailscale:up:drive  # 最初の 1 回だけ
   ```

- `pnpm dev:relay` を挟まないと、wrangler が Origin を書き換えるため `/api/auth/refresh` が 403 になり、「Google Driveにつなぎ直す」が出たまま接続できない。
- 本番と同じ OAuth クライアントを使うと、保存先（appDataFolder）も本番と共通になる。上書きや初期化を試すときは、必ずテスト用の Google アカウントを使う。
- 公開ステータスが「テスト」の間は、テストユーザーに追加したアカウントでしかログインできない。

テスト終了後の停止：
```bash
pnpm tailscale:down
```

---

## 3. Cloudflare Pages 本番デプロイ

1. リポジトリ（`kagero-notes`）をGitHub等へプッシュし、Cloudflare Pagesで新規プロジェクト`kagero-notes`として接続する。
2. ビルド設定：
   - **Build command**: `pnpm build`
   - **Build output directory**: `dist`
   - **Node version**: `22` 以上（環境変数 `NODE_VERSION=22`）
3. カスタムドメインとリダイレクト設定：
   - Cloudflare Pagesのカスタムドメインに `kagero.indiepj.com` を設定する。
   - **`kagero-notes.pages.dev` へのアクセスは、必ず `https://kagero.indiepj.com` へ301/308リダイレクトする**（`functions/_middleware.ts` により、`*.pages.dev` へのアクセスは環境変数 `APP_ORIGIN` へ自動で308リダイレクトされるため、外部DNS／ムームードメイン運用時でもCloudflare Redirect Rulesなしに単一オリジンを強制できる）。`main` 以外のブランチの確認用の版（`https://<ブランチ>.kagero-notes.pages.dev`）は、`APP_ORIGIN` を本番だけに登録しておけば、転送されずにそのまま開ける。確認用の版では Google Drive 同期は使えない。
     - **理由**: 2つのオリジン（`kagero-notes.pages.dev` と `kagero.indiepj.com`）から同時にアクセスできる状態だと、ブラウザのIndexedDB（端末内のローカルデータ）がオリジンごとに分断されてしまい、さらに`APP_ORIGIN`不一致によりGoogle OAuthログインおよびトークン更新も失敗するため。
4. Cloudflare Pages の **Settings → Environment variables (Production)** に以下を Secret として登録する：
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `COOKIE_ENCRYPTION_KEY`（ローカルとは別の本番専用 `openssl rand -base64 32`）
   - `APP_ORIGIN`: `https://kagero.indiepj.com`（末尾スラッシュなし）
5. 利用数を数えるなら、D1を用意する（[利用数の数え方](./usage_design.md#本番での用意)）。数えないなら、`wrangler.toml` の `[[env.production.d1_databases]]` を消す。
6. デプロイ後、以下を確認する：
   - `https://kagero.indiepj.com/api/health` が `{"ok":true}` を返すこと
   - 各画面のいちばん下のバージョンが、アプリを最後に変えたコミットになっていること（`scripts/appVersion.ts`）。文書だけの変更では番号は変わらず、更新の案内も出ない
   - レスポンスヘッダに `Content-Security-Policy`（`unsafe-eval` なし・`'wasm-unsafe-eval'` のみ）と `Strict-Transport-Security` が付いていること
   - iOS Safari / Android Chrome で「ホーム画面に追加」し、オフライン起動＋Google Drive 同期＋緊急用リカバリーキー動作確認（ドライラン）ができること
