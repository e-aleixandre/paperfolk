// Static stylesheet shared by report.html and coverage.html: the clean
// "Relevo" look of the approved landing (warm paper background, white cards,
// hairline borders, amber and dark-ink accents). No data from the report is
// ever placed here, and nothing is loaded from the network: system fonts
// only, inline SVG, no script.

// The official "Relevo" mark, inline so the pages stay self-contained.
export const LOGO_MARK =
  '<svg class="logo" viewBox="0 0 16 16" width="30" height="30" aria-hidden="true" focusable="false"><path fill="#352219" d="M1 5.5 9 1V5L5 7.25V15L1 12.75Z M6 8 14 3.5V7.5L10 9.75V15L6 12.75Z"/><path fill="#DB6900" d="M11 10.5 15 8.25V12.75L11 15Z"/></svg>';

export const REPORT_CSS = `
:root{
  --paper:#faf8f2;--card:#fffefa;--ink:#271e18;--muted:#5b554d;--quiet:#6b6259;--rule:#dad5ca;--soft:#f3efe4;
  --amber:#c75308;--amber-ink:#925017;--honey:#ffb448;--honey-bg:#fff4dc;--honey-line:#ecd29c;
  --stop:#ac3520;--stop-bg:#f9e6e0;--help:#945c0a;--ship:#316247;--unsure:#665f56;
  --sans:"Helvetica Neue","Segoe UI",system-ui,-apple-system,Arial,"Liberation Sans",sans-serif;
  --mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
.page{max-width:1160px;margin:0 auto;padding:0 28px 8px}
a{color:#954207;text-underline-offset:3px}
a:hover{color:#582308}
a:focus-visible,summary:focus-visible{outline:3px solid #ca5c0d;outline-offset:3px;border-radius:4px}
code{font:12.5px var(--mono);background:var(--soft);padding:1px 6px;border:1px solid var(--rule);border-radius:4px;overflow-wrap:anywhere}
h1,h2,h3{font-family:var(--sans);margin:0}
ol,ul{margin:0;padding:0;list-style:none}
p,dd,li,td,th{overflow-wrap:anywhere}

.titleblock{display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:84px;border-bottom:1px solid var(--rule)}
.brand{display:grid;grid-template-columns:auto 1fr;align-items:center;column-gap:12px;row-gap:1px}
.brand .logo{grid-row:span 2;width:30px;height:30px}
.brand strong{font:700 20px/1.1 var(--sans);letter-spacing:-.035em;align-self:end}
.brand span{align-self:start;font:600 11px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.085em;color:var(--amber-ink)}
.titleblock dl{margin:0;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px 30px}
.titleblock dl div{min-width:0;text-align:right}
dt{font:500 11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.085em;color:var(--quiet)}
dd{margin:1px 0 0}
.titleblock dd{font-weight:600;font-size:14px}

.verdict{padding:44px 0 8px}
.kicker{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:0 0 16px;font:600 12px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.085em;color:var(--amber-ink)}
h1{font-size:clamp(30px,4.6vw,52px);line-height:1.06;font-weight:600;letter-spacing:-.052em;max-width:20em;text-wrap:balance}
.lead{font-size:clamp(16px,1.5vw,19px);line-height:1.55;max-width:42em;margin:16px 0 0;color:#564e46;letter-spacing:-.01em}
.figures{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:28px 0 0}
.figures div{padding:14px 18px;background:var(--card);border:1px solid var(--rule);border-radius:12px}
.figures dd{font:600 34px/1.1 var(--sans);letter-spacing:-.04em;margin-top:6px}
.figures .do_not_ship dd{color:var(--stop)}.figures .insufficient_evidence dd{color:var(--unsure)}
.figures .ship_with_help dd{color:var(--help)}.figures .ship dd{color:var(--ship)}

.first{margin-top:24px;border:1px solid var(--honey-line);background:var(--honey-bg);border-radius:14px;padding:18px 22px 14px;box-shadow:0 1px 2px rgba(68,32,0,.06)}
.first h2{font:600 22px/1.2 var(--sans);letter-spacing:-.03em;margin:0 0 8px}
.first li{display:grid;grid-template-columns:132px 1fr;gap:14px;padding:10px 0;border-top:1px solid var(--honey-line)}
.first li:first-child{border-top:0}
.first strong{font:600 16px/1.35 var(--sans);letter-spacing:-.015em}
.first small{display:block;font:12px/1.45 var(--mono);color:var(--muted);margin-top:2px}
.first .none{margin:0}
.first .more{margin:6px 0 0;font-size:13px;color:var(--muted)}
.lvl{font:700 11px/1.9 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.lvl.do_not_ship{color:var(--stop)}.lvl.insufficient_evidence{color:var(--unsure)}.lvl.ship_with_help{color:var(--help)}
.level{margin:10px 0 0;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--quiet)}
.level+.reasons{margin-top:2px}
details.folded{margin-top:12px;border:1px solid var(--rule);border-radius:12px;background:var(--card);overflow:hidden}
details.folded>summary{display:flex;align-items:center;gap:10px;cursor:pointer;padding:12px 16px;font:600 13px/1.4 var(--sans);color:var(--muted);list-style:none;transition:background .15s}
details.folded>summary::-webkit-details-marker{display:none}
details.folded>summary::before{content:"";flex:none;width:7px;height:7px;border-right:2px solid var(--amber);border-bottom:2px solid var(--amber);transform:rotate(-45deg);transition:transform .15s}
details.folded>summary:hover{background:var(--soft)}
details.folded>summary:focus-visible{outline-offset:-3px}
details.folded[open]>summary{border-bottom:1px solid var(--rule)}
details.folded[open]>summary::before{transform:rotate(45deg)}
details.folded>.findings,details.folded>.list{border:0;border-radius:0}
.notices{margin-top:18px;border:1px solid #e3b4a8;border-left:5px solid var(--stop);border-radius:10px;background:var(--stop-bg);padding:12px 16px;font-size:14px}
.notices strong{display:block;font:700 11px var(--mono);text-transform:uppercase;letter-spacing:.085em;color:var(--stop);margin-bottom:3px}
.stamp{display:inline-block;border:1.4px solid currentColor;border-radius:4px;font:700 11px/1.25 var(--mono);letter-spacing:.05em;padding:4px 8px 3px;text-transform:uppercase;white-space:nowrap;background:color-mix(in srgb,currentColor 6%,transparent)}
.stamp.do_not_ship{color:var(--stop)}
.stamp.insufficient_evidence{color:var(--unsure)}
.stamp.ship_with_help{color:var(--help)}
.stamp.ship{color:var(--ship)}
.stamp.large{font-size:13px;padding:6px 12px 5px;border-width:2px}
.tag{display:inline-block;font:700 10.5px/1 var(--mono);letter-spacing:.07em;padding:3px 6px;border:1px solid var(--stop);border-radius:3px;color:var(--stop);margin-left:6px;white-space:nowrap}

h2.sec{font:600 12px var(--mono);text-transform:uppercase;letter-spacing:.085em;color:var(--amber-ink);margin:44px 0 14px;display:flex;align-items:center;gap:14px}
h2.sec::after{content:"";flex:1;border-top:1px solid var(--rule)}

.tablewrap{border:1px solid var(--rule);border-radius:14px;background:var(--card);overflow:hidden;box-shadow:0 1px 2px rgba(68,32,0,.05)}
table{border-collapse:collapse;width:100%;font-size:14px;table-layout:fixed}
th,td{padding:14px 16px;text-align:left;border-bottom:1px solid var(--rule);vertical-align:top}
thead th{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.07em;background:var(--soft);color:var(--quiet);padding:10px 16px}
col.c1{width:21%}col.c2{width:23%}col.c3{width:30%}col.c4{width:26%}
tbody tr:last-child>*{border-bottom:0}
tbody th{font:600 17px/1.3 var(--sans);letter-spacing:-.02em}
tbody th small{display:block;font:12px/1.4 var(--mono);color:var(--quiet);font-weight:400;letter-spacing:0;margin-top:3px}
tbody th p{font:400 13.5px/1.5 var(--sans);letter-spacing:0;margin:8px 0 0;color:#50483c}
.reasons{margin-top:8px;font-size:13px;color:#50483c}
.reasons li{padding-left:12px;position:relative;margin-top:4px}
.reasons li::before{content:"";position:absolute;left:1px;top:.7em;width:4px;height:4px;border-radius:50%;background:var(--amber)}
.cond{margin-top:10px;font-size:13px;border-left:3px solid var(--amber);padding-left:10px}
.cond strong{display:block;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--amber-ink)}
.promises li{display:grid;grid-template-columns:108px 1fr;gap:8px;padding:6px 0;border-top:1px solid var(--soft)}
.promises li:first-child{border-top:0;padding-top:0}
.pstate{font:700 11px/1.7 var(--mono);text-transform:uppercase;letter-spacing:.04em}
.pstate.verified{color:var(--ship)}.pstate.failed{color:var(--stop)}.pstate.after_intervention{color:var(--help)}.pstate.untested{color:var(--unsure)}
.crit{font:11px var(--mono);color:var(--quiet);white-space:nowrap}
.fix dt{margin-top:10px}.fix dt:first-child{margin-top:0}
.fix dd li{font-size:13.5px;margin-top:2px}
.none{color:var(--quiet);font-style:italic}

.findings{border:1px solid var(--rule);border-radius:14px;background:var(--card);overflow:hidden}
.findings li{display:grid;grid-template-columns:34px 1fr;gap:14px;padding:16px 18px;border-top:1px solid var(--rule)}
.findings li:first-child{border-top:0}
.num{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#ffe4ae;border:1px solid #ebc78a;color:#844c0b;font:700 13px/1 var(--mono)}
.findings strong{font:600 16.5px/1.35 var(--sans);letter-spacing:-.015em}
.sub{display:block;font:12px var(--mono);color:var(--quiet);text-transform:uppercase;letter-spacing:.05em;margin-top:3px}
.ev{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:13px}
.promises .ev{gap:2px 10px;margin-top:3px;font-size:12px}
.promises .ev code{font-size:11.5px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.list{border:1px solid var(--rule);border-radius:14px;background:var(--card);overflow:hidden}
.list li{padding:12px 18px;border-top:1px solid var(--rule);font-size:14px}
.list li:first-child{border-top:0}
.list strong{font-weight:600}
.list small{display:block;color:var(--muted);font-size:13px;margin-top:2px}
.untested-list{border-color:var(--honey-line);background:var(--honey-bg)}
.untested-list li{border-color:var(--honey-line)}
.empty{border:1px dashed var(--rule);border-radius:12px;padding:16px;margin:0;color:var(--quiet);background:var(--card)}

.foot{margin:40px 0 0;padding:20px 0 26px;border-top:1px solid var(--rule);font-size:13px;color:var(--quiet)}
.foot p{margin:0 0 4px;max-width:70em}

@media (max-width:760px){
  .page{padding:0 16px 8px}
  .titleblock{flex-direction:column;align-items:flex-start;gap:12px;padding:16px 0}
  .titleblock dl{justify-content:flex-start;gap:6px 22px}
  .titleblock dl div{text-align:left}
  .verdict{padding-top:28px}
  .figures{grid-template-columns:1fr 1fr;gap:10px}
  .figures div{padding:12px 14px}
  .tablewrap{border:0;background:none;box-shadow:none;border-radius:0;overflow:visible}
  .tablewrap table,.tablewrap tbody,.tablewrap tr,.tablewrap th,.tablewrap td{display:block;width:auto}
  .tablewrap thead,.tablewrap colgroup{display:none}
  .tablewrap tr{border:1px solid var(--rule);border-radius:14px;margin-bottom:14px;background:var(--card);overflow:hidden;box-shadow:0 1px 2px rgba(68,32,0,.05)}
  .tablewrap tbody th{background:var(--soft)}
  .tablewrap td{border-bottom:1px solid var(--rule)}
  .tablewrap td::before{content:attr(data-l);display:block;font:600 11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--quiet);margin-bottom:4px}
  .first{padding:14px 14px 10px}
  .first li{grid-template-columns:1fr;gap:0}
  .findings li{grid-template-columns:30px 1fr;gap:12px;padding:14px}
  .pair{grid-template-columns:1fr;gap:0}
}
@media print{
  body{background:#fff;font-size:12px}
  .page{max-width:none}
  .tablewrap tr,.findings li,.list li{break-inside:avoid}
}
`;
