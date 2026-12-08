import { useEffect, useRef, useState } from "react";
import {
  createSharedMeeting,
  listSharedMeetings,
  outputSharedMeeting,
  ownEntries,
} from "../api/sharedMeetingApi";
import { showSharedMeetingPrint } from "../utils/sharedMeetingPrint";

function MeetingCreateForm({ onCreate, disabled }) {
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      onCreate(Object.fromEntries(new FormData(form)), () => form.reset());
    }}>
      <label>句会名<input name="name" required disabled={disabled} /></label>
      <label>兼題<input name="theme" disabled={disabled} /></label>
      <label>開催日<input name="date" type="date" required disabled={disabled} /></label>
      <button type="submit" disabled={disabled} aria-describedby="shared-meeting-create-note">次回句会を作成</button>
      <p id="shared-meeting-create-note">※代表者が作成してください</p>
    </form>
  );
}

function MeetingEntries({ meeting, onLoginRequired }) {
  const [entries, setEntries] = useState([]);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const retry = useRef(null);
  const [loading, setLoading] = useState(true);
  const id = meeting.id;

  useEffect(() => {
    let active = true;
    ownEntries(id).then((rows) => {
      if (active) setEntries(rows);
    }).catch((failure) => {
      if (!active) return;
      if (failure.status === 401) onLoginRequired();
      else setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [id, onLoginRequired]);

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      if (failure.status === 401) onLoginRequired();
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    run(async () => {
      if (editing == null) {
        if (retry.current?.text !== text) {
          retry.current = { text, submissionKey: crypto.randomUUID() };
        }
        await ownEntries(id, "POST", retry.current);
        retry.current = null;
      } else {
        await ownEntries(id, "PUT", { text }, editing);
      }
      setText("");
      setEditing(null);
      setEntries(await ownEntries(id));
    });
  }

  function withdraw(entryId) {
    if (!window.confirm("この句を取り消しますか？")) return;
    run(async () => {
      await ownEntries(id, "DELETE", undefined, entryId);
      if (editing === entryId) {
        setEditing(null);
        setText("");
      }
      setEntries(await ownEntries(id));
    });
  }

  function output() {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setError("PDF表示のため、ポップアップを許可してください。");
      return;
    }
    run(async () => {
      try {
        const sheet = await outputSharedMeeting(id);
        if (!printWindow.closed) showSharedMeetingPrint(printWindow, sheet);
      } catch (failure) {
        printWindow.close();
        throw failure;
      }
    });
  }

  return (
    <section className="shared-meeting-entries">
      <h2>{meeting.name}</h2>
      <form onSubmit={submit}>
        <label htmlFor="shared-poem">②俳句</label>
        <input id="shared-poem" aria-describedby="shared-poem-note" value={text} required disabled={busy || loading}
          onChange={(event) => setText(event.target.value)} />
        <p id="shared-poem-note">自分の句は他の作家には見えません。</p>
        <button type="submit" disabled={busy || loading}>{editing == null ? "③投句" : "訂正を保存"}</button>
        {editing != null && <button type="button" disabled={busy} onClick={() => {
          setEditing(null);
          setText("");
        }}>訂正をやめる</button>}
      </form>
      {entries.length > 0 && <ul className="shared-entry-list">
        {entries.map((entry) => <li key={entry.id}>
          <span className="shared-entry-text">{entry.text}</span>
          <div className="shared-entry-actions">
            <button type="button" disabled={busy} onClick={() => {
              setEditing(entry.id);
              setText(entry.text);
            }}>訂正</button>
            <button type="button" disabled={busy} onClick={() => withdraw(entry.id)}>取り消し</button>
          </div>
        </li>)}
      </ul>}
      <div className="shared-meeting-output">
        <p id="shared-meeting-output-note">「句会全句PDF」は、参加者の句が全て揃った段階で押してください。</p>
        <p id="shared-meeting-shuffle-note">全投句後に「句会全句PDF」を押すと全句がシャッフルされて並べられます。</p>
        <p id="shared-meeting-print-note">プリントする方が代表で押してください。</p>
        <button
          type="button"
          aria-describedby="shared-meeting-output-note shared-meeting-shuffle-note shared-meeting-print-note"
          disabled={busy}
          onClick={output}
        >
          句会全句PDF
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function SharedMeetingPage({ onLogout, isLoggingOut, logoutError, onLoginRequired }) {
  const [meetings, setMeetings] = useState([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listSharedMeetings().then((rows) => {
      if (active) setMeetings(rows);
    }).catch((failure) => {
      if (!active) return;
      if (failure.status === 401) onLoginRequired();
      else setError(failure.message);
    });
    return () => { active = false; };
  }, [onLoginRequired]);

  async function create(meeting, reset) {
    setBusy(true);
    setError("");
    try {
      await createSharedMeeting(meeting);
      reset();
      setMeetings(await listSharedMeetings());
    } catch (failure) {
      if (failure.status === 401) onLoginRequired();
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const meeting = meetings.find(({ id }) => String(id) === selected);
  return (
    <main className="auth-page">
      <div className="auth-card shared-meeting-card">
        <h1>句会</h1>
        <label htmlFor="shared-meeting">①投句する句会</label>
        <select id="shared-meeting" value={selected}
          onFocus={() => listSharedMeetings().then(setMeetings).catch((failure) => {
            if (failure.status === 401) onLoginRequired();
            else setError(failure.message);
          })}
          onChange={(event) => setSelected(event.target.value)}>
          <option value="">選んでください</option>
          {meetings.map((item) => <option key={item.id} value={item.id}>
            {item.name}（{item.date}）
          </option>)}
        </select>
        {meeting && <p className="shared-meeting-theme">兼題：{meeting.theme || "なし"}</p>}
        {error && <p role="alert">{error}</p>}
        {meeting && <MeetingEntries key={meeting.id} meeting={meeting} onLoginRequired={onLoginRequired} />}
        <hr className="shared-meeting-divider" />
        <MeetingCreateForm onCreate={create} disabled={busy} />
        <div className="shared-meeting-logout">
          {logoutError && <p role="alert">{logoutError}</p>}
          <button type="button" onClick={onLogout} disabled={isLoggingOut}>ログアウト</button>
        </div>
      </div>
    </main>
  );
}
