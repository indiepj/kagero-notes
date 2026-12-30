# 利用数の数え方

どのくらい使われているかだけを知る。誰が、いつ、何をしたかは分からないようにする。

## 数えるもの

D1 の `usage` 表に、日本時間の日ごとの合計だけを置く（`migrations/0001_usage.sql`）。

| `name` | 意味 |
| :--- | :--- |
| `launches` | 開いた回数。再読み込みと、開いたままの画面へ日付が変わってから戻ったときも含む |
| `devices` | その日に使われた端末の数 |
| `devices_month` | その月に初めて使われた端末の数。1か月分を足すと、その月の利用端末数になる |
| `devices_new` | 新しく使い始めた端末の数。初期設定を終えたあと、次に開いたときに数える |
| `devices_drive` | `devices` のうち、Google Drive につないでいる端末の数 |

メモの件数、使った機能、時刻、IP アドレス、国、機種、端末の番号は、送らないか、受け取っても残さない。

## 仕組み

1. 端末は、最後に数えた日だけを `localStorage` に持つ（`src/lib/usage.ts`）。
2. 起動時の `GET /api/auth/status` に `X-Kagero-Usage` ヘッダを付け、当てはまる言葉（`launch` `day` `month` `new`）だけを送る。専用の通信はしない。例外は、開いたままの画面へ翌日以降に戻ったときで、同じ問い合わせを1日1回する。
3. サーバーは合計に1を足す（`functions/api/usage.ts`）。失敗しても、メモを開く動作には影響しない。

初期設定を終えていない端末（最初の画面を見ただけの人）は数えない。

## 数えないとき

- 設定の「利用数」でオフにしたとき。保存した日付も消す。
- ブラウザが Global Privacy Control を出しているとき。
- 端末の時間帯がヨーロッパ（英国を除く）のとき。端末に日付を保存するだけでも、事前の同意が要る国があるため。
- あとの2つは、設定でオンにすれば数える。

## 数字の限界

- 人ではなく端末（ブラウザ）の数である。ブラウザのデータを消した端末は、新しい端末として数え直す。
- オフラインで開いた分と、オフにした人は入らない。実際より少なく出る。
- ログインがないので、外からわざと数を増やすことを防げない。急に増えたときは疑う。

## 本番での用意

確認用の版では数えない。`USAGE_DB` がなければ何もしない。

1. Cloudflare の管理画面で D1 のデータベース `kagero-usage` を作る。
2. そのコンソールで `migrations/0001_usage.sql` の `CREATE TABLE` を実行する。
3. `wrangler.toml` の `[[env.production.d1_databases]]` に、データベースの ID を書く。

`wrangler.toml` に書いてあるのは kagero.indiepj.com のデータベースである。自分で公開するときは、自分の ID に替えるか、この部分を消す。消せば数えない。

## 見方

D1 のコンソールで実行する。

```sql
-- 日ごと
SELECT day,
  SUM(CASE name WHEN 'devices' THEN count ELSE 0 END) AS 端末,
  SUM(CASE name WHEN 'devices_new' THEN count ELSE 0 END) AS 新しい端末,
  SUM(CASE name WHEN 'devices_drive' THEN count ELSE 0 END) AS GoogleDrive接続,
  SUM(CASE name WHEN 'launches' THEN count ELSE 0 END) AS 開いた回数
FROM usage GROUP BY day ORDER BY day DESC LIMIT 31;

-- 月ごとの端末数
SELECT substr(day, 1, 7) AS 月, SUM(count) AS 端末
FROM usage WHERE name = 'devices_month' GROUP BY 月 ORDER BY 月 DESC;
```
