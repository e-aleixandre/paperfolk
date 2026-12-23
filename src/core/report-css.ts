// A single sheet on the same squared drafting mat as the landing. No network
// assets, web fonts or record data. The print layout exposes all case files.
export const REPORT_CSS = `
:root{
  --ink:#271e18;--mid:#544c42;--quiet:#706452;--sheet:#fffdf6;--wash:#f6f1e6;
  --hair:#e4ddce;--line:#cfc4af;--amber:#c75308;--ochre:#894606;--selected:#ffedc8;
  --ship:#306044;--help:#8a5305;--stop:#a73521;--unsure:#625b50;
  --sans:"Helvetica Neue",Arial,"Liberation Sans",sans-serif;
  --mono:"SFMono-Regular",Consolas,"Liberation Mono",monospace;
  --serif:"Times New Roman","Liberation Serif",serif;
  --pad:clamp(26px,3vw,44px);
  font:15px/1.5 var(--sans);color:var(--ink);-webkit-font-smoothing:antialiased;
  -webkit-text-size-adjust:100%;scroll-padding-top:20px;
}
*{box-sizing:border-box;min-width:0}
body,h1,h2,h3,h4,p,ol,ul,dl,dd{margin:0}
body{padding:52px 5% 62px;background-color:#eee9dd;
  background-image:linear-gradient(90deg,#8063350e 1px,transparent 1px),linear-gradient(#8063350e 1px,transparent 1px);
  background-size:24px 24px;overflow-wrap:anywhere;letter-spacing:-.01em}
ol,ul{list-style:none;padding:0}
svg{display:block;flex-shrink:0}
h1,h2,h3{font:700 29px/1.14 var(--serif);letter-spacing:-.037em}
h1{font-size:clamp(44px,4.2vw,58px);letter-spacing:-.055em;line-height:1.04}
a{color:var(--ochre);text-underline-offset:3px;text-decoration-thickness:1px}
a:hover{color:var(--ink)}
a:focus-visible,summary:focus-visible,input:focus-visible+label{outline:3px solid #ca5c0d;outline-offset:3px}
code{font:13px/1.45 var(--mono);letter-spacing:0}
::selection{background:#ffcf80;color:#382314}
.page{position:relative;max-width:1120px;margin:auto;background:var(--sheet);border:1px solid #bdaf96;
  box-shadow:3px 4px #f8f2e7,4px 5px #d5c9b3,7px 8px #f4ae3f,8px 9px #ce8926,0 13px 34px #5c421927}
.mast,.meta,.heading,.first h2,.person,.rubric,.foot,.legend,.domain h3,summary{display:flex;align-items:center}
.mast{position:relative;gap:21px;padding:20px var(--pad);border-bottom:3px double #6f614e}
.logo{width:142px}.filename{padding-left:21px;border-left:1px solid #c7bca9;font:13px/1.35 var(--mono);color:var(--quiet)}
.meta{gap:26px;margin-left:auto;max-width:42%;justify-content:flex-end;align-items:flex-start}
.meta div{display:block}
.meta dt{white-space:nowrap}.meta dd{font-weight:600;font-size:15px}
.meta div:first-child{max-width:54%}.meta div:last-child{min-width:8ch}.meta div:last-child dd{font:13px var(--mono)}
.clip{position:absolute;top:-3px;left:calc(50% - 34px);width:68px;height:33px;border-radius:4px 4px 2px 2px;box-shadow:0 3px 5px #4e391d42;
  background:linear-gradient(#1b1916,#615d57 6%,#32302b 12%,#181612 30%,#302d29 89%,#1b1916)}
.clip:before{content:"";position:absolute;border:3px solid #9a9287;border-radius:11px 11px 6px 6px;inset:-31px 15px 3px;
  box-shadow:inset 0 0 0 1px #4a433a,0 0 0 1px #4a433a,1px 2px 2px #271e1844;transform:perspective(65px) rotateX(-15deg)}
.clip:after{content:"";position:absolute;inset:auto -1px -2px;height:7px;background:linear-gradient(#181511,#635e56 30%,#201d1a 65%);
  border-radius:1px;clip-path:polygon(0 0,29% 0,29% 100%,71% 100%,71% 0,100% 0,100% 100%,0 100%)}
.meta dt,.kicker,.seal,.figures dt,.lvl,.first small,.rubric,.identity small,.stamp,.profile,.level,.cond strong,.fix dt,
.pstate,.crit,.tag,.sub,.notices strong,.st,.domain small,.legend,.domain .attempts small{
  font:500 11.5px/1.4 var(--mono);text-transform:uppercase;letter-spacing:.065em;color:var(--quiet)}
.overview{padding:32px var(--pad) 27px}
.heading{gap:24px;justify-content:space-between;margin-bottom:24px}
.kicker{color:var(--ochre);font-weight:bold;letter-spacing:.095em;margin-bottom:10px}
.kicker:before{content:"";width:18px;height:12px;display:inline-block;margin:0 14px 0 3px;vertical-align:-1px;transform:skewX(-28deg);
  background:linear-gradient(90deg,#dc6b08 0 22%,transparent 22% 39%,#dc6b08 39% 61%,transparent 61% 78%,#dc6b08 78%)}
.lead{font-size:18px;line-height:1.4;letter-spacing:-.02em;color:var(--mid);margin-top:9px;text-wrap:pretty}
.seal{display:grid;justify-items:end;gap:17px;font-size:11.5px;text-transform:none;letter-spacing:0;flex-shrink:0}
.ship,.verified{--tone:var(--ship)}.do_not_ship,.failed{--tone:var(--stop)}
.ship_with_help,.after_intervention,.partial{--tone:var(--help)}.insufficient_evidence,.untested,.not_testable{--tone:var(--unsure)}
.stamp{display:inline-block;color:var(--tone);font-size:10.5px;font-weight:bold;line-height:1.25;letter-spacing:.045em;
  border:1.4px solid currentColor;border-radius:2px;white-space:nowrap;padding:4px 7px 3px;background:color-mix(in srgb,currentColor 4%,transparent)}
.stamp.large{font-size:15px;letter-spacing:.08em;border-width:2px;transform:rotate(-3deg);padding:8px 13px 6px}
.figures{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line)}
.figures:has(>div:nth-child(6)){grid-template-columns:repeat(6,1fr)}
.figures:has(>div:nth-child(6))>div{padding-inline:13px}
.figures>div{display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:4px;padding:13px 22px 14px}
.figures>div+div{border-left:1px solid var(--line)}
.figures dd{color:var(--tone,var(--ink));font:700 37px/1.08 var(--serif);letter-spacing:-.04em;font-variant-numeric:lining-nums}
.verdicts dt:before,.st:before,.lvl:before{content:"";display:inline-block;width:7px;height:7px;margin-right:8px;background:var(--tone);vertical-align:1px}
.yes{--tone:var(--stop)}.no{--tone:var(--ship)}.unknown{--tone:var(--help)}
.answers{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line);margin-bottom:16px}
.answers section{padding:16px 22px 19px;border-top:4px solid var(--tone)}.answers section+section{border-left:1px solid var(--line)}
.answers h2{font:600 15px/1.35 var(--sans);letter-spacing:-.01em;color:var(--mid)}
.answers p{font-size:14px;color:var(--mid)}.answers .answer{font:700 27px/1.16 var(--serif);letter-spacing:-.03em;color:var(--tone);margin:6px 0 9px;text-wrap:balance}
.origin{display:inline-block;font:700 11px/1.3 var(--mono);letter-spacing:.02em;border:1px solid currentColor;border-radius:2px;padding:2px 6px 1px;white-space:nowrap}
.origin.new{background:var(--stop);border-color:var(--stop);color:#fff}.origin.existing{color:var(--mid)}.origin.unknown{color:var(--help);border-style:dashed}
.first small .origin{margin-left:10px}
.compared{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px;margin-top:11px;padding-left:11px;border-left:2px solid var(--line);font-size:13px;color:var(--mid)}.compared .ev{flex-basis:100%;margin:0}
.first,.block,.pair,.domain,.ledger,#customers,.foot{border-top:1px solid var(--line)}
.first,.block{padding:24px var(--pad)}.first h2{gap:12px}.first h2:before,.num{display:inline-grid;place-items:center;
  border-radius:50%;background:#ffe4ae;border:1px solid #ebc78a;color:#844c0b;font:700 16px/1 var(--mono);width:31px;height:31px;flex-shrink:0}
.first h2:before{content:"!"}.first ol{margin-top:12px}.first li,.gaps a{display:grid;grid-template-columns:190px 1fr;gap:20px;align-items:baseline;padding:11px 0}
.first li+li{border-top:1px solid var(--hair)}.first li:last-child{padding-bottom:0}.first strong{font-weight:500;line-height:1.42}
.first small{display:block;margin-top:3px;letter-spacing:.01em;text-transform:none}
.lvl,.st,.pstate{font-size:11px;letter-spacing:.035em;font-weight:700;color:var(--tone)}
.more,.empty,.none{color:var(--quiet);font-size:14px}.more,.empty,.first>.none{margin-top:13px}
.notices{background:#faf7ee;border-top:1px solid var(--line);font-size:13px;color:var(--mid)}
.notices summary{padding-inline:var(--pad);font-size:13px}
.notices>div{display:grid;grid-template-columns:160px 1fr;gap:18px;padding:14px var(--pad)}
.notices strong{color:var(--ochre);font-weight:bold;line-height:1.6}.notices li+li{margin-top:5px}
.notices[open]>summary:first-child{background:#fff2d6;color:#604016}

/* The selected file shares a row with the directory; its ledger spans both columns. */
.cases{position:relative;display:grid;grid-template-columns:43% 57%;grid-template-rows:repeat(calc(var(--count) + 1),max-content) 1fr}
.case,.file{display:contents}.case input{position:absolute;clip-path:inset(50%);width:1px;height:1px}
input:not(:checked)+label+.file{display:none}
.rubric{justify-content:space-between;gap:14px;padding:16px var(--pad);letter-spacing:.075em}
.rubric h2,.rubric h3{font:inherit;letter-spacing:inherit}.directory,.person{grid-column:1;padding-left:var(--pad)}.directory{padding-right:45px}
.person{padding-block:15px;padding-right:17px;gap:12px;cursor:pointer;border-top:1px solid var(--hair)}
.person:hover{background:var(--wash)}input:checked+label{background:var(--selected);box-shadow:inset 4px 0 #d26808}
input:focus-visible+label{outline-offset:-3px}.portrait{width:39px;height:39px;border-radius:50%}
.identity{line-height:1.3}.identity b{font-size:15px;letter-spacing:-.018em}.identity small{display:block;text-transform:none;letter-spacing:0;margin-top:3px}
.person .stamp{margin-left:auto;flex-shrink:0}.person:after,summary:after{content:"";width:6px;height:6px;border:solid #918471;
  border-width:1.5px 1.5px 0 0;transform:rotate(45deg);flex-shrink:0;margin-right:3px}
input:checked+label:after{border-color:var(--ink)}
.hint,.key{font-size:13px;line-height:1.55;color:var(--quiet);margin-top:14px}
.hint{grid-column:1;align-self:start;padding:5px var(--pad) 14px;margin:12px 0 0}.hint:before{content:"→";color:var(--amber);margin-right:9px}
.cases:not(:has(.case ~ .case)) .hint{display:none}.seal b{font-weight:500}
.record{grid-column:2;grid-row:1/-1;border-left:1px solid var(--line);padding:25px var(--pad) 28px}
.profile{font-size:11.5px;letter-spacing:.026em;margin-bottom:10px;color:var(--ochre)}
.record h3{font-size:31px;margin-bottom:8px}.record p,.reasons,.cond,.fix{color:var(--mid)}
.record .level,.cond strong,.fix dt{color:var(--ochre);font-weight:600;font-size:11px}
.record .level,.cond{margin:14px 0 3px}.reasons,.cond,.fix{font-size:14px;line-height:1.45}.reasons li+li,.fix li+li,.cond li+li{margin-top:4px}
.remedy{background:var(--wash);border:1px solid var(--hair);padding:14px 18px;margin-top:17px}
.remedy h4{font:700 18px/1.2 var(--serif);letter-spacing:-.02em;margin-bottom:9px}.fix{display:grid;grid-template-columns:76px 1fr;gap:10px 8px}.fix dt{line-height:1.8;color:var(--quiet)}
.ledger{grid-column:1/-1;grid-row:-1;background:#fffdf8}
.ledger .rubric{background:var(--wash);border-bottom:1px solid var(--line)}.ledger .rubric h3{font-weight:700;color:var(--ink)}

.promises li,.ledger .rubric{display:grid;grid-template-columns:145px 1.1fr 1fr;align-items:baseline;gap:12px 24px;padding:15px var(--pad);font-size:14px}
.promises li:has(.shot){align-items:start}
.ledger .rubric{font-size:11.5px}
.promises .crit{display:block;color:var(--quiet);margin-top:3px}
.note{display:block;margin-top:6px;padding-left:10px;border-left:2px solid #d49b4b;color:var(--mid);font-size:13px;line-height:1.45}
.note.against{border-left-color:var(--stop)}.note.against b{color:var(--stop)}
.promises li+li,.findings li+li,.list li+li{border-top:1px solid var(--hair)}
.crit{font-size:10px;letter-spacing:.02em}.tag{display:block;width:fit-content;margin-top:4px;color:var(--stop);font-size:10px;font-weight:600}
.ev{display:flex;flex-wrap:wrap;gap:6px 12px}.ev a,.ev code{font:12px/1.5 var(--mono);letter-spacing:0}
.ev code{padding:1px 5px;background:#f2ecdf;border-radius:2px}.ev a{text-decoration-color:#c49e73}
.ev-shot{flex-basis:100%}
.ev-note{display:block;margin-top:2px;color:var(--mid);font:12.5px/1.45 var(--sans);letter-spacing:-.01em}
.shot{flex-basis:100%}.shot summary{display:grid;justify-content:start;gap:6px;padding:0;width:fit-content;max-width:100%;cursor:zoom-in}
.shot summary img{display:block;width:180px;max-width:100%;height:auto;max-height:132px;object-fit:contain;object-position:left;border:1px solid var(--line);border-radius:4px;background:var(--wash)}
.shot summary span{font:12px/1.5 var(--mono);color:var(--ochre)}.shot summary:after{display:none}
.shot .ev-note{margin:0 0 8px}
.shot[open] summary{cursor:zoom-out;border:0;background:transparent}.shot[open] summary img{width:100%;max-height:none}
.findings{margin-top:8px}.findings li{display:grid;grid-template-columns:30px 1fr;gap:16px;padding:16px 0}
.num{font-size:13px;width:28px;height:28px}.findings strong{font-size:17px;line-height:1.4;letter-spacing:-.02em}
.sub{display:block;margin:4px 0 10px;font-size:11px;letter-spacing:.04em}.findings .ev{margin-top:6px}
.folded{border:1px solid var(--line);margin-top:14px;background:#fffaf0}
summary{justify-content:space-between;gap:16px;padding:13px 16px;list-style:none;cursor:pointer;font-size:14px;font-weight:600;color:var(--mid)}
summary::-webkit-details-marker{display:none}summary:after{width:8px;height:8px;border-color:var(--ochre)}
summary:hover,details[open]>summary{background:var(--wash)}details[open]>summary:after{transform:rotate(135deg)}
details[open]>summary{border-bottom:1px solid var(--line)}.folded>*:not(summary){padding:0 16px;margin:0}
.pair{display:grid;grid-template-columns:1fr 1fr}.pair section{padding:26px var(--pad)}.pair section+section{border-left:1px solid var(--line)}
.list li{padding:12px 0;font-size:14px}.list small{display:block;color:var(--mid);font-size:13px;margin-top:4px}
.foot{justify-content:space-between;background:#f6f1e7;gap:24px;padding:20px var(--pad);color:var(--quiet);font-size:12px;line-height:1.6}
.foot p:first-child{color:#40382f;font:12px/1.5 var(--mono);letter-spacing:0;margin-bottom:6px}.foot code{font-size:12px}
.barcode{flex-shrink:0;width:95px;height:27px;background:repeating-linear-gradient(90deg,#594e41 0 1px,transparent 1px 3px,#594e41 3px 5px,transparent 5px 7px,#594e41 7px 8px,transparent 8px 9px)}

.changes li{display:grid;grid-template-columns:190px 1fr;gap:20px;align-items:baseline;padding:11px 0}
.changes li+li{border-top:1px solid var(--hair)}.changes strong{font-weight:500;line-height:1.42}
.changes small{display:block;margin-top:3px;color:var(--quiet);font-size:12.5px}
.runs{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:15px;margin-bottom:8px;font-weight:600}
.carried.folded{margin:0}
@media(min-width:741px) and (max-width:1000px){
  .figures:has(>div:nth-child(6)){grid-template-columns:repeat(3,1fr)}
  .figures>div:nth-child(n+5),.figures:has(>div:nth-child(6))>div:nth-child(4){border-top:1px solid var(--line)}
  .figures:has(>div:nth-child(6))>div:nth-child(4){border-left:0}
}

/* Coverage uses the same decision palette, with hatching for untested scope. */
.map-art{width:142px;margin-right:10px}
.bar{display:flex;height:13px;gap:2px;margin-top:24px;background:var(--sheet)}
.s-verified{background:#477557}.s-failed{background:#b4442b}.s-after_intervention{background:#dc8619}.s-partial{background:#b9a460}
.s-untested{background:repeating-linear-gradient(130deg,#d2c8b3 0 3px,#f5f0e5 3px 6px)}.s-not_testable{background:#766e63}
.legend{margin-top:13px;gap:7px 22px;justify-content:space-between;flex-wrap:wrap;letter-spacing:0;font:13px/1.4 var(--sans);text-transform:none}
.legend i{display:inline-block;margin-right:8px;width:9px;height:9px;vertical-align:0}.legend b{color:var(--ink);margin-left:2px}
.gaps li{display:block;padding:0}.gaps a{grid-template-columns:135px 1fr auto;align-items:center;gap:16px;text-decoration:none;color:var(--ink);padding:13px 0}
.gaps li:last-child a{padding-bottom:2px}.gaps a:hover strong{text-decoration:underline;text-underline-offset:4px;color:var(--ochre)}
.gaps small{margin-top:0;text-align:right}.gaps small:after{content:"↘";margin-left:12px;font-size:15px;color:var(--ochre)}
.domain{margin-top:24px;border:1px solid var(--line)}.domain h3{font:600 19px/1.3 var(--sans);letter-spacing:-.03em;padding:13px 20px;gap:12px;background:var(--wash)}
.domain h3:before{content:"";width:5px;height:14px;background:#d36d11;transform:skewX(-26deg);margin:0 4px}
.domain .rubric,.capabilities>li{display:grid;grid-template-columns:36fr 22fr 42fr;align-items:baseline;gap:20px;padding:14px 20px;border-top:1px solid var(--hair)}
.domain .rubric{font-size:11px;padding-block:11px}.domain small{font-size:12px;display:block;margin-top:2px;text-transform:none;letter-spacing:0}
.capabilities>li:target{background:#fff0d3;box-shadow:inset 4px 0 var(--amber)}.capabilities strong{font-size:15px}
.attempts li{font-size:13.5px}.attempts li+li{margin-top:7px}.domain .attempts small{font-size:12px;display:inline;text-transform:none;letter-spacing:0}

@media(max-width:1100px){
  body{padding-inline:3.5%}.person{padding-left:18px;gap:9px}.person .stamp{font-size:10px}
  .cases{grid-template-columns:45% 55%}.record{padding-inline:25px}.directory{padding-left:18px}
  .figures>div{padding-inline:16px}.figures dt{font-size:11px;letter-spacing:.03em}
  .meta div{display:block}.meta{gap:20px}.meta dd{font-size:14px}
}
@media(max-width:920px){
  :root{--pad:23px}.meta{max-width:41%}.seal{flex-shrink:1}.stamp.large{font-size:13px}
  .hint{padding-left:18px}.person{display:grid;grid-template-columns:36px 1fr 10px;gap:5px 9px;padding-block:12px}
  .person .portrait{width:36px;height:36px;grid-row:span 2}.person:after{grid-column:3;grid-row:1/3}
  .person .stamp{margin-left:0;width:fit-content}.identity b{font-size:14px}.identity small{display:none}
  .profile{font-size:11px}.cases{grid-template-columns:39% 61%}
  .promises li{grid-template-columns:140px 1fr;gap:7px 16px}.promises .ev{grid-column:2}.ledger .rubric{display:flex}.ledger .rubric span:first-child{display:none}
  .gaps a{grid-template-columns:104px auto;gap:2px 12px}.gaps small{grid-column:2;text-align:left}
  .map-art{width:110px}.notices>div{grid-template-columns:130px 1fr}.legend{justify-content:flex-start}
  .domain .rubric,.capabilities>li{grid-template-columns:35fr 22fr 43fr;gap:12px}
}
@media(max-width:740px){
  :root{--pad:19px}body{padding:28px 14px 36px;background-size:18px 18px;font-size:14px}
  .clip{display:none}.mast{gap:12px;flex-wrap:wrap;padding-block:16px 13px}
  .logo{width:124px}.filename{margin-left:auto;border:0;padding:0;font-size:12px}
  .meta{width:100%;max-width:none;justify-content:flex-start;gap:24px;border-top:1px solid var(--hair);padding-top:12px}
  .meta div:last-child{flex:1}
  .meta dt{font-size:10px}.meta dd,.meta div:last-child dd{font-size:12px}
  .overview{padding-block:23px 20px}.heading{display:block;position:relative;margin-bottom:19px}
  .map-art{width:88px;margin:0;position:absolute;top:-9px;right:0}.kicker{font-size:10.5px}
  h1{font-size:clamp(35px,8.5vw,43px)}h2{font-size:25px}.lead{font-size:16px;margin-top:8px;line-height:1.4}
  .seal{margin:18px 0 0;display:flex;align-items:center;justify-content:space-between;gap:9px;font-size:11px}
  .stamp.large{font-size:11px;border-width:1.5px;padding:6px;letter-spacing:.045em;transform:rotate(-1.75deg)}
  .answers{grid-template-columns:1fr}.answers section{padding:13px 15px 16px}.answers section+section{border-left:0}.answers .answer{font-size:25px;margin:4px 0 7px}
  .seal>span+span{text-align:right}.figures,.figures:has(>div:nth-child(6)){grid-template-columns:repeat(2,1fr)}.figures>div{padding:10px 12px;gap:2px}
  .figures>div:nth-child(odd){border-left:0}.figures>div:nth-child(n+3){border-top:1px solid var(--line)}
  .figures dd{font-size:30px}.figures dt{font-size:10px;letter-spacing:.035em}.verdicts dt:before{margin-right:5px}
  .first,.block,.pair section{padding-block:21px}.first h2{gap:9px}.first h2:before{width:25px;height:25px;font-size:15px}
  .first li,.gaps a,.changes li{grid-template-columns:1fr;gap:5px;padding-block:12px}.first ol{margin-top:5px}.first strong{font-size:15px}
  .first li:last-child{padding-bottom:0}.first small,.gaps small{font-size:11px;grid-column:1}
  .gaps li{padding:0}.gaps small{margin:0}.gaps a{position:relative;padding-right:24px}
  .gaps small:after{position:absolute;right:4px;top:calc(50% - 12px)}
  .notices>div{display:block;padding-block:13px}.notices strong{display:block;margin-bottom:4px}
  /* Keep the selector in place when a long file gives way to a shorter one.
     Collapsing a previous sibling above the tap would scroll the result away. */
  .cases{grid-template-columns:100%}
  .case input{grid-row:-2/-1;top:0}
  input:checked+label:after{transform:rotate(135deg)}
  .directory{padding-right:var(--pad)}.rubric{font-size:10.5px;padding-block:13px}
  .person{display:flex;gap:10px;padding:13px 15px 13px var(--pad)}.identity small{display:block;font-size:11px}
  .person .stamp{margin-left:auto;font-size:10px;padding-inline:5px}.person:after{margin:0}
  .hint{display:none}.record{grid-column:1;grid-row:-2/-1;padding:22px var(--pad);border:0;border-top:1px solid var(--line)}
  .record h3{font-size:27px}.record p,.reasons,.cond,.fix{font-size:14px}.remedy{padding:12px 14px}
  .fix{grid-template-columns:65px 1fr}.promises li{display:block}.pstate{display:block;margin-bottom:5px}.promises .crit{display:inline;margin-left:10px}
  .ev{gap:4px 12px;margin-top:8px}.ev a,.ev code{font-size:12px}.tag{display:inline-block;margin:0 6px}
  .findings li{gap:9px;grid-template-columns:26px 1fr}.num{width:24px;height:24px;font-size:12px}
  .findings strong{font-size:15px}.pair{display:block}.pair section+section{border:0;border-top:1px solid var(--line)}
  .list li:last-child{padding-bottom:0}.folded>.list li:last-child{padding-bottom:12px}.foot{display:block}.barcode{display:none}
  .bar{margin-top:20px}.legend{display:grid;grid-template-columns:1fr 1fr;gap:7px 14px;font-size:12px}.legend i{margin-right:5px}
  .domain{margin-top:18px}.domain .rubric{display:none}.domain h3{font-size:17px;padding:13px 15px}
  .capabilities>li{grid-template-columns:1fr auto;gap:8px 10px;padding:15px}.capabilities>li>div:nth-child(2){text-align:right;max-width:120px}
  .capabilities>li>div:last-child{grid-column:span 2}.capabilities strong{font-size:14px}.domain small{font-size:11px}.st{font-size:10.5px}
  .attempts li,.capabilities .none{font-size:13px}.domain .attempts small{font-size:11px}
}
@media(max-width:480px){
  body{padding:18px 11px 26px}:root{--pad:16px}.page{box-shadow:2px 3px #f8f2e7,3px 4px #d5c9b3,5px 6px #f4ae3f}
  .heading:has(.map-art) .kicker{max-width:78%}.map-art{width:70px;top:0}
  .seal{font-size:10px}.seal b{display:block}.figures>div{padding-inline:9px}.figures dt{letter-spacing:0}.person{display:grid;grid-template-columns:32px 1fr 9px;gap:4px 9px}
  .person .stamp{margin-left:0}.person .portrait{width:32px;height:32px}.identity small{display:inline;margin-left:7px}.identity b{font-size:14px}
  .first li+li{margin-top:1px}.domain{border-width:1px 0}.domain h3{padding:11px 9px}.capabilities>li{padding:14px 1px}
}
@media(max-width:365px){
  :root{--pad:13px}.map-art{display:none}.heading:has(.map-art) .kicker{max-width:none}
  .meta div{display:block}.seal{flex-wrap:wrap;justify-content:start}
  .stamp.large{font-size:10px}.figures>div{padding-inline:8px}.legend{grid-template-columns:1fr}
}
@media print{
  :root{--pad:12px}body{padding:0;background:#fff;font-size:11pt}.page{max-width:none;border:0;box-shadow:none;background:#fff}
  .clip,.barcode,.directory,.hint,.case input,.person:after,.gaps small:after{display:none}
  .cases,.case,.file,input:not(:checked)+label+.file{display:block}
  .case .person{display:flex;background:transparent;box-shadow:none;break-after:avoid}.person .stamp{margin-left:auto}
  .record{border-left:0}.heading,.first li,.promises li,.findings li,.capabilities>li,.record{break-inside:avoid}
  .gaps a{color:inherit}details::details-content{content-visibility:visible}summary:after{display:none}
}
`;
