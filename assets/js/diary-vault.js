// Version 1 is shared by IndexedDB and downloaded .diary files.
// Header | 16-byte salt | 12-byte IV | AES-GCM ciphertext with authentication tag.
const encoder = new TextEncoder();
const header = encoder.encode("ResearchDiary/1\n");
const saltEnd = header.length + 16;
const ivEnd = saltEnd + 12;

export function isDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) return false;
  const date = new Date(day);
  return !isNaN(date) && date.toISOString().slice(0, 10) === day;
}

export async function createDiary(password, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const secret = await crypto.subtle.importKey(
    "raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt }, secret,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
  return { key, salt, entries: {} };
}

export async function encryptDiary({ key, salt, entries }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: header }, key, encoder.encode(JSON.stringify(entries))
  );
  const bytes = new Uint8Array(ivEnd + data.byteLength);
  bytes.set(header);
  bytes.set(salt, header.length);
  bytes.set(iv, saltEnd);
  bytes.set(new Uint8Array(data), ivEnd);
  return bytes;
}

export async function openDiary(bytes, password) {
  if (bytes.length < ivEnd + 16 || !header.every((value, i) => bytes[i] === value)) {
    throw new Error("Invalid diary file");
  }
  const diary = await createDiary(password, bytes.slice(header.length, saltEnd));
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(saltEnd, ivEnd), additionalData: header },
    diary.key, bytes.subarray(ivEnd)
  );
  const entries = JSON.parse(new TextDecoder().decode(data));
  if (!entries || typeof entries !== "object" || Array.isArray(entries) ||
      !Object.entries(entries).every(([day, fields]) => isDay(day) && Array.isArray(fields) &&
        fields.length === 3 && fields.every(field => typeof field === "string"))) {
    throw new Error("Invalid diary entries");
  }
  diary.entries = entries;
  return diary;
}

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("research-diary", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("vault");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Check and write in one transaction so a stale tab cannot overwrite newer edits.
export function readVault(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("vault").objectStore("vault").get("diary");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export class WriteConflict extends Error {}

export function writeVault(db, bytes, revision) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("vault", "readwrite");
    const store = transaction.objectStore("vault");
    const request = store.get("diary");
    request.onsuccess = () => {
      if ((request.result?.revision ?? 0) !== revision) {
        reject(new WriteConflict());
        transaction.abort();
        return;
      }
      store.put({ bytes, revision: revision + 1 }, "diary");
    };
    transaction.oncomplete = () => resolve(revision + 1);
    transaction.onabort = () => reject(transaction.error);
  });
}
