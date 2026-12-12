// 181: Mijoz avatari — Telegram profil rasmi; yo'q bo'lsa (yoki yuklanmaguncha) rangli doirada bosh harf.
// Bir sahifadagi barcha avatarlar bitta so'rovda olinadi (50 ms yig'ib), natija xotirada saqlanadi.
import { useEffect, useState } from "react";
import { fetchChatAvatars } from "../storage.js";

const AV = ["#1F5FD6", "#0E7490", "#B45309", "#15803D", "#6D28D9", "#BE185D", "#C2410C", "#475569"];
export function avatarColor(seed) {
  let h = 0;
  for (const ch of String(seed || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AV[h % AV.length];
}
const okId = (id) => /^(on:)?-?\d{1,20}$/.test(String(id || ""));

const cache = new Map(); // chatId -> url | null
const subs = new Map(); // chatId -> Set(fn)
const tries = new Map(); // chatId -> pending qayta so'rash soni
let want = new Set();
let timer = null;

function publish(id, url) {
  cache.set(id, url);
  for (const fn of subs.get(id) || []) fn(url);
}
function flush() {
  timer = null;
  const ids = [...want];
  want = new Set();
  if (!ids.length) return;
  fetchChatAvatars(ids).then((d) => {
    const pend = new Set(d.pending || []);
    for (const id of ids) {
      const url = d.avatars ? d.avatars[id] : undefined;
      if (url !== undefined && (url || !pend.has(id))) publish(id, url);
      if (pend.has(id) || url === undefined) {
        const n = (tries.get(id) || 0) + 1;
        tries.set(id, n);
        if (n <= 3) setTimeout(() => request(id, true), 2500 * n);
      }
    }
  }).catch(() => {});
}
function request(id, force) {
  if (!force && cache.has(id)) return;
  want.add(id);
  if (!timer) timer = setTimeout(flush, 50);
}

export function useAvatar(chatId) {
  const id = okId(chatId) ? String(chatId) : null;
  const [url, setUrl] = useState(() => (id ? cache.get(id) || null : null));
  useEffect(() => {
    if (!id) { setUrl(null); return undefined; }
    setUrl(cache.get(id) || null);
    const set = subs.get(id) || new Set();
    set.add(setUrl);
    subs.set(id, set);
    request(id);
    return () => { set.delete(setUrl); };
  }, [id]);
  return url;
}

export default function Avatar({ chatId, name, size = 40, fontSize, style, children, testId }) {
  const url = useAvatar(chatId);
  const [bad, setBad] = useState(null);
  const show = url && bad !== url;
  const letter = (String(name || "?").trim()[0] || "?").toUpperCase();
  return (
    <div data-testid={testId} data-avatar={show ? "photo" : "letter"}
      style={{ position: "relative", width: size, height: size, borderRadius: "50%", background: show ? "#2a3644" : avatarColor(name), color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: fontSize || Math.round(size * 0.38), fontWeight: 700, flexShrink: 0, ...style }}>
      {show
        ? <img src={url} alt="" loading="lazy" onError={() => setBad(url)} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover", display: "block" }} />
        : letter}
      {children}
    </div>
  );
}
