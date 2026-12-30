import { Btn } from '../ui.jsx';
import { IconPrinter, IconDownload } from '../Icon.jsx';

// "Include photos" tick box for a report's PDF and Excel file. `printer` is usePhotoPrint().
export function PhotoToggle({ printer, className = '' }) {
  const { withPhotos, setWithPhotos, hasPhotos, progress } = printer;
  return (
    <label
      title={hasPhotos ? 'Put each entry’s photos in the PDF and Excel file' : 'No entry in this report has photos'}
      className={`inline-flex items-center gap-2 text-[12.5px] font-semibold text-navy select-none ${
        hasPhotos ? 'cursor-pointer' : 'opacity-50'
      } ${className}`}
    >
      <input
        type="checkbox"
        className="w-4 h-4 accent-gold"
        checked={withPhotos}
        disabled={!hasPhotos || !!progress}
        onChange={(e) => setWithPhotos(e.target.checked)}
      />
      Include photos
    </label>
  );
}

const PhotoProgress = ({ progress }) => <span className="tnum">Photos {progress.done}/{progress.total}</span>;

// The report's PDF button; shows how far the photos have loaded.
export function PdfBtn({ printer, disabled, children = 'PDF', iconSize = 15, ...props }) {
  const { progress, print } = printer;
  return (
    <Btn
      variant="ghost"
      icon={<IconPrinter size={iconSize} />}
      onClick={print}
      loading={progress?.kind === 'pdf'}
      disabled={disabled || !!progress}
      {...props}
    >
      {progress?.kind === 'pdf' ? <PhotoProgress progress={progress} /> : children}
    </Btn>
  );
}

// The report's Excel button, with the same progress display.
export function ExcelBtn({ printer, disabled, iconSize = 15, ...props }) {
  const { progress } = printer;
  return (
    <Btn
      variant="gold"
      icon={<IconDownload size={iconSize} />}
      loading={progress?.kind === 'excel'}
      disabled={disabled || !!progress}
      {...props}
    >
      {progress?.kind === 'excel' ? <PhotoProgress progress={progress} /> : 'Excel'}
    </Btn>
  );
}

// An entry's photos as a full-width row under its own row in a printed table.
export function PhotoRow({ photos, colSpan }) {
  if (!photos.length) return null;
  return (
    <tr className="photo-row">
      <td colSpan={colSpan} className="border border-line px-2 py-1.5">
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <figure key={i} className="m-0 w-[40mm]">
              {p.dataUrl ? (
                <img src={p.dataUrl} alt={p.caption} className="print-photo block w-full h-[30mm] object-contain bg-cream" />
              ) : (
                <div className="h-[30mm] flex items-center justify-center bg-cream text-muted text-[9px]">Photo could not be read</div>
              )}
              {p.caption ? <figcaption className="text-[8.5px] text-muted mt-0.5 break-words">{p.caption}</figcaption> : null}
            </figure>
          ))}
        </div>
      </td>
    </tr>
  );
}
