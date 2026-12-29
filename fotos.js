// Fotos dos recibos no IndexedDB: muito mais espaço que o localStorage.
const DB = 'mega-virada-fotos';
const STORE = 'fotos';
let opening = null;

function open() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        const reset = () => { opening = null; };
        db.onclose = reset; // o iOS pode encerrar a conexão com o app em segundo plano
        db.onversionchange = () => { db.close(); reset(); };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('banco de fotos ocupado'));
    });
    opening.catch(() => { opening = null; });
  }
  return opening;
}

// Só resolve quando a transação termina, isto é, quando está gravado de fato.
async function run(mode, action, retry = true) {
  const db = await open();
  let tx;
  try {
    tx = db.transaction(STORE, mode);
  } catch (e) {
    opening = null;
    if (retry) return run(mode, action, false);
    throw e;
  }
  return new Promise((resolve, reject) => {
    const req = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('falha ao gravar foto'));
  });
}

export const putPhoto = (id, dataUrl) => run('readwrite', s => s.put(dataUrl, id));
export const getPhoto = id => run('readonly', s => s.get(id));
export const listPhotoIds = () => run('readonly', s => s.getAllKeys());
export const deletePhotos = ids => run('readwrite', s => { ids.forEach(id => s.delete(id)); });
