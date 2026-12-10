import { escapeXml, type ExportInput } from "./model";

/** Typography matching the editor (Arial 11pt, Docs-like heading sizes). Shared with EPUB. */
export const DOCUMENT_CSS = `
body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.15;color:#000}
p{margin:0 0 .6em}
h1,h2,h3,h4,h5,h6{font-weight:400;margin:1em 0 .4em;line-height:1.2}
h1{font-size:20pt}h2{font-size:16pt}h3{font-size:14pt;color:#434343}h4{font-size:12pt;color:#666}
h5{font-size:11pt;color:#666}h6{font-size:11pt;color:#666;font-style:italic}
p[data-doc-style="title"]{font-size:26pt;margin-bottom:.2em}
p[data-doc-style="subtitle"]{font-size:15pt;color:#666;margin-bottom:1em}
ul,ol{padding-left:1.75em;margin:0 0 .6em}li>p{margin:0}
ul[data-type="taskList"]{list-style:none;padding-left:.25em}
ul[data-type="taskList"] li{display:flex;gap:.5em}
ul[data-type="taskList"] li[data-checked="true"]>div{text-decoration:line-through;color:#888}
a{color:#1a73e8}
table{border-collapse:collapse;width:100%;margin:.5em 0 .8em}
td,th{border:1px solid #9e9e9e;padding:4px 8px;vertical-align:top}
th{background:#f3f3f3;text-align:left}td>p,th>p{margin:0}
img{max-width:100%;height:auto}
blockquote{border-left:3px solid #ddd;margin-left:0;padding-left:1em;color:#555}
pre{background:#f1f1f1;padding:.75em 1em;border-radius:6px;overflow-x:auto}
code{font-family:"Courier New",monospace}
hr{border:none;border-top:1px solid #bdbdbd}
.page-break{break-after:page;page-break-after:always;height:0}
`;

/** A standalone web page; prints with the document's page size, margins, header and footer. */
export async function toHtml(input: ExportInput): Promise<string> {
  const { settings, html } = input;
  const m = settings.margins;
  const header = settings.differentFirstPage && html.headerFirst ? html.headerFirst : html.header;
  const footer = settings.differentFirstPage && html.footerFirst ? html.footerFirst : html.footer;
  const background = settings.pageColor.toLowerCase() !== "#ffffff" ? `background:${settings.pageColor};` : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(input.title)}</title>
<style>
${DOCUMENT_CSS}
body{max-width:${(settings.orientation === "landscape" ? 11 : 8.5) - m.left - m.right}in;margin:2rem auto;padding:0 1rem;${background}}
.doc-header{border-bottom:1px solid #eee;margin-bottom:1.5em;padding-bottom:.5em;color:#555}
.doc-footer{border-top:1px solid #eee;margin-top:1.5em;padding-top:.5em;color:#555}
@page{size:letter ${settings.orientation};margin:${m.top}in ${m.right}in ${m.bottom}in ${m.left}in}
@media print{body{max-width:none;margin:0;padding:0}}
</style>
</head>
<body>
${header ? `<header class="doc-header">${header}</header>\n` : ""}<main>
${html.body}
</main>
${footer ? `<footer class="doc-footer">${footer}</footer>\n` : ""}</body>
</html>
`;
}
