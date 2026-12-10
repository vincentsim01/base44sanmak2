import { renderToStaticMarkup } from "react-dom/server";
import { formatPrice } from "@/lib/currency";
import { buildMovementPrintData } from "@/pages/movementPrintData";
import logo from "./movement-print-logo.png";

function MovementDocument({ movements, reference, currencyCode, logoUrl }) {
  const { rows, totals, details } = buildMovementPrintData(movements);
  const money = (value) => value == null ? "" : formatPrice(value, currencyCode);

  return (
    <main>
      <header>
        <img className="logo" src={logoUrl} alt="Kaos Kaki SM logo" />
        <div>
          <h1>Stock Movement</h1>
          {reference && <p><strong>Reference:</strong> {reference}</p>}
          {details.dates.length > 0 && <p><strong>Date:</strong> {details.dates.join(", ")}</p>}
          {details.suppliers.length > 0 && <p><strong>Supplier:</strong> {details.suppliers.join(", ")}</p>}
          {details.customers.length > 0 && <p><strong>Customer:</strong> {details.customers.join(", ")}</p>}
        </div>
      </header>
      <table>
        <thead><tr><th>Item</th><th>Movement</th><th className="number">Quantity</th><th className="number">Unit cost</th><th className="number">Total cost</th></tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id || index}>
              <td>
                <div className="item">
                  {row.image && <img className="photo" src={row.image} alt="" />}
                  <div>{row.product}{row.variant && <div>{row.variant}</div>}{row.sku && <div>SKU: {row.sku}</div>}</div>
                </div>
              </td>
              <td>
                {row.type}
                {row.party && <div>{row.partyLabel}: {row.party}</div>}
                {row.destination && <div>Destination: {row.destination}</div>}
                {row.notes && <div>Remarks: {row.notes}</div>}
              </td>
              <td className="number">{row.quantity ?? ""}</td>
              <td className="number">{money(row.price)}</td>
              <td className="number">{money(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        {Object.entries(totals).map(([type, total]) => (
          <p key={type}>
            <strong>{type} priced total:</strong>{" "}
            {total.priced ? money(total.amount) : "Unavailable"}
            {total.missing > 0 && ` (${total.missing} unavailable)`}
          </p>
        ))}
      </div>
      <p className="note">Total cost = displayed unit price × absolute quantity. Missing prices or quantities are not included in totals.</p>
      <div className="print-actions">
        <button type="button" id="print-movement" disabled>Print / Save PDF</button>
        <p id="print-logo-error" role="alert" hidden>Could not load the logo. Close this window and try printing again.</p>
      </div>
    </main>
  );
}

const printStyles = `
  body { margin: 0; color: #172033; font: 14px Arial, sans-serif; }
  main { max-width: 900px; margin: auto; padding: 28px; }
  header { display: flex; align-items: center; gap: 24px; border-bottom: 2px solid #172033; margin-bottom: 24px; padding-bottom: 16px; }
  .logo { width: 140px; height: 140px; object-fit: contain; }
  h1 { margin: 0 0 12px; font-size: 24px; }
  p { margin: 5px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 10px 8px; border-bottom: 1px solid #cbd5e1; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { border-bottom: 2px solid #172033; }
  .number { text-align: right; white-space: nowrap; }
  .item { display: flex; align-items: center; gap: 10px; }
  .photo { width: 48px; height: 48px; object-fit: cover; border: 1px solid #cbd5e1; border-radius: 4px; }
  .totals { text-align: right; margin-top: 20px; }
  .note { margin-top: 22px; color: #475569; font-size: 12px; }
  .print-actions { margin-top: 24px; }
  .print-actions button { padding: 8px 14px; cursor: pointer; }
  #print-logo-error { color: #b91c1c; }
  @media print {
    @page { margin: 15mm; }
    main { padding: 0; max-width: none; }
    .print-actions { display: none; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
  }
`;

export function printMovementDocument(movements, reference, currencyCode) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("The print window was blocked. Allow pop-ups and try again.");

  try {
    const logoUrl = new URL(logo, window.location.href).href;
    const content = renderToStaticMarkup(
      <MovementDocument movements={movements} reference={reference} currencyCode={currencyCode} logoUrl={logoUrl} />
    );
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Stock Movement</title><style>${printStyles}</style></head><body>${content}</body></html>`);
    printWindow.document.close();

    const print = () => {
      try {
        printWindow.focus();
        printWindow.print();
      } catch (error) {
        printWindow.alert(`Could not print movement: ${error.message}`);
      }
    };
    const printButton = printWindow.document.getElementById("print-movement");
    printButton.addEventListener("click", print);
    const image = printWindow.document.querySelector(".logo");
    const logoLoaded = () => {
      printButton.disabled = false;
      print();
    };
    const showLogoError = () => {
      printWindow.document.getElementById("print-logo-error").hidden = false;
    };
    if (image.complete) {
      if (image.naturalWidth) logoLoaded();
      else showLogoError();
    } else {
      image.addEventListener("load", logoLoaded, { once: true });
      image.addEventListener("error", showLogoError, { once: true });
    }
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
