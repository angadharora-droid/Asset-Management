// Client-side image compression — resizes to a max width and re-encodes as
// JPEG so photos stay small enough to store inline (base64) in the database.
// Ported from the original artifact.
export function compressImage(file, maxW = 900, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resizeDataUrl(e.target.result, maxW, quality).then(resolve, reject);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// The same resize for an image that is already a data URL (a stored photo).
export function resizeDataUrl(dataUrl, maxW, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxW) {
        h = Math.round(h * (maxW / w));
        w = maxW;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}
