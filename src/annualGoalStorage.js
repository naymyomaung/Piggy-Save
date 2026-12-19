const DATABASE_NAME = "piggy-save-annual-goal";
const DATABASE_VERSION = 1;
const STORE_NAME = "annual-goals";
const GOAL_KEY = "active-goal";
const MAX_GOAL_AMOUNT = 1_000_000_000;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function openDatabase() {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.reject(new Error("IndexedDB is not available."));
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();

      if (settled) {
        database.close();
        return;
      }

      settled = true;
      resolve(database);
    };

    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Could not open IndexedDB."));
    };

    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("IndexedDB is blocked by another open tab."));
    };
  });
}

function transact(mode, operation) {
  return openDatabase().then(
    (database) =>
      new Promise((resolve, reject) => {
        let transaction;
        let result;
        let settled = false;

        const fail = (error) => {
          if (settled) return;
          settled = true;
          database.close();
          reject(error);
        };

        try {
          transaction = database.transaction(STORE_NAME, mode);
          transaction.oncomplete = () => {
            if (settled) return;
            settled = true;
            database.close();
            resolve(result);
          };
          transaction.onerror = () =>
            fail(transaction.error ?? new Error("IndexedDB transaction failed."));
          transaction.onabort = () =>
            fail(transaction.error ?? new Error("IndexedDB transaction was aborted."));

          const request = operation(transaction.objectStore(STORE_NAME));
          if (request) {
            request.onsuccess = () => {
              result = request.result;
            };
          }
        } catch (error) {
          if (transaction) transaction.abort();
          fail(error);
        }
      }),
  );
}

export function isAnnualGoalRecord(record) {
  return (
    record &&
    typeof record === "object" &&
    typeof record.title === "string" &&
    record.title.trim().length > 0 &&
    record.title.length <= 60 &&
    typeof record.description === "string" &&
    record.description.length <= 500 &&
    (record.target === null ||
      (Number.isSafeInteger(record.target) &&
        record.target > 0 &&
        record.target <= MAX_GOAL_AMOUNT)) &&
    Number.isInteger(record.startYear) &&
    Number.isInteger(record.startMonth) &&
    record.startMonth >= 0 &&
    record.startMonth <= 11 &&
    Array.isArray(record.monthlyAmounts) &&
    record.monthlyAmounts.length === 12 &&
    record.monthlyAmounts.every(
      (amount) =>
        Number.isSafeInteger(amount) &&
        amount >= 0 &&
        amount <= MAX_GOAL_AMOUNT,
    ) &&
    (record.image === null ||
      (typeof Blob !== "undefined" &&
        record.image instanceof Blob &&
        record.image.size <= MAX_IMAGE_SIZE))
  );
}

export async function loadAnnualGoal() {
  const record = await transact("readonly", (store) => store.get(GOAL_KEY));
  if (record === undefined || record === null) return null;
  if (!isAnnualGoalRecord(record)) {
    throw new Error("The saved 12-month goal data is invalid.");
  }
  return record;
}

export function saveAnnualGoal(goal) {
  return transact("readwrite", (store) => store.put(goal, GOAL_KEY));
}

export function deleteAnnualGoal() {
  return transact("readwrite", (store) => store.delete(GOAL_KEY));
}
