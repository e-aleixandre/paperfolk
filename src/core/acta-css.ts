// Static stylesheet of acta.html: the paper / technical drawing look of the
// v1 report (approved mock-up of 17-12-2026), reduced to one page. No data
// from the record is ever placed here, and nothing is loaded from the
// network: system fonts only, no images, no script.

export const ACTA_CSS = `
:root{
  --papel:#e9e1cf;--hoja:#f6f1e4;--tinta:#1f1d19;--suave:#5b5446;--linea:#9a8f77;--fina:#cfc5ac;
  --oxido:#9c3420;--oxido-f:#f0d9cf;--plano:#2b5878;--plano-f:#dde6ea;--ok:#3f5a3b;--ok-f:#dfe6d6;
  --serif:"Iowan Old Style","Palatino Linotype",Palatino,Charter,"Bitstream Charter",Georgia,serif;
  --sans:"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,"SF Mono",Menlo,Consolas,"DejaVu Sans Mono",monospace;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--papel);color:var(--tinta);font:15px/1.5 var(--sans);
  background-image:linear-gradient(rgba(43,88,120,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(43,88,120,.07) 1px,transparent 1px);
  background-size:24px 24px}
.hoja{max-width:1180px;margin:24px auto;background:var(--hoja);border:1px solid var(--linea);box-shadow:0 1px 0 var(--fina),6px 6px 0 rgba(31,29,25,.08)}
a{color:var(--plano);text-underline-offset:3px}
a:focus-visible{outline:3px solid var(--plano);outline-offset:2px}
code{font:12.5px var(--mono);background:rgba(31,29,25,.06);padding:1px 5px;border:1px solid var(--fina);overflow-wrap:anywhere}
h1,h2,h3{font-family:var(--serif);font-weight:700;margin:0}
ol,ul{margin:0;padding:0;list-style:none}
p,dd,li,td,th{overflow-wrap:anywhere}

.cajetin{display:grid;grid-template-columns:auto 1fr;border-bottom:3px double var(--tinta)}
.c-marca{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:14px 22px;border-right:1px solid var(--tinta)}
.c-marca strong{font:700 22px/1 var(--serif)}
.c-marca span{font:11px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--suave)}
.cajetin dl{margin:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.cajetin dl div{padding:10px 16px;border-right:1px solid var(--fina);min-width:0}
.cajetin dl div:last-child{border-right:0}
dt{font:11px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--suave)}
dd{margin:2px 0 0}

main{padding:0 28px 8px}
.veredicto{padding:26px 0 22px;border-bottom:1px solid var(--tinta)}
.etq{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:0 0 12px;font:12px/1.2 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--suave)}
h1{font-size:clamp(26px,4vw,38px);line-height:1.12;letter-spacing:-.01em;max-width:24em;text-wrap:balance}
.lead{font:17px/1.5 var(--serif);max-width:46em;margin:12px 0 0;color:#2c2923}
.cifras{display:grid;grid-template-columns:repeat(4,1fr);margin:20px 0 0;border:1px solid var(--tinta)}
.cifras div{padding:10px 14px;border-right:1px solid var(--tinta)}
.cifras div:last-child{border-right:0}
.cifras dd{font:700 28px/1.1 var(--serif)}
.cifras .no_entregar dd{color:var(--oxido)}.cifras .sin_base_para_decidir dd{color:var(--suave)}
.cifras .entregar_con_ayuda dd{color:var(--plano)}.cifras .entregar dd{color:var(--ok)}

.primero{margin-top:18px;border:2px solid var(--tinta);background:#fbf8ef;padding:12px 16px 10px}
.primero h2{font:600 12px var(--mono);text-transform:uppercase;letter-spacing:.12em;margin:0 0 6px}
.primero li{display:grid;grid-template-columns:96px 1fr;gap:10px;padding:6px 0;border-top:1px dotted var(--fina)}
.primero li:first-child{border-top:0}
.primero strong{font:700 15.5px/1.3 var(--serif)}
.primero small{display:block;font:11.5px/1.4 var(--mono);color:var(--suave);margin-top:1px}
.primero .nada{margin:0}
.primero .mas{margin:6px 0 0;font-size:13px;color:var(--suave)}
.niv{font:700 10.5px/1.9 var(--mono);text-transform:uppercase;letter-spacing:.06em}
.niv.no_entregar{color:var(--oxido)}.niv.sin_base_para_decidir{color:var(--suave)}.niv.entregar_con_ayuda{color:var(--plano)}
.nivel{margin:8px 0 0;font:600 10.5px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--suave)}
.nivel+.motivos{margin-top:2px}
details.plegado{margin-top:10px;border:1px solid var(--linea)}
details.plegado>summary{cursor:pointer;padding:9px 14px;font:600 12px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--suave)}
details.plegado>summary:focus-visible{outline:3px solid var(--plano);outline-offset:2px}
details.plegado[open]>summary{border-bottom:1px solid var(--linea)}
details.plegado>.hallazgos,details.plegado>.lista{border:0}
.avisos{margin-top:16px;border:1px solid var(--oxido);border-left:6px solid var(--oxido);background:var(--oxido-f);padding:10px 14px;font-size:14px}
.avisos strong{display:block;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--oxido);margin-bottom:2px}
.sello{display:inline-block;border:2px solid currentColor;font:700 11.5px/1 var(--mono);letter-spacing:.12em;padding:4px 7px 3px;text-transform:uppercase;transform:rotate(-1.5deg);white-space:nowrap}
.sello.no_entregar{color:var(--oxido);background:rgba(156,52,32,.05)}
.sello.sin_base_para_decidir{color:var(--suave);background:rgba(91,84,70,.06)}
.sello.entregar_con_ayuda{color:var(--plano);background:rgba(43,88,120,.05)}
.sello.entregar{color:var(--ok);background:rgba(63,90,59,.06)}
.sello.grande{font-size:14px;padding:6px 11px 5px;border-width:3px}
.marca{display:inline-block;font:700 10.5px/1 var(--mono);letter-spacing:.08em;padding:3px 5px;border:1px dashed var(--oxido);color:var(--oxido);margin-left:4px;white-space:nowrap}

h2.sec{font:600 13px var(--mono);text-transform:uppercase;letter-spacing:.12em;margin:28px 0 12px;display:flex;align-items:center;gap:12px}
h2.sec::after{content:"";flex:1;border-top:1px solid var(--linea)}

.tabla{border:1px solid var(--tinta)}
table{border-collapse:collapse;width:100%;font-size:14px;table-layout:fixed}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--fina);vertical-align:top}
thead th{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.07em;background:rgba(31,29,25,.05);border-bottom:1px solid var(--tinta);color:var(--suave)}
col.c1{width:21%}col.c2{width:23%}col.c3{width:30%}col.c4{width:26%}
tbody tr:last-child>*{border-bottom:0}
tbody th{font:700 17px/1.25 var(--serif)}
tbody th small{display:block;font:12px/1.4 var(--mono);color:var(--suave);font-weight:400;margin-top:3px}
tbody th p{font:400 13.5px/1.45 var(--sans);margin:8px 0 0;color:#3a362d}
.motivos{margin-top:8px;font-size:13px;color:#3a362d}
.motivos li{padding-left:12px;position:relative;margin-top:4px}
.motivos li::before{content:"·";position:absolute;left:2px;font-weight:700}
.cond{margin-top:8px;font-size:13px;border-left:3px solid var(--plano);padding-left:8px}
.cond strong{display:block;font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--plano)}
.promesas li{display:grid;grid-template-columns:104px 1fr;gap:8px;padding:5px 0;border-top:1px dotted var(--fina)}
.promesas li:first-child{border-top:0;padding-top:0}
.est{font:600 11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.04em}
.est.verificada{color:var(--ok)}.est.fallida{color:var(--oxido)}.est.tras_intervencion{color:var(--oxido)}.est.no_ensayada{color:var(--suave)}
.crit{font:11px var(--mono);color:var(--suave);white-space:nowrap}
.arreglar dt{margin-top:8px}.arreglar dt:first-child{margin-top:0}
.arreglar dd li{font-size:13.5px;margin-top:2px}
.nada{color:var(--suave);font-style:italic}

.hallazgos{border:1px solid var(--tinta)}
.hallazgos li{display:grid;grid-template-columns:44px 1fr;gap:12px;padding:12px 14px;border-top:1px solid var(--fina)}
.hallazgos li:first-child{border-top:0}
.num{font:700 24px/1 var(--serif);color:var(--oxido);text-align:center}
.hallazgos strong{font:700 17px/1.3 var(--serif)}
.sub{display:block;font:12px var(--mono);color:var(--suave);text-transform:uppercase;letter-spacing:.05em;margin-top:2px}
.ev{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:13px}
.promesas .ev{gap:2px 10px;margin-top:3px;font-size:12px}
.promesas .ev code{font-size:11.5px}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.lista{border:1px solid var(--tinta)}
.lista li{padding:10px 14px;border-top:1px solid var(--fina);font-size:14px}
.lista li:first-child{border-top:0}
.lista strong{font-weight:600}
.lista small{display:block;color:var(--suave);font-size:13px;margin-top:2px}
.no-ensayado{border:2px solid var(--tinta);background:#fbf8ef}
.vacio{border:1px dashed var(--linea);padding:14px;margin:0;color:var(--suave)}

.pie{margin:24px 28px 0;padding:14px 0 18px;border-top:1px solid var(--linea);font-size:12.5px;color:var(--suave)}
.pie p{margin:0 0 4px;max-width:70em}

@media (max-width:760px){
  .hoja{margin:0;border-width:0 0 1px;box-shadow:none}
  .cajetin{grid-template-columns:1fr}
  .c-marca{border-right:0;border-bottom:1px solid var(--tinta);padding:12px 16px}
  .cajetin dl{grid-template-columns:1fr 1fr}
  .cajetin dl div{padding:7px 16px;border-bottom:1px solid var(--fina)}
  .cajetin dl div:nth-child(2n){border-right:0}
  main{padding:0 16px 8px}
  .pie{margin:16px 16px 0}
  .cifras{grid-template-columns:1fr 1fr}
  .cifras div:nth-child(2n){border-right:0}
  .cifras div:nth-child(-n+2){border-bottom:1px solid var(--tinta)}
  .tabla{border:0}
  .tabla table,.tabla tbody,.tabla tr,.tabla th,.tabla td{display:block;width:auto}
  .tabla thead,.tabla colgroup{display:none}
  .tabla tr{border:1px solid var(--tinta);margin-bottom:12px;background:#fbf8ef}
  .tabla tbody th{background:rgba(31,29,25,.04);border-bottom:1px solid var(--fina)}
  .tabla td{border-bottom:1px solid var(--fina)}
  .tabla td::before{content:attr(data-l);display:block;font:11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--suave);margin-bottom:4px}
  .promesas li{grid-template-columns:96px 1fr}
  .primero{padding:10px 12px 8px}
  .primero li{grid-template-columns:1fr;gap:0}
  .hallazgos li{grid-template-columns:28px 1fr;gap:10px;padding:12px}
  .num{font-size:20px}
  .dos{grid-template-columns:1fr;gap:0}
}
@media print{
  body{background:#fff;font-size:12px}
  .hoja{box-shadow:none;border:0;margin:0;max-width:none}
  .tabla tr,.hallazgos li,.lista li{break-inside:avoid}
}
`;
