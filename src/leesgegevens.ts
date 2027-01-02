import { Injectable, signal } from '@angular/core';
import { readingBackup, validReadingValue } from './leesbestand';

const storeName = 'persoonlijk';
const contactKey = 'contact:concepten';

function legacyValues(prefix:string) {
  const values = new Map<string,string>();
  try {
    for (let i=0; i<localStorage.length; i++) {
      const name = localStorage.key(i);
      if (!name?.startsWith(prefix)) continue;
      const key = name.slice(prefix.length);
      const value = localStorage.getItem(name);
      if (value && validReadingValue(key,value)) values.set(key,value);
    }
  } catch {
    // Browsers can deny localStorage separately from IndexedDB.
  }
  return values;
}

function openDatabase(name:string): Promise<IDBDatabase> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(name,1);
    let expired = false;
    const timeout = setTimeout(() => {
      expired = true;
      reject(Error('Opslag geblokkeerd'));
    },2500);
    request.onupgradeneeded = () => {
      if (expired) request.transaction?.abort();
      else request.result.createObjectStore(storeName,{keyPath:'key'});
    };
    request.onerror = () => {
      clearTimeout(timeout);
      reject(request.error);
    };
    request.onsuccess = () => {
      clearTimeout(timeout);
      if (expired) request.result.close();
      else resolve(request.result);
    };
  });
}

@Injectable({providedIn:'root'})
export class ReadingData {
  private database?: IDBDatabase;
  private readonly values = new Map<string,string>();
  readonly temporary = signal(false);
  readonly contactLimit = 20;
  readonly contactDrafts = signal(0);
  readonly persistent = signal(false);
  readonly persistenceMessage = signal('');
  readonly canPersist = typeof navigator.storage?.persist === 'function';

  async requestPersistence() {
    try {
      this.persistent.set(await navigator.storage.persist());
      this.persistenceMessage.set(this.persistent() ? '' : 'Je browser heeft geen extra bescherming toegekend.');
    } catch {
      this.persistenceMessage.set('Deze browser kan de extra opslagbescherming niet inschakelen.');
    }
  }
  readonly read = signal<ReadonlySet<string>>(new Set());

  async load() {
    const prefix = 'onderwijs:' + location.pathname + ':';
    const old = legacyValues(prefix);
    try {
      const db = await openDatabase(prefix+'leesgegevens');
      this.database = db;
      navigator.storage?.persisted?.().then(granted => {
        if (granted) this.persistent.set(true);
      }).catch(() => {});
      db.onversionchange = () => {
        db.close();
        this.temporary.set(true);
      };
      db.onclose = () => this.temporary.set(true);

      // Serialize concurrent first launches. Existing records take precedence.
      await new Promise<void>((resolve,reject) => {
        const tx = db.transaction(storeName,'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore(storeName);
        const rows = store.getAll();
        rows.onsuccess = () => {
          for (const {key,value} of rows.result) {
            if (key === contactKey) this.contactDrafts.set(this.draftCount(value));
            else if (validReadingValue(key,value)) this.values.set(key,value);
          }
          for (const [key,value] of old) {
            if (!this.values.has(key)) store.put({key,value});
          }
        };
      });
      // Only remove this app's old keys once the transaction actually committed.
      for (const [key,value] of old) {
        try {
          if (localStorage.getItem(prefix+key) === value) localStorage.removeItem(prefix+key);
        } catch { break; }
      }
    } catch {
      this.temporary.set(true);
    }
    for (const [key,value] of old) {
      if (!this.values.has(key)) this.values.set(key,value);
    }
    const marked = new Set<string>();
    for (const key of this.values.keys()) {
      if (key.startsWith('gelezen:')) marked.add(key.slice(8));
    }
    this.read.set(marked);
  }

  get(key:string) {
    return this.values.get(key) ?? '';
  }

  private draftCount(value:unknown) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : this.contactLimit;
  }

  async reserveContactDraft() {
    const database = this.database;
    if (!database || this.temporary()) throw Error('Opslag niet beschikbaar');

    // Reserve in one transaction so two tabs cannot both use the last draft.
    return new Promise<boolean>((resolve,reject) => {
      const tx = database.transaction(storeName,'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.get(contactKey);
      let count = 0;
      let reserved = false;
      request.onsuccess = () => {
        count = request.result ? this.draftCount(request.result.value) : 0;
        if (count >= this.contactLimit) return;
        count++;
        store.put({key:contactKey,value:count});
        reserved = true;
      };
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        this.contactDrafts.set(count);
        resolve(reserved);
      };
    });
  }

  backup() {
    return readingBackup(this.values);
  }

  async restore(entries:ReadonlyMap<string,string>) {
    const database = this.database;
    if (!database || this.temporary()) throw Error('Importeren vereist toegang tot de opslag van je browser.');

    // Merge read markers and overwrite only keys supplied by this backup.
    await new Promise<void>((resolve,reject)=>{
      const tx = database.transaction(storeName,'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore(storeName);
      try {
        for (const [key,value] of entries) store.put({key,value});
      } catch {
        tx.abort();
      }
    });
  }

  set(key:string,value:string) {
    if (this.get(key) === value || (value && !validReadingValue(key,value))) return;
    if (value) this.values.set(key,value);
    else this.values.delete(key);
    if (!this.database || this.temporary()) return;
    try {
      const tx = this.database.transaction(storeName,'readwrite');
      tx.onabort = () => this.temporary.set(true);
      const store = tx.objectStore(storeName);
      if (value) store.put({key,value});
      else store.delete(key);
    } catch {
      this.temporary.set(true);
    }
  }

  markRead(path:string) {
    if (!this.read().has(path)) this.toggleRead(path);
  }

  toggleRead(path:string) {
    const next = new Set(this.read());
    if (next.has(path)) next.delete(path);
    else next.add(path);
    this.read.set(next);
    this.set('gelezen:'+path,next.has(path) ? 'ja' : '');
  }
}
