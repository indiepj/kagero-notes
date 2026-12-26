# 変更の送り方 / Contributing

## 日本語

不具合の報告も、変更の提案も歓迎します。**安全に関わる弱点だけは、[SECURITY.md](./SECURITY.md)の方法で知らせてください。**

### 先に相談してほしいこと

小さな修正は、そのままPull Requestを送ってください。次のものは、先にIssueで相談してください。

- 新しい機能。Kageroは「1人で使うメモ帳」に絞っています。共有や共同編集は入れません（[やらないこと](./docs/concept.md)）
- 暗号、鍵、保存形式に関わる変更。すでに保存されたメモが開けなくなるおそれがあります
- 新しい依存パッケージ

### 手順

1. `main` からブランチを切ります。
2. 直したら、動きを確かめるテストを足します。
3. `pnpm check:push` を通します。秘密情報の検査、lint、型、テスト、ビルドをまとめて実行します。
4. Pull Requestに、何をなぜ変えたかを書きます。見た目を変えたときは、前と後の画面を付けてください。

### 決まり

- 画面の文は日本語で書き、`src/i18n/en.ts` に英語を足します。抜けていると型エラーになります。英語に自信がなければ、そう書いてください。
- 文字の大きさは7種類、ボタンは5種類だけです。`src/index.css` に説明があり、テストが見張ります。
- コードの中のコメントは英語で、「何を」ではなく「なぜ」を書きます。
- 動きを変えたら、`docs/` の設計書も合わせて直します。
- 送ってもらった変更は、Kageroの[ライセンス](./LICENSE)で公開します。将来、IndiePJがMITなど別のライセンスに変えて公開することと、商用利用を個別に許可することにも、同意したものとします。著作権は書いた人に残ります。

AIエージェントを使う場合は、[AGENTS.md](./AGENTS.md)を読ませてください。

## English

Bug reports and changes are welcome, in English or Japanese. **Please report security weaknesses only as described in [SECURITY.md](./SECURITY.md).**

### Please ask first

Send small fixes straight away as a pull request. Open an issue first for:

- new features. Kagero is a notebook for one person; sharing and working together will not be added
- anything that touches encryption, keys or stored formats. It could make saved notes impossible to open
- new dependencies

### Steps

1. Branch off `main`.
2. Add a test for what you changed.
3. Run `pnpm check:push`: checks for secrets, lint, types, tests and build in one go.
4. Say in the pull request what you changed and why. If the look changed, add pictures of before and after.

### Rules

- Text on the screen is written in Japanese in the code, with the English in `src/i18n/en.ts`. If you do not write Japanese, put your English there, say so, and the Japanese will be added.
- There are seven text sizes and five kinds of buttons, and no others. They are explained in `src/index.css`, and tests enforce them.
- Comments are in English and say why, not what.
- When behaviour changes, update the design documents in `docs/` too (in Japanese; ask for help if you need it).
- Your contribution is published under the [license](./LICENSE) of Kagero. By sending it, you also agree that IndiePJ may later publish it under another license, such as MIT, and may allow commercial use case by case. You keep the copyright to what you wrote.
