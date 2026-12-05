# 句会全句PDF

共有アカウント `ya` は、起動時に `HAIKU_SHARED_PASSWORD` に設定された半角4桁で作成する。既存のパスワードが同じ数字の全角表記である場合は、半角のパスワードに移行する。以前の全角設定も移行前の起動時に利用できる。設定が空の場合は共有機能を有効にしない。

## API

共有アカウントのログインが必要。通常アカウントに対しては403を返す。

| メソッド | 経路 | 動作 |
| --- | --- | --- |
| GET | `/api/shared-meetings` | 句会一覧を取得する |
| POST | `/api/shared-meetings` | `name`、`date`、任意の `theme` で句会を作成する |
| GET | `/api/shared-meetings/{meetingId}/my-entries` | 投稿したブラウザーの句だけを取得する |
| POST | `/api/shared-meetings/{meetingId}/my-entries` | `text` と再送識別用の `submissionKey` で投稿する |
| PUT | `/api/shared-meetings/{meetingId}/my-entries/{entryId}` | 投稿したブラウザーから `text` を訂正する |
| DELETE | `/api/shared-meetings/{meetingId}/my-entries/{entryId}` | 投稿したブラウザーから句を取り消す |
| POST | `/api/shared-meetings/{meetingId}/output` | 出力順を確定し、句会情報と番号・本文を返す |

`my-entries` にはブラウザーが保持するランダムな `X-Posting-Key` が必要。データベースには照合用のハッシュを保存する。ブラウザーのサイトデータを削除すると過去の投稿を訂正・取り消しできなくなる。

## ER図

```mermaid
erDiagram
    shared_meetings ||--o{ shared_meeting_entries : contains
    shared_meetings {
        bigint id PK
        string name
        date meeting_date
        string theme
        boolean needs_shuffle
    }
    shared_meeting_entries {
        bigint id PK
        bigint meeting_id FK
        string browser_hash
        string submission_key
        string poem
        int print_number
    }
```

句会ごとに投稿と出力確定を順に処理する。新規投稿があれば次回の出力時に再シャッフルする。訂正は確定番号を維持し、取り消しは次の再シャッフルまで空欄になる。作者名は保存しない。
