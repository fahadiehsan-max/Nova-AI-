const PDFDocument = require('pdfkit');
const { Document, Paragraph, HeadingLevel, Packer } = require('docx');
const pptxgen = require('pptxgenjs');
const ExcelJS = require('exceljs');

async function createFile(type, title, content) {
  const safeTitle = (title || 'Nova AI Document')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .slice(0, 70) || 'Nova AI Document';

  if (type === 'pdf') {
    return new Promise((resolve, reject) => {
      const pdf = new PDFDocument({ margin: 50 });
      const chunks = [];
      pdf.on('data', chunk => chunks.push(chunk));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      pdf.fontSize(20).text(safeTitle, { underline: true });
      pdf.moveDown();
      pdf.fontSize(12).text(content);
      pdf.end();
    });
  }

  if (type === 'word') {
    const paragraphs = content.split('\n').map(line =>
      new Paragraph({
        text: line,
        heading: /^#{1,2}\s/.test(line)
          ? HeadingLevel.HEADING_1
          : HeadingLevel.PARAGRAPH
      })
    );

    const doc = new Document({
      sections: [{ children: [
        new Paragraph({ text: safeTitle, heading: HeadingLevel.TITLE }),
        ...paragraphs
      ]}]
    });

    return Packer.toBuffer(doc);
  }

  if (type === 'ppt') {
    const pptx = new pptxgen();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = 'Nova AI';

    const sections = content.split(/\n(?=#{1,2}\s)/);
    for (const section of sections) {
      const lines = section.trim().split('\n');
      const slide = pptx.addSlide();
      slide.addText(
        (lines[0] || safeTitle).replace(/^#{1,2}\s/, ''),
        { x: 0.6, y: 0.4, w: 12, h: 0.8, fontSize: 26, bold: true }
      );
      slide.addText(lines.slice(1).join('\n') || section, {
        x: 0.8, y: 1.5, w: 11.5, h: 5,
        fontSize: 18, breakLine: false, valign: 'top'
      });
    }

    return pptx.write({ outputType: 'nodebuffer' });
  }

  if (type === 'excel') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Nova AI');

    const rows = content.split('\n').filter(Boolean);
    rows.forEach(line => {
      sheet.addRow(line.split('|').map(cell => cell.trim()));
    });

    sheet.columns.forEach(column => {
      column.width = 22;
    });

    return workbook.xlsx.writeBuffer();
  }

  throw new Error('Unsupported file type');
}

module.exports = { createFile };
