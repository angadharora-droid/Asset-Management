import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getAssetPhotos } from '../api/assetApi.js';
import { resizeDataUrl } from '../utils/image.js';
import { useToast } from '../context/ToastContext.jsx';

// One request carries at most this many entries / photos, so a response stays
// a few MB even though the stored photos are inline base64.
const BATCH_ENTRIES = 20;
const BATCH_PHOTOS = 20;

// Photos print about 4 cm wide, so a small copy is sharp enough and keeps a
// report covering hundreds of entries printable.
const THUMB_W = 360;
const THUMB_QUALITY = 0.7;

// updatedAt is part of the key: an edited entry is fetched again.
const keyOf = (e) => `${e.code}|${e.updatedAt || ''}`;

function nextBatch(entries) {
  const batch = [];
  let photos = 0;
  for (const e of entries) {
    if (batch.length && (batch.length >= BATCH_ENTRIES || photos + e.photoCount > BATCH_PHOTOS)) break;
    batch.push(e);
    photos += e.photoCount;
  }
  return batch;
}

async function toThumb({ dataUrl, caption }) {
  try {
    return { caption: caption || '', dataUrl: await resizeDataUrl(dataUrl, THUMB_W, THUMB_QUALITY) };
  } catch {
    return { caption: caption || '', dataUrl: null }; // unreadable: the report says so
  }
}

// Printing and Excel export for a report, optionally with each entry's photos.
// The register list has no photo data (only photoCount), so the photos are
// fetched when the user prints or exports, and kept while the report is open.
export function usePhotoPrint(entries) {
  const showToast = useToast();
  const [withPhotos, setWithPhotos] = useState(false);
  const [photos, setPhotos] = useState(() => new Map());
  const [progress, setProgress] = useState(null); // { kind: 'pdf' | 'excel', done, total } while busy
  const cache = useRef(new Map());
  const alive = useRef(true);
  const latest = useRef(entries);
  latest.current = entries;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Fetch whatever photos are not cached yet. `getEntries` is read again on
  // every round, so a list that changes meanwhile is still covered in full.
  // Resolves to false if the report was closed while loading.
  async function loadPhotos(kind, getEntries) {
    for (;;) {
      const wanted = getEntries().filter((e) => e.photoCount > 0);
      const missing = wanted.filter((e) => !cache.current.has(keyOf(e)));
      setProgress({ kind, done: wanted.length - missing.length, total: wanted.length });
      if (!missing.length) return true;

      const batch = nextBatch(missing);
      const found = await getAssetPhotos(batch.map((e) => e.code));
      const byCode = new Map(found.map((a) => [a.code, a.photos || []]));
      for (const e of batch) {
        const list = (byCode.get(e.code) || []).filter((p) => p?.dataUrl);
        cache.current.set(keyOf(e), await Promise.all(list.map(toThumb)));
      }
      if (!alive.current) return false;
    }
  }

  async function print() {
    if (!withPhotos) return window.print();
    try {
      // A search or a background refresh can change what the report shows while
      // the photos load, so follow the latest entries.
      if (!(await loadPhotos('pdf', () => latest.current))) return;

      // Put the photos on the print surface and let them decode first,
      // otherwise the browser prints empty boxes.
      flushSync(() => setPhotos(new Map(cache.current)));
      const images = [...document.querySelectorAll('img.print-photo')];
      await Promise.all(images.map((img) => img.decode().catch(() => {})));
      if (!alive.current) return;
      flushSync(() => setProgress(null));
      window.print();
    } catch (err) {
      if (alive.current) showToast(err.message || 'Could not load the photos', 'error');
    } finally {
      if (alive.current) setProgress(null);
    }
  }

  // Run an Excel export covering `list`. `build` gets a function returning an
  // entry's photos, or null when the export is to go without them.
  async function exportExcel(list, build) {
    try {
      if (!withPhotos) return await build(null);
      if (!(await loadPhotos('excel', () => list))) return;
      await build((e) => cache.current.get(keyOf(e)) || []);
    } catch (err) {
      if (alive.current) showToast(err.message || 'Could not create the Excel file', 'error');
    } finally {
      if (alive.current) setProgress(null);
    }
  }

  return {
    withPhotos,
    setWithPhotos,
    hasPhotos: entries.some((e) => e.photoCount > 0),
    progress,
    print,
    exportExcel,
    photosFor: (e) => (withPhotos && photos.get(keyOf(e))) || [],
  };
}
