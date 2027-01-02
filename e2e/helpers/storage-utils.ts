import type { Page } from '@playwright/test';

export async function readCart(page: Page): Promise<unknown[]> {
  return page.evaluate(() => {
    try {
      const raw = window.localStorage.getItem('hbl_v3_cart');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
}

export async function clearCartStorage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    window.localStorage.removeItem('hbl_v3_cart');
    window.sessionStorage.removeItem('hbl_cart_sess_key');
    await new Promise<void>((resolve) => {
      try {
        const req = window.indexedDB.deleteDatabase('hbl_cart_photos_v1');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  });
}

export async function countIndexedDbPhotos(page: Page): Promise<number> {
  return page.evaluate(async () => {
    return new Promise<number>((resolve) => {
      try {
        const req = window.indexedDB.open('hbl_cart_photos_v1');
        req.onerror = () => resolve(0);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('files')) {
            db.close();
            resolve(0);
            return;
          }
          const tx = db.transaction('files', 'readonly');
          const store = tx.objectStore('files');
          const countReq = store.count();
          countReq.onsuccess = () => {
            const n = countReq.result || 0;
            db.close();
            resolve(n);
          };
          countReq.onerror = () => {
            db.close();
            resolve(0);
          };
        };
      } catch {
        resolve(0);
      }
    });
  });
}
