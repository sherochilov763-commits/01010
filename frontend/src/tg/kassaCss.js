// Kassa mini-ilovasining ko'rinishi (tasdiqlangan chizma, 02.01.2027). Ranglar Telegramning yorug' / qorong'i holatiga qarab almashadi.
export default `
.ks{--bg:#0d151e;--card:#16212d;--up:#1f2d3b;--ink:#eef5fb;--mu:#9db0c2;--ln:#243343;--in:#74e3a4;--out:#ff9482;--wrb:#33291a;--sel:#6cb4f5;--selt:#08131d;--unb:#1355a8;--G:#0e7646;--R:#c33d27;
  position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;background:var(--bg);color:var(--ink);font:16px/1.45 Onest,system-ui,sans-serif;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent}
.ks.light{--bg:#f2f5f7;--card:#fff;--up:#e6ecf1;--ink:#101b25;--mu:#566878;--ln:#dde5eb;--in:#0c7a45;--out:#c23a24;--wrb:#fdf0d8;--sel:#1b66c9;--selt:#fff;--unb:#8cc6ff}
@media(min-width:620px){.ks{max-width:460px;margin:0 auto}}
.ks *{box-sizing:border-box;min-width:0}
:where(.ks) button,:where(.ks) input{font:inherit;color:inherit}:where(.ks) button{cursor:pointer;border:0;background:none;padding:0;text-align:inherit;touch-action:manipulation}
.ks b,.ks .n{font-variant-numeric:tabular-nums}.ks :focus-visible{outline:2.5px solid var(--sel);outline-offset:2px}
.ks .a{color:var(--in)}.ks .z{color:var(--out)}
.ks-vw{flex:1;min-height:0;display:flex;flex-direction:column;animation:ksin .24s ease-out}@keyframes ksin{from{transform:translateX(18px);opacity:.3}}
.ks-sc{flex:1;overflow-y:auto;overscroll-behavior:contain;padding-bottom:20px}
.ks-hero{position:relative;background:linear-gradient(#123a4c,#0f2a3b 70%);color:#fff;padding:16px 20px 148px;overflow:hidden}
.ks-hero .ch{position:absolute;left:0;right:0;bottom:30px;width:100%;height:140px}
.ks-ht{display:flex;align-items:center;gap:10px;margin-bottom:20px;position:relative}.ks-ht b{flex:1;font-weight:600}
.ks-sw{display:flex;background:rgba(255,255,255,.13);border-radius:12px;padding:3px}.ks-sw button{min-height:38px;padding:0 15px;border-radius:9px;font-weight:600;font-size:14px;color:#d3e3ec}.ks-sw button[aria-pressed=true]{background:#fff;color:#10303f}
.ks-hero small{display:block;font-size:15px;color:#bcd3df;position:relative}
.ks-bal{font-size:clamp(38px,12.4vw,50px);font-weight:800;letter-spacing:-2px;line-height:1.08;white-space:nowrap;position:relative}
.ks-io{display:flex;flex-wrap:wrap;gap:2px 18px;margin-top:8px;font-size:15px;font-weight:600;position:relative}.ks-io i{font-style:normal;font-weight:400;color:#bcd3df}.ks-io .a{color:#8cf0b6}.ks-io .z{color:#ffb0a0}
.ks-act{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:-50px 16px 0}
.ks-act button{height:120px;border-radius:26px;color:#fff;padding:16px 18px;display:flex;flex-direction:column;justify-content:space-between;font-size:22px;font-weight:700;letter-spacing:-.4px;transition:transform .12s}
.ks-act button:active,.ks-g button:active,.ks-kp button:active{transform:scale(.97)}.ks-act svg{width:44px;height:44px}
.ks-act .G{background:linear-gradient(160deg,#17945a,#0b6a3d)}.ks-act .R{background:linear-gradient(160deg,#de5a40,#b93420)}
.ks-op{display:flex;align-items:center;gap:12px;width:calc(100% - 32px);margin:12px 16px 0;background:var(--wrb);border-radius:20px;padding:13px 16px;min-height:66px}
.ks-op>span{flex:1}.ks-op b{display:block;font-weight:700}.ks-op small,.ks-r small,.ks-g small{color:var(--mu);font-size:14px}.ks-op>svg{width:22px;height:22px;flex:none}
.ks-st{display:flex}.ks-st .av{width:38px;height:38px;border:2.5px solid var(--wrb);margin-left:-12px;font-size:14px}.ks-st .av:first-child{margin-left:0}
.ks h2{font-size:20px;letter-spacing:-.4px;margin:24px 20px 12px;font-weight:700;line-height:1.2}
.ks-r{display:flex;align-items:center;gap:13px;padding:10px 20px;width:100%;min-height:64px}
.ks-r>span:not(.s):not(.av){flex:1}.ks-r b{display:block;font-weight:600;line-height:1.3;overflow-wrap:anywhere}.ks-r .s{font-weight:700;white-space:nowrap;font-size:17px;flex:none}.ks-r small{display:block;overflow-wrap:anywhere}
.ks .av{width:46px;height:46px;border-radius:50%;flex:none;display:grid;place-items:center;object-fit:cover;color:#fff;font-weight:700;font-size:17px;overflow:hidden}.ks .av.ic{border-radius:15px}.ks svg.av{display:block}
.ks-nt{color:var(--mu);font-size:14px;text-align:center;margin:18px 20px 0}.ks-nt.l{text-align:left}
.ks nav{display:grid;grid-template-columns:repeat(3,1fr);background:var(--card);border-top:1px solid var(--ln);padding:6px 10px calc(8px + env(safe-area-inset-bottom,0px))}
.ks nav button{min-height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:13px;font-weight:600;color:var(--mu);border-radius:14px;position:relative}
.ks nav svg{width:25px;height:25px}.ks nav button[aria-current=page]{color:var(--ink)}.ks nav button[aria-current=page] svg{stroke-width:2.6}
.ks nav em{position:absolute;top:2px;left:calc(50% + 7px);background:var(--R);color:#fff;font:700 12px/19px Onest,sans-serif;min-width:19px;border-radius:10px;text-align:center;padding:0 5px}
.ks-un{display:flex;align-items:center;gap:10px;margin:0 12px 10px;background:var(--ink);color:var(--bg);border-radius:17px;padding:5px 7px 5px 17px}.ks-un span{flex:1;font-weight:600}.ks-un button{min-height:44px;padding:0 14px;font-weight:700;color:var(--unb)}
.ks-er{margin:0 16px 10px;background:var(--wrb);border-radius:16px;padding:11px 15px;font-weight:600}
.ks-sum{flex:1;min-height:0;display:flex;flex-direction:column;color:#fff}.ks-sum.i{background:var(--G)}.ks-sum.o{background:var(--R)}
.ks-hd{display:flex;align-items:center;gap:8px;padding:10px 12px;min-height:62px}.ks-hd b{flex:1;font-size:17px;font-weight:600}
.ks-bk{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;flex:none}.ks-bk svg{width:26px;height:26px}
.ks-big{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 16px}
.ks-big div{font-size:clamp(42px,15vw,62px);font-weight:800;letter-spacing:-2.5px;line-height:1;white-space:nowrap}.ks-big div.l{font-size:clamp(32px,11vw,46px)}.ks-big p{margin:10px 0 0;color:rgba(255,255,255,.88)}
.ks-kp{background:var(--bg);color:var(--ink);border-radius:30px 30px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.ks-kp button{height:clamp(46px,7.6vh,62px);border-radius:18px;background:var(--card);font-size:26px;font-weight:600;text-align:center;display:grid;place-items:center}.ks-kp button.f{background:none}.ks-kp svg{width:28px;height:28px}
.ks .cta{grid-column:1/-1;width:100%;min-height:58px;border-radius:19px;color:#fff;font-weight:700;font-size:18px;text-align:center}.ks .cta.i{background:var(--G)}.ks .cta.o{background:var(--R)}.ks .cta:disabled{opacity:.42;cursor:default}
.ks-kp .sec.w{grid-column:1/-1;height:52px;min-height:52px;font-size:17px;background:var(--up)}
.ks-bar{color:#fff;padding:10px 12px 14px;display:flex;align-items:center;gap:8px}.ks-bar.i{background:var(--G)}.ks-bar.o{background:var(--R)}
.ks-bar span{flex:1;font-size:26px;font-weight:800;letter-spacing:-.8px;line-height:1.15;white-space:nowrap}.ks-bar small{display:block;font-size:14px;font-weight:500;letter-spacing:0;color:rgba(255,255,255,.9);white-space:normal}
.ks-bar .ed{background:rgba(255,255,255,.18);border-radius:12px;min-height:44px;padding:0 14px;font-weight:600;font-size:14.5px}
.ks-q{font-size:30px;font-weight:700;letter-spacing:-1px;line-height:1.08;margin:20px 20px 14px}
.ks-in{display:block;width:calc(100% - 32px);margin:0 16px 12px;min-height:54px;border-radius:17px;border:1.5px solid var(--ln);background:var(--card);padding:0 17px;font-size:17px}.ks input::placeholder{color:var(--mu)}
.ks-g{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 16px}
.ks-g button{background:var(--card);border-radius:22px;padding:16px 10px 13px;text-align:center;transition:transform .12s;position:relative;border:2px solid transparent}.ks-g button[aria-pressed=true]{border-color:var(--sel)}
.ks-g .av{width:76px;height:76px;margin:0 auto 9px;font-size:27px}.ks-g b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:700;line-height:1.22;overflow-wrap:anywhere}.ks-g small{display:block;margin-top:2px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ks-g small.z{color:var(--out);font-weight:600}
.ks-g .m{position:absolute;top:-9px;left:50%;transform:translateX(-50%);white-space:nowrap;background:var(--sel);color:var(--selt);border-radius:10px;font-size:13px;font-weight:700;padding:2px 9px}
.ks-ty button{display:flex;align-items:center;gap:12px;text-align:left;padding:12px;min-height:78px}.ks-ty .av{width:50px;height:50px;margin:0;border-radius:16px}.ks-ty small{white-space:normal}.ks-ty .w{grid-column:1/-1;min-height:92px}.ks-ty .w .av{width:62px;height:62px;border-radius:19px}.ks-ty .w b{font-size:19px}
.ks-ft{padding:10px 16px calc(14px + env(safe-area-inset-bottom,0px));display:flex;gap:9px;background:var(--bg);border-top:1px solid var(--ln)}.ks-ft .cta{flex:1}
.ks .sec{flex:1;min-height:58px;border-radius:19px;background:var(--up);font-weight:600;text-align:center;padding:0 12px;line-height:1.2}
.ks-ch{display:flex;flex-wrap:wrap;gap:8px;padding:0 16px 14px}.ks-ch button{background:var(--up);border-radius:14px;min-height:46px;padding:0 16px;font-weight:600}
.ks-wh{display:flex;gap:14px;align-items:center;margin:18px 20px 4px}.ks-wh .av{width:72px;height:72px;font-size:25px}.ks-wh b{font-size:22px;letter-spacing:-.5px;line-height:1.15;display:block;overflow-wrap:anywhere}.ks-wh small{font-size:15px;color:var(--mu);white-space:pre-line}
.ks-k3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:8px 16px}.ks-k3 button{background:var(--card);border-radius:20px;min-height:96px;text-align:center;font-weight:700;font-size:18px}
.ks-op2{display:flex;align-items:center;gap:12px;width:calc(100% - 32px);margin:0 16px 10px;background:var(--card);border-radius:20px;padding:14px 16px;min-height:66px}.ks-op2 span{flex:1}.ks-op2 b{display:block;font-weight:600;line-height:1.25}.ks-op2 small{color:var(--mu);font-size:14px}.ks-op2 em{font-style:normal;font-weight:700;white-space:nowrap}
.ks-ok{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;color:#fff;text-align:center;padding:24px 20px calc(18px + env(safe-area-inset-bottom,0px))}.ks-ok.i{background:var(--G)}.ks-ok.o{background:linear-gradient(#154357,#0f2a3b)}
.ks-ok>div:first-child{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding-bottom:16px}
.ks-ok .av{width:112px;height:112px;border:5px solid #fff;font-size:38px}.ks-ok .av.ic{border-radius:34px}
.ks-tk{width:46px;height:46px;border-radius:50%;background:#fff;display:grid;place-items:center;margin:-32px -84px 14px 0;position:relative;animation:kspop .35s ease-out}@keyframes kspop{0%{transform:scale(.2)}70%{transform:scale(1.15)}}
.ks-tk svg{width:27px;height:27px}.ks-ok.i .ks-tk{color:var(--G)}.ks-ok.o .ks-tk{color:var(--R)}
.ks-ok strong{font-size:clamp(34px,11.4vw,44px);font-weight:800;letter-spacing:-1.8px;line-height:1.05}.ks-ok h3{font-size:21px;margin:8px 0 0;font-weight:600;overflow-wrap:anywhere}.ks-ok p{margin:6px 0 0;color:rgba(255,255,255,.92);white-space:pre-line}
.ks-ok .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.ks-ok .two button{min-height:58px;border-radius:19px;font-weight:700;text-align:center;background:rgba(255,255,255,.18)}.ks-ok .two .p{background:#fff;color:#14222d}
.ks-pr{margin:0 0 12px;background:rgba(0,0,0,.18);border-radius:20px;padding:13px 12px}.ks-pr b{display:block;margin-bottom:9px}.ks-pr div{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}.ks-pr button,.ks-pr label{min-height:44px;border-radius:13px;padding:0 13px;font-weight:600;background:rgba(255,255,255,.18);display:inline-flex;align-items:center;position:relative}.ks-pr input{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.ks-oc{background:var(--card);border-radius:24px;margin:0 16px 11px;padding:15px 16px}.ks-oc .ks-r{padding:0 0 13px;min-height:0}.ks-oc .two{display:flex;gap:8px}.ks-oc .two button{flex:1 1 0;min-height:48px;border-radius:15px;background:var(--up);font-weight:600;text-align:center;padding:4px 10px;line-height:1.2}.ks-oc .two .p{background:var(--ink);color:var(--bg)}
.ks-em{text-align:center;padding:60px 30px;color:var(--mu)}.ks-em svg{width:120px;height:120px}.ks-em b{display:block;font-size:22px;color:var(--ink);margin-top:14px}
.ks-mh{display:flex;align-items:center;padding:14px 12px 6px 20px}.ks-mh b{flex:1;font-size:27px;letter-spacing:-.8px;font-weight:700}.ks-mh button:disabled{opacity:.3}
.ks-ms{display:flex;gap:20px;padding:0 20px 14px;font-weight:700;font-size:17px}.ks-ms small{display:block;font-weight:400;font-size:14px;color:var(--mu)}
.ks-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;padding:0 14px}.ks-cal>span{text-align:center;font-size:13px;color:var(--mu);padding-bottom:2px}
.ks-cal button{height:66px;border-radius:15px;background:var(--card);padding:6px 4px 5px;display:flex;flex-direction:column;align-items:center;font-weight:600;font-size:15px;position:relative}
.ks-cal button:disabled{background:none;color:var(--mu);opacity:.6;cursor:default}.ks-cal button.fu{background:none;box-shadow:inset 0 0 0 1.5px var(--ln);color:var(--mu)}.ks-cal button.t{background:var(--ink);color:var(--bg)}.ks-cal button[aria-pressed=true]:not(.t){box-shadow:inset 0 0 0 2px var(--sel)}
.ks-cal i{display:flex;gap:3px;align-items:flex-end;height:25px;margin-top:auto}.ks-cal i u{width:8px;border-radius:3px 3px 1px 1px;display:block}
.ks .gi{background:#28a867}.ks .ro{background:#ea644b}.ks .ye{background:#e5a02c}.ks .pu{background:#9a7be0}.ks .bl{background:#3f8fe0}
.ks-cal s{position:absolute;top:6px;right:5px;width:7px;height:7px;border-radius:50%}.ks-cal s+s{top:16px}.ks-cal q{position:absolute;top:3px;left:6px;font-weight:800;color:#ea644b;quotes:none}
.ks-lg{display:flex;flex-wrap:wrap;gap:4px 16px;padding:11px 20px 0;font-size:13.5px;color:var(--mu)}.ks-lg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}.ks-lg i.c{border-radius:50%}
.ks-dy{display:flex;align-items:baseline;margin:20px 20px 4px}.ks-dy h2{margin:0;flex:1}.ks-dy span{font-weight:700}
.ks-cd{margin:10px 16px 0;background:var(--card);border-radius:20px;padding:14px 16px}.ks-cd b{display:block;font-weight:600;line-height:1.3}.ks-cd p{margin:3px 0 0;color:var(--mu);font-size:14.5px;white-space:pre-line}.ks-cd .ln{display:flex;align-items:center;gap:10px;margin-top:10px}.ks-cd .ln span{flex:1}.ks-cd .ln small{display:block;color:var(--mu);font-size:13.5px}.ks-cd .bt{display:flex;gap:8px;margin-top:11px}.ks-cd .bt button{flex:1}.ks-cd button{min-height:44px;border-radius:13px;background:var(--up);padding:0 14px;font-weight:600;text-align:center}
.ks-al{margin:0 16px 10px;background:var(--card);border-radius:20px;display:flex;gap:12px;align-items:center;padding:11px 13px}.ks-al>span:not(.av){flex:1}.ks-al b{display:block;font-weight:600;line-height:1.25;overflow-wrap:anywhere}.ks-al small{color:var(--mu);font-size:14px}.ks-al input{width:136px;min-height:48px;border-radius:14px;border:1.5px solid var(--ln);background:var(--bg);text-align:right;padding:0 12px;font-weight:700;font-size:17px;font-variant-numeric:tabular-nums}.ks-al input[readonly]{border-color:transparent;background:none}
.ks-gate{flex:1;display:grid;place-items:center;text-align:center;padding:30px;color:var(--mu)}.ks-gate b{display:block;color:var(--ink);font-size:22px;margin-bottom:6px}
@media(prefers-reduced-motion:reduce){.ks *{animation:none!important;transition:none!important}}
`;
