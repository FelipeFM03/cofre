const DATABASE_NAME = "cofre";
const DATABASE_VERSION = 1;
const STORE_NAME = "s";
const STATE_KEY = "state";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("O banco local está bloqueado por outra conexão."));
  });
}

export async function loadState() {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    let state = null;
    let transaction;

    try {
      transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(STATE_KEY);
      request.onsuccess = () => {
        state = request.result || null;
      };
    } catch (error) {
      database.close();
      reject(error);
      return;
    }

    transaction.oncomplete = () => {
      database.close();
      resolve(state);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Falha ao ler o banco local."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("A leitura do banco local foi cancelada."));
    };
  });
}

export async function saveState(state) {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    let transaction;

    try {
      transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(state, STATE_KEY);
    } catch (error) {
      database.close();
      reject(error);
      return;
    }

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error("Falha ao salvar no banco local."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error("A gravação no banco local foi cancelada."));
    };
  });
}
