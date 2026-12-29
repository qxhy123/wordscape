export interface Take {
  book: number;
  lesson: string;
  sid: string;
  blob: Blob;
  duration: number;
  at: number;
}

const DB_NAME = "wordscape-shadow";
const DB_VERSION = 1;
const STORE = "takes";

let dbPromise: Promise<IDBDatabase> | null = null;

function fail(action: string, cause: unknown): Error {
  return new Error(`${action}，请检查浏览器存储空间或隐私设置`, { cause });
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let factory: IDBFactory | undefined;
    try {
      factory = typeof indexedDB === "undefined" ? undefined : indexedDB;
    } catch (err) {
      reject(fail("无法访问本地录音存储", err));
      return;
    }
    if (!factory) {
      reject(new Error("当前环境不支持本地录音存储（IndexedDB 不可用），录音无法保留"));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(fail("无法打开本地录音数据库", err));
      return;
    }
    let blocked = false;
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: ["book", "lesson", "sid"] });
      }
    };
    req.onblocked = () => {
      blocked = true;
      reject(new Error("本地录音数据库被其他页面占用，请关闭其他标签页后重试"));
    };
    req.onerror = () => {
      reject(fail("无法打开本地录音数据库", req.error));
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) {
        db.close();
        return;
      }
      const reset = () => {
        if (dbPromise === promise) dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        reset();
      };
      db.onclose = reset;
      resolve(db);
    };
  });
  dbPromise = promise;
  promise.catch(() => {
    if (dbPromise === promise) dbPromise = null;
  });
  return promise;
}

function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: string,
  body: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE, mode);
    } catch (err) {
      reject(fail(action, err));
      return;
    }
    let result: T | undefined;
    let settled = false;
    const abort = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(fail(action, err));
    };
    tx.oncomplete = () => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    tx.onerror = () => abort(tx.error);
    tx.onabort = () => abort(tx.error);
    try {
      const req = body(tx.objectStore(STORE));
      if (req) {
        req.onsuccess = () => {
          result = req.result;
        };
        req.onerror = () => abort(req.error);
      }
    } catch (err) {
      abort(err);
      try {
        tx.abort();
      } catch {
        // 事务可能已经结束
      }
    }
  });
}

export async function saveTake(t: Take): Promise<void> {
  const db = await openDb();
  await transact<void>(db, "readwrite", "保存录音失败", (store) => {
    store.put({
      book: t.book,
      lesson: t.lesson,
      sid: t.sid,
      blob: t.blob,
      duration: t.duration,
      at: t.at,
    });
  });
}

export async function listTakes(book: number, lesson: string): Promise<Take[]> {
  const db = await openDb();
  const rows = await transact<Take[]>(db, "readonly", "读取录音失败", (store) =>
    store.getAll(IDBKeyRange.bound([book, lesson], [book, lesson, []]))
  );
  return rows ?? [];
}

export async function deleteTake(book: number, lesson: string, sid: string): Promise<void> {
  const db = await openDb();
  await transact<void>(db, "readwrite", "删除录音失败", (store) => {
    store.delete([book, lesson, sid]);
  });
}
