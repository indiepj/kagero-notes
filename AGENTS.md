# Kagero — AI エージェント共通ルール

AI エージェントは、作業の最初にこのファイルを読む。
ここには「決まり」だけを書く。理由や経緯はコミットメッセージに書く。返答は日本語で。

## プロジェクト
- Kagero（陽炎）：端末内で暗号化する E2E 暗号化メモ帳の PWA。ソース公開（コードは PolyForm Noncommercial 1.0.0。「オープンソース」「OSS」とは書かない）。
- 構成：Vite / React 19 / TypeScript / Tailwind v4 / Dexie / Web Crypto（AES-256-GCM）/ Argon2id / Google Drive appDataFolder 同期 / Cloudflare Pages Functions。
- 作業は `main` から切ったブランチで行う。ローカルのフォルダ名は変えない。
- 人向けの案内は `README.md`、`CONTRIBUTING.md`、`SECURITY.md`。設計書は `docs/INDEX.md`。

## 絶対に守ること
- `main` への `git push` は、人間がそのつど頼んだときだけ行う。`main` への push は本番に反映される。
- 確認用のブランチは push してよい（Cloudflare Pages のプレビューになる）。先に `pnpm check:push` と `pnpm check:safety:history` を通す。force push はしない。
- `.dev.vars` と `.env*` を読まない・出力しない。
- CSP（`public/_headers`）を緩めない。
- 作業の完了前に `pnpm check:push` をエラー0で通す。

## 安全性に関わる設計（変えるなら、先に人間に確認する）
- マスターパスワードの入力欄は `type="password"`。CSS（`-webkit-text-security`）の伏せ字に置き換えない。
- 初期設定：マスターパスワードの確認欄は置かない。最後のステップで `unlockVaultWithPassword` により照合し、通るまで `commitNewVault` を呼ばない（平文との文字列比較はしない）。Step 03 中に `password` と `generatedKey` を state に保持するのは「戻る」操作のためのみとし、`commitNewVault` 成功時に必ず破棄する。Step 03 で決め直すときは `password` だけを破棄し、紙に書き写し済みの `generatedKey` は残して `rewrapPendingVaultPassword` でパスワード用スロットだけを巻き直す。
- 設定でのマスターパスワードの変更と作り直しも同じ。新しいパスワードを state に保持するのは「戻る」操作のためのみとし、手順を終えたとき・途中でやめたとき・決め直すときに破棄する。今のマスターパスワードは、照合したら保持しない。
- 新しいマスターパスワードの平文表示は、目のアイコンで「表示」にしているときだけにする。
- 緊急用リカバリーキー：コピーボタンを置かない。平文のファイル（.txt など）として書き出さない。入力欄は見える textarea でよい（ハイフン・空白・大小文字は `parseRecoveryKey` が吸収する）。
- パスフレーズ生成：`crypto.getRandomValues` と棄却サンプリングで選ぶ。区切りのハイフンを外さない。クリップボードへのコピーを付けない。確認欄を自動で埋めない。
- 単語リスト `src/lib/passphrase/wordlist-ja.ts`（日本語）と `wordlist-en.ts`（英語）：どちらもちょうど2,048語。収録の規則はファイル冒頭とテストに従う。ライセンスは CC0。
