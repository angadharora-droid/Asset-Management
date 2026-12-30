// Excel export with embedded pictures. Loaded only when a report is exported
// with photos, so the larger library never slows down the rest of the app.
import ExcelJS from 'exceljs';

const PHOTO_H = 90; // px on the sheet
const PHOTO_MAX_W = 134;
const PAD = 4;
const EMU = 9525; // Excel drawing units per px
const PHOTO_COL_WIDTH = 20; // characters, about 145 px
// Points: the picture plus two caption lines, with room to spare because Excel
// draws rows about 20% shorter on a PC whose display is scaled to 125%.
const PHOTO_ROW_HEIGHT = 116;

function imageSize(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.width, height: img.height });
    img.onerror = () => reject(new Error('A photo could not be read'));
    img.src = dataUrl;
  });
}

// One column per photo, to the right of the row's own data, so the sheet still
// has one row per entry. The caption sits in the cell, below the picture.
async function addPhotos(wb, ws, photos, firstCol) {
  const columns = Math.max(0, ...photos.map((list) => list.length));
  for (let c = 0; c < columns; c++) {
    ws.getCell(1, firstCol + c).value = `Photo ${c + 1}`;
    ws.getColumn(firstCol + c).width = PHOTO_COL_WIDTH;
  }

  for (const [i, list] of photos.entries()) {
    if (!list.length) continue;
    const rowNo = i + 2; // row 1 is the header
    ws.getRow(rowNo).height = PHOTO_ROW_HEIGHT;
    for (const [c, photo] of list.entries()) {
      const cell = ws.getCell(rowNo, firstCol + c);
      cell.value = photo.dataUrl ? photo.caption || null : 'Photo could not be read';
      cell.font = { size: 8 };
      cell.alignment = { vertical: 'bottom', wrapText: true };
      if (!photo.dataUrl) continue;

      const { width, height } = await imageSize(photo.dataUrl);
      const scale = Math.min(PHOTO_H / height, PHOTO_MAX_W / width);
      ws.addImage(wb.addImage({ base64: photo.dataUrl, extension: 'jpeg' }), {
        tl: {
          nativeCol: firstCol + c - 1,
          nativeColOff: PAD * EMU,
          nativeRow: rowNo - 1,
          nativeRowOff: PAD * EMU,
        },
        ext: { width: Math.round(width * scale), height: Math.round(height * scale) },
        editAs: 'oneCell',
      });
    }
  }
}

export async function writePhotoWorkbook(fileName, sheets) {
  const wb = new ExcelJS.Workbook();
  for (const { name, rows, photos } of sheets) {
    if (!rows?.length) continue;
    const ws = wb.addWorksheet(name);
    const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    ws.addRow(headers);
    for (const r of rows) ws.addRow(headers.map((h) => (r[h] === '' ? null : r[h])));
    if (photos) await addPhotos(wb, ws, photos, headers.length + 1);
  }

  const data = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
