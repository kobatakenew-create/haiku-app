import { sendRequest } from "./apiClient";

const BASE = "/api/shared-meetings";

function postingHeaders() {
  const storageKey = "shared-meeting-posting-key";
  let key = localStorage.getItem(storageKey);
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    localStorage.setItem(storageKey, key);
  }
  return { "X-Posting-Key": key };
}

export const listSharedMeetings = () => sendRequest(BASE);
export const createSharedMeeting = (meeting) => sendRequest(BASE, "POST", meeting);
export const outputSharedMeeting = (id) => sendRequest(`${BASE}/${id}/output`, "POST");

export function ownEntries(id, method = "GET", body, entryId) {
  const url = `${BASE}/${id}/my-entries${entryId == null ? "" : `/${entryId}`}`;
  return sendRequest(url, method, body, postingHeaders());
}
