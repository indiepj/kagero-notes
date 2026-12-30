# 弱点の知らせ方 / Reporting a vulnerability

## 日本語

安全に関わる弱点を見つけたら、**IssueやPull Requestには書かないでください**。直す前に、ほかの人に知られてしまいます。

GitHubのこのリポジトリの **Security** タブから **Report a vulnerability** を選ぶと、開発者だけに届きます。次のことを書いてもらえると助かります。

- 何ができてしまうか
- 再現する手順
- 使った端末、ブラウザ、Kageroのバージョン（画面のいちばん下に出ます）

個人で開発しているため、返事の期限は約束できません。直したら、希望に応じて報告者のお名前を載せます。報奨金はありません。

直すのは、公開中の最新の版だけです。すでに分かっている限界は、[README](./README.md#守れるもの守れないもの)と[暗号化の設計書](./docs/crypto_design.md)の「脅威モデルと限界」にあります。

試すときは、自分のデータと自分のGoogleアカウントだけを使ってください。

## English

If you find a weakness that affects security, **please do not write about it in an issue or a pull request**. Others would learn of it before it is fixed.

Open the **Security** tab of this repository on GitHub and choose **Report a vulnerability**. Only the developer can see the report. It helps to include:

- what an attacker could do
- the steps to reproduce it
- the device, the browser, and the version of Kagero (at the foot of the screen)

Kagero is developed by one person, so no time limit for an answer can be promised. Once it is fixed, you will be credited if you wish. There is no bounty.

Only the latest published version is fixed. Known limits are listed in the [README](./README.en.md#what-it-protects-and-what-it-does-not) and in the [encryption design](./docs/crypto_design.md) (in Japanese).

Please test only with your own data and your own Google account.
