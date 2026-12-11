import { renderToStaticMarkup } from "react-dom/server";

/**
 * @typedef {object} PosSale
 * @property {string} receipt_number
 * @property {string} payment_method
 * @property {string | null} customer_name
 * @property {Array<{product_name: string, color: string | null, sku: string | null, quantity: number, unit_price: number, subtotal: number}>} items
 * @property {number} subtotal
 * @property {number} discount
 * @property {number} total
 * @property {number} amount_paid
 * @property {number} change_amount
 */

export const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export function validateReceipt(sale) {
  const amounts = ["subtotal", "discount", "total", "amount_paid", "change_amount"];
  if (!sale || typeof sale.receipt_number !== "string" || !sale.receipt_number ||
      typeof sale.payment_method !== "string" || !sale.payment_method ||
      !Array.isArray(sale.items) || !sale.items.length ||
      amounts.some((field) => typeof sale[field] !== "number" || !Number.isFinite(sale[field])) ||
      sale.items.some((item) => !item || typeof item.product_name !== "string" ||
        !Number.isInteger(item.quantity) || item.quantity <= 0 ||
        typeof item.unit_price !== "number" || !Number.isFinite(item.unit_price) ||
        typeof item.subtotal !== "number" || !Number.isFinite(item.subtotal))) {
    throw new Error("The server did not return complete receipt details.");
  }
}

function ReceiptDocument({ sale, showCustomer }) {
  return (
    <main>
      <h1>Sales Receipt</h1>
      <p><strong>Receipt:</strong> {sale.receipt_number}</p>
      {showCustomer && sale.customer_name && <p><strong>Customer:</strong> {sale.customer_name}</p>}
      <table>
        <thead><tr><th>Item</th><th className="number">Qty</th><th className="number">Price</th><th className="number">Total</th></tr></thead>
        <tbody>
          {sale.items.map((item, index) => (
            <tr key={index}>
              <td>{item.product_name}{item.color && <div>{item.color}</div>}{item.sku && <div>SKU: {item.sku}</div>}</td>
              <td className="number">{item.quantity}</td>
              <td className="number">{formatRupiah(item.unit_price)}</td>
              <td className="number">{formatRupiah(item.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <p><span>Subtotal</span><span>{formatRupiah(sale.subtotal)}</span></p>
        <p><span>Discount</span><span>{formatRupiah(sale.discount)}</span></p>
        <p><strong>Total</strong><strong>{formatRupiah(sale.total)}</strong></p>
        <p><span>Payment method</span><span>{sale.payment_method}</span></p>
        <p><span>Amount received</span><span>{formatRupiah(sale.amount_paid)}</span></p>
        <p><span>Change</span><span>{formatRupiah(sale.change_amount)}</span></p>
      </div>
      <button type="button" id="print-receipt">Print / Save PDF</button>
    </main>
  );
}

const styles = `
  body { margin: 0; color: #172033; font: 14px Arial, sans-serif; }
  main { max-width: 700px; margin: auto; padding: 24px; }
  h1 { font-size: 22px; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th, td { padding: 8px 4px; border-bottom: 1px solid #ccc; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  .number { text-align: right; white-space: nowrap; }
  .totals { margin: 16px 0; }
  .totals p { display: flex; justify-content: space-between; gap: 16px; }
  button { padding: 8px 14px; cursor: pointer; }
  @media print {
    @page { margin: 10mm; }
    main { padding: 0; }
    button { display: none; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
  }
`;

export function printPosReceipt(sale, showCustomer) {
  validateReceipt(sale);
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("The print window was blocked. Allow pop-ups and try again.");
  try {
    const content = renderToStaticMarkup(<ReceiptDocument sale={sale} showCustomer={showCustomer} />);
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Sales Receipt</title><style>${styles}</style></head><body>${content}</body></html>`);
    printWindow.document.close();
    const print = () => {
      try {
        printWindow.focus();
        printWindow.print();
      } catch (error) {
        printWindow.alert(`Could not print receipt: ${error.message}`);
      }
    };
    printWindow.document.getElementById("print-receipt").addEventListener("click", print);
    print();
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
