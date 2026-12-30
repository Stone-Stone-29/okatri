# OKATRI

岡山県の旅行投稿と御朱印帳を共有する Web アプリです。Figma のモバイル画面構成に合わせて、フィード、ルート検索、投稿、御朱印帳、その他の5項目ナビゲーションを備えています。

## Supabase の設定

1. OKATRI 用の Supabase プロジェクトを作成します。
2. Authentication の設定で Anonymous Sign-Ins を有効にします。公開運用では CAPTCHA と利用制限も設定してください。
3. SQL Editor で `supabase/schema.sql` を一度実行します。投稿、スポット、御朱印帳、GPSチェックイン、写真用バケットを作成します。既存の環境には `supabase/feature-migration.sql` を実行してコードチェックイン機能を追加します。
4. Project URL と publishable key（旧 anon key）を `supabase-config.js` に設定します。secret key、service_role key、DB パスワードは公開ファイルに入れないでください。
5. 管理者用の Auth ユーザーを Dashboard で作成し、そのユーザーの `app_metadata` に `{"okatri_admin":true}` を設定します。管理画面からメールとパスワードでログインできます。

投稿と写真は公開されます。プロフィール名と紹介文はブラウザー内に保存されます。チェックインの座標は距離判定に使用し、保存しません。ブラウザーの位置情報は偽装可能です。匿名ユーザーの訪問記録はそのブラウザーのセッションに紐づきます。コードチェックインは管理画面でスポット別に設定でき、コードそのものではなく SHA-256 ハッシュを保存します。

ルート画面では登録済みスポット、投稿者名、場所、タグを検索できます。現在地から近い登録スポットを探し、OpenStreetMap の地図で開けます。通知はアプリのお知らせ一覧です。プロフィールは端末内に保存し、表示名が一致する投稿を表示します。

## GitHub Pages

main ブランチへ反映すると GitHub Actions が公開します。リポジトリの Settings → Pages → Source を GitHub Actions に設定してください。

公開先は <https://stone-stone-29.github.io/okatri/> です。接続設定が空の場合は見本のみ表示されます。
