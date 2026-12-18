// Static stylesheet shared by report.html and coverage.html: the paper /
// technical drawing look (approved mock-up of 17-12-2026), reduced to one
// page. No data from the report is ever placed here, and nothing is loaded
// from the network: system fonts only, inline SVG, no script.

// The official "Relevo" mark, inline so the pages stay self-contained.
export const LOGO_MARK =
  '<svg class="logo" viewBox="0 0 16 16" width="30" height="30" aria-hidden="true" focusable="false"><path fill="#352219" d="M1 5.5 9 1V5L5 7.25V15L1 12.75Z M6 8 14 3.5V7.5L10 9.75V15L6 12.75Z"/><path fill="#DB6900" d="M11 10.5 15 8.25V12.75L11 15Z"/></svg>';

export const REPORT_CSS = `
:root{
  --paper:#e9e1cf;--sheet:#f6f1e4;--ink:#1f1d19;--muted:#5b5446;--line:#9a8f77;--hairline:#cfc5ac;
  --rust:#9c3420;--rust-bg:#f0d9cf;--blueprint:#2b5878;--blueprint-bg:#dde6ea;--ok:#3f5a3b;--ok-bg:#dfe6d6;
  --serif:"Iowan Old Style","Palatino Linotype",Palatino,Charter,"Bitstream Charter",Georgia,serif;
  --sans:"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,"SF Mono",Menlo,Consolas,"DejaVu Sans Mono",monospace;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 var(--sans);
  background-image:linear-gradient(rgba(43,88,120,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(43,88,120,.07) 1px,transparent 1px);
  background-size:24px 24px}
.page{max-width:1180px;margin:24px auto;background:var(--sheet);border:1px solid var(--line);box-shadow:0 1px 0 var(--hairline),6px 6px 0 rgba(31,29,25,.08)}
a{color:var(--blueprint);text-underline-offset:3px}
a:focus-visible{outline:3px solid var(--blueprint);outline-offset:2px}
code{font:12.5px var(--mono);background:rgba(31,29,25,.06);padding:1px 5px;border:1px solid var(--hairline);overflow-wrap:anywhere}
h1,h2,h3{font-family:var(--serif);font-weight:700;margin:0}
ol,ul{margin:0;padding:0;list-style:none}
p,dd,li,td,th{overflow-wrap:anywhere}

.titleblock{display:grid;grid-template-columns:auto 1fr;border-bottom:3px double var(--ink)}
.brand{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:12px;row-gap:2px;padding:14px 22px;border-right:1px solid var(--ink)}
.brand .logo{grid-row:span 2;width:30px;height:30px}
.brand strong{font:700 22px/1 var(--serif);align-self:end}
.brand span{align-self:start;font:11px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.titleblock dl{margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.titleblock dl div{padding:10px 16px;border-right:1px solid var(--hairline);min-width:0}
.titleblock dl div:last-child{border-right:0}
dt{font:11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
dd{margin:2px 0 0}

main{padding:0 28px 8px}
.verdict{padding:26px 0 22px;border-bottom:1px solid var(--ink)}
.kicker{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:0 0 12px;font:12px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
h1{font-size:clamp(26px,4vw,38px);line-height:1.12;letter-spacing:-.01em;max-width:24em;text-wrap:balance}
.lead{font:17px/1.5 var(--serif);max-width:46em;margin:12px 0 0;color:#2c2923}
.figures{display:grid;grid-template-columns:repeat(4,1fr);margin:20px 0 0;border:1px solid var(--ink)}
.figures div{padding:10px 14px;border-right:1px solid var(--ink)}
.figures div:last-child{border-right:0}
.figures dd{font:700 28px/1.1 var(--serif)}
.figures .do_not_ship dd{color:var(--rust)}.figures .insufficient_evidence dd{color:var(--muted)}
.figures .ship_with_help dd{color:var(--blueprint)}.figures .ship dd{color:var(--ok)}

.first{margin-top:18px;border:2px solid var(--ink);background:#fbf8ef;padding:12px 16px 10px}
.first h2{font:600 12px var(--mono);text-transform:uppercase;letter-spacing:.12em;margin:0 0 6px}
.first li{display:grid;grid-template-columns:96px 1fr;gap:10px;padding:6px 0;border-top:1px dotted var(--hairline)}
.first li:first-child{border-top:0}
.first strong{font:700 15.5px/1.3 var(--serif)}
.first small{display:block;font:11.5px/1.4 var(--mono);color:var(--muted);margin-top:1px}
.first .none{margin:0}
.first .more{margin:6px 0 0;font-size:13px;color:var(--muted)}
.lvl{font:700 10.5px/1.9 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.lvl.do_not_ship{color:var(--rust)}.lvl.insufficient_evidence{color:var(--muted)}.lvl.ship_with_help{color:var(--blueprint)}
.level{margin:8px 0 0;font:600 10.5px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.level+.reasons{margin-top:2px}
details.folded{margin-top:10px;border:1px solid var(--line)}
details.folded>summary{cursor:pointer;padding:9px 14px;font:600 12px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
details.folded>summary:focus-visible{outline:3px solid var(--blueprint);outline-offset:2px}
details.folded[open]>summary{border-bottom:1px solid var(--line)}
details.folded>.findings,details.folded>.list{border:0}
.notices{margin-top:16px;border:1px solid var(--rust);border-left:6px solid var(--rust);background:var(--rust-bg);padding:10px 14px;font-size:14px}
.notices strong{display:block;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--rust);margin-bottom:2px}
.stamp{display:inline-block;border:2px solid currentColor;font:700 11.5px/1 var(--mono);letter-spacing:.12em;padding:4px 7px 3px;text-transform:uppercase;transform:rotate(-1.5deg);white-space:nowrap}
.stamp.do_not_ship{color:var(--rust);background:rgba(156,52,32,.05)}
.stamp.insufficient_evidence{color:var(--muted);background:rgba(91,84,70,.06)}
.stamp.ship_with_help{color:var(--blueprint);background:rgba(43,88,120,.05)}
.stamp.ship{color:var(--ok);background:rgba(63,90,59,.06)}
.stamp.large{font-size:14px;padding:6px 11px 5px;border-width:3px}
.tag{display:inline-block;font:700 10.5px/1 var(--mono);letter-spacing:.08em;padding:3px 5px;border:1px dashed var(--rust);color:var(--rust);margin-left:4px;white-space:nowrap}

h2.sec{font:600 13px var(--mono);text-transform:uppercase;letter-spacing:.12em;margin:28px 0 12px;display:flex;align-items:center;gap:12px}
h2.sec::after{content:"";flex:1;border-top:1px solid var(--line)}

.tablewrap{border:1px solid var(--ink)}
table{border-collapse:collapse;width:100%;font-size:14px;table-layout:fixed}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--hairline);vertical-align:top}
thead th{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.07em;background:rgba(31,29,25,.05);border-bottom:1px solid var(--ink);color:var(--muted)}
col.c1{width:21%}col.c2{width:23%}col.c3{width:30%}col.c4{width:26%}
tbody tr:last-child>*{border-bottom:0}
tbody th{font:700 17px/1.25 var(--serif)}
tbody th small{display:block;font:12px/1.4 var(--mono);color:var(--muted);font-weight:400;margin-top:3px}
tbody th p{font:400 13.5px/1.45 var(--sans);margin:8px 0 0;color:#3a362d}
.reasons{margin-top:8px;font-size:13px;color:#3a362d}
.reasons li{padding-left:12px;position:relative;margin-top:4px}
.reasons li::before{content:"·";position:absolute;left:2px;font-weight:700}
.cond{margin-top:8px;font-size:13px;border-left:3px solid var(--blueprint);padding-left:8px}
.cond strong{display:block;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--blueprint)}
.promises li{display:grid;grid-template-columns:104px 1fr;gap:8px;padding:5px 0;border-top:1px dotted var(--hairline)}
.promises li:first-child{border-top:0;padding-top:0}
.pstate{font:600 11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.04em}
.pstate.verified{color:var(--ok)}.pstate.failed{color:var(--rust)}.pstate.after_intervention{color:var(--rust)}.pstate.untested{color:var(--muted)}
.crit{font:11px var(--mono);color:var(--muted);white-space:nowrap}
.fix dt{margin-top:8px}.fix dt:first-child{margin-top:0}
.fix dd li{font-size:13.5px;margin-top:2px}
.none{color:var(--muted);font-style:italic}

.findings{border:1px solid var(--ink)}
.findings li{display:grid;grid-template-columns:44px 1fr;gap:12px;padding:12px 14px;border-top:1px solid var(--hairline)}
.findings li:first-child{border-top:0}
.num{font:700 24px/1 var(--serif);color:var(--rust);text-align:center}
.findings strong{font:700 17px/1.3 var(--serif)}
.sub{display:block;font:12px var(--mono);color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin-top:2px}
.ev{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:13px}
.promises .ev{gap:2px 10px;margin-top:3px;font-size:12px}
.promises .ev code{font-size:11.5px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.list{border:1px solid var(--ink)}
.list li{padding:10px 14px;border-top:1px solid var(--hairline);font-size:14px}
.list li:first-child{border-top:0}
.list strong{font-weight:600}
.list small{display:block;color:var(--muted);font-size:13px;margin-top:2px}
.untested-list{border:2px solid var(--ink);background:#fbf8ef}
.empty{border:1px dashed var(--line);padding:14px;margin:0;color:var(--muted)}

.foot{margin:24px 28px 0;padding:14px 0 18px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted)}
.foot p{margin:0 0 4px;max-width:70em}

@media (max-width:760px){
  .page{margin:0;border-width:0 0 1px;box-shadow:none}
  .titleblock{grid-template-columns:1fr}
  .brand{border-right:0;border-bottom:1px solid var(--ink);padding:12px 16px}
  .titleblock dl{grid-template-columns:1fr 1fr}
  .titleblock dl div{padding:7px 16px;border-bottom:1px solid var(--hairline)}
  .titleblock dl div:nth-child(2n){border-right:0}
  main{padding:0 16px 8px}
  .foot{margin:16px 16px 0}
  .figures{grid-template-columns:1fr 1fr}
  .figures div:nth-child(2n){border-right:0}
  .figures div:nth-child(-n+2){border-bottom:1px solid var(--ink)}
  .tablewrap{border:0}
  .tablewrap table,.tablewrap tbody,.tablewrap tr,.tablewrap th,.tablewrap td{display:block;width:auto}
  .tablewrap thead,.tablewrap colgroup{display:none}
  .tablewrap tr{border:1px solid var(--ink);margin-bottom:12px;background:#fbf8ef}
  .tablewrap tbody th{background:rgba(31,29,25,.04);border-bottom:1px solid var(--hairline)}
  .tablewrap td{border-bottom:1px solid var(--hairline)}
  .tablewrap td::before{content:attr(data-l);display:block;font:11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:4px}
  .promises li{grid-template-columns:96px 1fr}
  .first{padding:10px 12px 8px}
  .first li{grid-template-columns:1fr;gap:0}
  .findings li{grid-template-columns:28px 1fr;gap:10px;padding:12px}
  .num{font-size:20px}
  .pair{grid-template-columns:1fr;gap:0}
}
@media print{
  body{background:#fff;font-size:12px}
  .page{box-shadow:none;border:0;margin:0;max-width:none}
  .tablewrap tr,.findings li,.list li{break-inside:avoid}
}
`;
