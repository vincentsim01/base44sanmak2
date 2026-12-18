import { jsPDF } from "jspdf";

// Renders each sheet as a simple text table; avoids a table plugin dependency.
export function exportToPdf(title, sheets, fileName) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = margin;

  const ensure = (height) => {
    if (y + height > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(title, margin, y);
  y += 28;

  for (const sheet of sheets) {
    ensure(48);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(sheet.name, margin, y);
    y += 16;

    if (!sheet.rows.length) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text("No data", margin, y);
      y += 22;
      continue;
    }

    const headers = Object.keys(sheet.rows[0]);
    const colWidth = (pageWidth - margin * 2) / headers.length;
    const drawRow = (cells, bold) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(9);
      const lines = cells.map((cell) => doc.splitTextToSize(String(cell ?? ""), colWidth - 6));
      const height = Math.max(...lines.map((l) => l.length)) * 11 + 4;
      ensure(height);
      lines.forEach((cellLines, index) => doc.text(cellLines, margin + index * colWidth, y));
      y += height;
    };

    drawRow(headers, true);
    for (const row of sheet.rows) {
      drawRow(
        headers.map((h) => (typeof row[h] === "number" ? Math.round(row[h] * 100) / 100 : row[h])),
        false
      );
    }
    y += 14;
  }

  doc.save(fileName);
}
