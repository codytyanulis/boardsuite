// Note 289 (web): Training meeting slide (.pptx), same layout as StandsBoard Documents → Export.
// Rows come from the app (WebDash-SB.json `slide`, SB 2.0.20); templates copied from TrainingSlide289.swift.
// Own stored zip (no import from xlsx.js, so an old cached xlsx.js can't break the page).
const te = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nameB = te.encode(name), data = te.encode(text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nameB.length, true);
    parts.push(new Uint8Array(h.buffer), nameB, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nameB.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((n, x) => n + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of all) { out.set(x, o); o += x.length; }
  return out;
}

const T = {
"ct": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/ppt/presentation.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml\"/><Override PartName=\"/ppt/slideMasters/slideMaster1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml\"/><Override PartName=\"/ppt/slideLayouts/slideLayout1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml\"/><Override PartName=\"/ppt/theme/theme1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.theme+xml\"/>{SLIDES}</Types>",
"slidect": "<Override PartName=\"/ppt/slides/slide{N}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.presentationml.slide+xml\"/>",
"rels": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"ppt/presentation.xml\"/></Relationships>",
"pres": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><p:presentation xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:sldMasterIdLst><p:sldMasterId id=\"2147483648\" r:id=\"rId1\"/></p:sldMasterIdLst><p:sldIdLst>{IDS}</p:sldIdLst><p:sldSz cx=\"12192000\" cy=\"6858000\"/><p:notesSz cx=\"6858000\" cy=\"9144000\"/></p:presentation>",
"sldid": "<p:sldId id=\"{ID}\" r:id=\"rId{R}\"/>",
"presrels": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster\" Target=\"slideMasters/slideMaster1.xml\"/><Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme\" Target=\"theme/theme1.xml\"/>{SLIDES}</Relationships>",
"presrelslide": "<Relationship Id=\"rId{R}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide\" Target=\"slides/slide{N}.xml\"/>",
"master": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><p:sldMaster xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1=\"lt1\" tx1=\"dk1\" bg2=\"lt2\" tx2=\"dk2\" accent1=\"accent1\" accent2=\"accent2\" accent3=\"accent3\" accent4=\"accent4\" accent5=\"accent5\" accent6=\"accent6\" hlink=\"hlink\" folHlink=\"folHlink\"/><p:sldLayoutIdLst><p:sldLayoutId id=\"2147483649\" r:id=\"rId1\"/></p:sldLayoutIdLst></p:sldMaster>",
"masterrels": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout\" Target=\"../slideLayouts/slideLayout1.xml\"/><Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme\" Target=\"../theme/theme1.xml\"/></Relationships>",
"layout": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><p:sldLayout xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\" type=\"blank\"><p:cSld name=\"Blank\"><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>",
"layoutrels": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster\" Target=\"../slideMasters/slideMaster1.xml\"/></Relationships>",
"theme": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><a:theme xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" name=\"StandsBoard\"><a:themeElements><a:clrScheme name=\"SB\"><a:dk1><a:srgbClr val=\"1F2328\"/></a:dk1><a:lt1><a:srgbClr val=\"FFFFFF\"/></a:lt1><a:dk2><a:srgbClr val=\"3B4232\"/></a:dk2><a:lt2><a:srgbClr val=\"EEEDE6\"/></a:lt2><a:accent1><a:srgbClr val=\"5B6B3A\"/></a:accent1><a:accent2><a:srgbClr val=\"B08D57\"/></a:accent2><a:accent3><a:srgbClr val=\"6BA1DB\"/></a:accent3><a:accent4><a:srgbClr val=\"C0392B\"/></a:accent4><a:accent5><a:srgbClr val=\"D9A441\"/></a:accent5><a:accent6><a:srgbClr val=\"8CB354\"/></a:accent6><a:hlink><a:srgbClr val=\"0563C1\"/></a:hlink><a:folHlink><a:srgbClr val=\"954F72\"/></a:folHlink></a:clrScheme><a:fontScheme name=\"SB\"><a:majorFont><a:latin typeface=\"Arial\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/></a:majorFont><a:minorFont><a:latin typeface=\"Arial\"/><a:ea typeface=\"\"/><a:cs typeface=\"\"/></a:minorFont></a:fontScheme><a:fmtScheme name=\"SB\"><a:fillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w=\"6350\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:ln><a:ln w=\"12700\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:ln><a:ln w=\"19050\"><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill><a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>",
"sliderels": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout\" Target=\"../slideLayouts/slideLayout1.xml\"/></Relationships>",
"slide": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><p:sld xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>{BODY}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>",
"textbox": "<p:sp><p:nvSpPr><p:cNvPr id=\"{ID}\" name=\"Text {ID}\"/><p:cNvSpPr txBox=\"1\"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x=\"{X}\" y=\"{Y}\"/><a:ext cx=\"{W}\" cy=\"{H}\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap=\"square\" lIns=\"0\" tIns=\"0\" rIns=\"0\" bIns=\"0\" anchor=\"t\"/><a:lstStyle/><a:p><a:r><a:rPr lang=\"en-US\" sz=\"{SZ}\" b=\"{B}\"><a:solidFill><a:srgbClr val=\"{C}\"/></a:solidFill><a:latin typeface=\"Arial\"/></a:rPr><a:t>{T}</a:t></a:r></a:p></p:txBody></p:sp>",
"table": "<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id=\"{ID}\" name=\"Table {ID}\"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp=\"1\"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x=\"{X}\" y=\"{Y}\"/><a:ext cx=\"{W}\" cy=\"{H}\"/></p:xfrm><a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/table\"><a:tbl><a:tblPr firstRow=\"1\"/><a:tblGrid>{GRID}</a:tblGrid>{ROWS}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>",
"gridcol": "<a:gridCol w=\"{W}\"/>",
"row": "<a:tr h=\"{H}\">{CELLS}</a:tr>",
"cell": "<a:tc{SPAN}><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang=\"en-US\" sz=\"{SZ}\" b=\"{B}\"><a:solidFill><a:srgbClr val=\"{C}\"/></a:solidFill><a:latin typeface=\"Arial\"/></a:rPr><a:t>{T}</a:t></a:r></a:p></a:txBody><a:tcPr marL=\"91440\" marR=\"91440\" marT=\"45720\" marB=\"45720\" anchor=\"ctr\"><a:lnL w=\"0\"><a:noFill/></a:lnL><a:lnR w=\"0\"><a:noFill/></a:lnR><a:lnT w=\"0\"><a:noFill/></a:lnT><a:lnB w=\"6350\"><a:solidFill><a:srgbClr val=\"D0D0C8\"/></a:solidFill></a:lnB><a:solidFill><a:srgbClr val=\"{FILL}\"/></a:solidFill></a:tcPr></a:tc>",
"merged": "<a:tc hMerge=\"1\"><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang=\"en-US\"/></a:p></a:txBody><a:tcPr/></a:tc>"
};

function fill(t, v) { let s = t; for (const k of Object.keys(v)) s = s.split('{' + k + '}').join(v[k]); return s; }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function cell(text, size, bold, color, bg, span = 1) {
  return fill(T.cell, { SPAN: span > 1 ? ` gridSpan="${span}"` : '', SZ: String(size), B: bold ? '1' : '0', C: color, T: esc(text), FILL: bg });
}

function slideXML(title, subtitle, rows) {
  const cols = [4100000, 3600000, 3577600];
  const headH = 370840, rowH = 338328;
  let body = fill(T.textbox, { ID: '2', X: '457200', Y: '320040', W: '11277600', H: '548640', SZ: '2800', B: '1', C: '1F2328', T: esc(title) });
  body += fill(T.textbox, { ID: '3', X: '457200', Y: '868680', W: '11277600', H: '320040', SZ: '1400', B: '0', C: '6B6B60', T: esc(subtitle) });
  let trs = fill(T.row, { H: String(headH), CELLS: ['Name', 'Status', 'Key date'].map((t) => cell(t, 1300, true, 'FFFFFF', '3B4232')).join('') });
  for (const r of rows) {
    if (r.b) {
      trs += fill(T.row, { H: String(rowH), CELLS: cell(r.b.toUpperCase(), 1200, true, '3B4232', 'E4E2D6', 3) + T.merged + T.merged });
    } else {
      const kc = r.r ? 'C0392B' : '1F2328';
      trs += fill(T.row, { H: String(rowH), CELLS: cell(r.n, 1200, true, '1F2328', 'FFFFFF') + cell(r.s, 1200, false, '1F2328', 'FFFFFF') + cell(r.k, 1200, !!r.r, kc, 'FFFFFF') });
    }
  }
  if (!rows.length) trs += fill(T.row, { H: String(rowH), CELLS: cell('Nobody in progression or in an APART window this month.', 1200, false, '6B6B60', 'FFFFFF', 3) + T.merged + T.merged });
  const total = cols.reduce((a, b) => a + b, 0);
  const height = headH + rowH * Math.max(1, rows.length);
  body += fill(T.table, { ID: '4', X: '457200', Y: '1371600', W: String(total), H: String(height), GRID: cols.map((w) => fill(T.gridcol, { W: String(w) })).join(''), ROWS: trs });
  return fill(T.slide, { BODY: body });
}

export async function slidePPTX(title, subtitle, rows, perSlide = 13) {
  const pages = [];
  let cur = [];
  let lastBand = '';
  for (const r of rows) {
    if (r.b) lastBand = r.b;
    if (cur.length >= perSlide) {
      pages.push(cur);
      cur = [];
      if (!r.b && lastBand) cur.push({ b: lastBand + ' (cont.)' });
    }
    cur.push(r);
  }
  pages.push(cur);
  const slides = pages.map((pg, i) => slideXML(pages.length === 1 ? title : `${title} (${i + 1}/${pages.length})`, subtitle, pg));
  const n = slides.map((_, i) => i + 1);
  const files = [
    ['[Content_Types].xml', fill(T.ct, { SLIDES: n.map((k) => fill(T.slidect, { N: String(k) })).join('') })],
    ['_rels/.rels', T.rels],
    ['ppt/presentation.xml', fill(T.pres, { IDS: n.map((k) => fill(T.sldid, { ID: String(255 + k), R: String(k + 2) })).join('') })],
    ['ppt/_rels/presentation.xml.rels', fill(T.presrels, { SLIDES: n.map((k) => fill(T.presrelslide, { R: String(k + 2), N: String(k) })).join('') })],
    ['ppt/slideMasters/slideMaster1.xml', T.master],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', T.masterrels],
    ['ppt/slideLayouts/slideLayout1.xml', T.layout],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', T.layoutrels],
    ['ppt/theme/theme1.xml', T.theme],
  ];
  slides.forEach((s, i) => { files.push([`ppt/slides/slide${i + 1}.xml`, s]); files.push([`ppt/slides/_rels/slide${i + 1}.xml.rels`, T.sliderels]); });
  return zip(files);
}
