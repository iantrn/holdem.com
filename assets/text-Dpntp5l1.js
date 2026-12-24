import{R as e,V as t}from"./index-FszBdox7.js";import{x as n}from"./clock-cMrAsbdt.js";import{a as r,n as i,r as a}from"./record-IQnvn_KI.js";var o=`Titre : Tirage couleur en grosse blinde
Joueurs : 6
Tapis : 100
Héros : BB Ah9h
Adversaire : BTN KsQd
Tableau : 8h 4h Kc 2s 5h
Actions : f f f r2.5 f c / x b2.75 c / x x / b6 c
Notes : Payer était-il rentable au flop ?`,s=[`titre`,`joueurs`,`tapis`,`heros`,`adversaire`,`tableau`,`actions`,`notes`],c=e=>e.normalize(`NFD`).replace(/\p{M}/gu,``).trim().toLowerCase(),l=100;function u(e,t){let n=/^(\d+(?:[.,]\d+)?)(?:\s*bb)?$/i.exec(e.trim());if(!n)throw new i(`${t} : montant illisible « ${e.trim()} »`);return Math.round(Number(n[1].replace(`,`,`.`))*l)}function d(a){let o=new Map,d=``;for(let[e,t]of a.split(/\r?\n/).entries()){let n=/^\s*([\p{L}]+)\s*:(.*)$/u.exec(t),r=n?c(n[1]):``;if(n&&s.includes(r)){d=r,o.set(r,[...o.get(r)??[],n[2].trim()]);continue}if(d!==`notes`&&(!t.trim()||t.trim().startsWith(`#`)))continue;let a=o.get(d);if(!a||d!==`notes`&&d!==`actions`)throw new i(`Ligne ${e+1} non comprise : « ${t.trim().slice(0,60)} »`);a[a.length-1]+=(d===`notes`?`
`:` `)+t.trim()}let f=e=>{let t=o.get(e)??[];if(t.length>1)throw new i(`« ${e} » apparaît plusieurs fois`);return t[0]??``},p=f(`joueurs`)||`6`;if(!/^[2-6]$/.test(p))throw new i(`Joueurs : indiquez un nombre de 2 à 6`);let m=Number(p),h=Array.from({length:m},(e,t)=>n(t,0,m)),g=e=>{let t=h.indexOf(e.toUpperCase());if(t<0)throw new i(`Position « ${e} » inconnue à ${m} joueurs (${h.join(`, `)})`);return t},_=Array(m).fill(1e4);for(let e of f(`tapis`).split(/[,;](?!\d)/).map(e=>e.trim()).filter(Boolean)){let t=/^([a-z]+)\s+(.+)$/i.exec(e);t&&h.includes(t[1].toUpperCase())?_[g(t[1])]=u(t[2],`Tapis`):_.fill(u(e,`Tapis`))}let v=Array(m).fill(null),y=(n,r)=>{let[a=``,...o]=n.split(/\s+/),s=g(a);if(v[s]!==null)throw new i(`${r} : ${h[s]} est déjà décrit`);let c=t(o.join(``));if(c.length&&c.length!==2)throw new i(`${r} : une main compte deux cartes`);return c.length&&(v[s]=e(c)),s};if(!o.has(`heros`))throw new i(`Ligne « Héros » manquante`);let b=y(f(`heros`),`Héros`);for(let e of o.get(`adversaire`)??[])y(e,`Adversaire`);let x={button:0,smallBlind:l/2,bigBlind:l,stacks:_,holes:v,board:e(t(f(`tableau`)))},S=r(x,f(`actions`).replace(/(\d),(\d)/g,`$1.$2`));return{title:f(`titre`),hero:b,setup:x,actions:S,notes:f(`notes`)}}var f=e=>String(e/l).replace(`.`,`,`);function p(e){let{setup:t,actions:r,hero:i,title:o,notes:u}=e,d=t.stacks.length,p=Array.from({length:d},(e,n)=>(t.button+n)%d),m=e=>n(e,t.button,d),h=l/t.bigBlind,g=t.stacks.map(e=>Math.round(e*h)),_=g.every(e=>e===g[0]),v=[`Titre : ${o.replace(/\s+/g,` `)}`,`Joueurs : ${d}`,`Tapis : ${_?f(g[0]):p.map(e=>`${m(e)} ${f(g[e])}`).join(`; `)}`,`Héros : ${m(i)} ${t.holes[i]??``}`.trimEnd()];for(let e of p)e!==i&&t.holes[e]&&v.push(`Adversaire : ${m(e)} ${t.holes[e]}`);if(t.board&&v.push(`Tableau : ${t.board.match(/../g).join(` `)}`),v.push(`Actions : ${a(t,r)}`),u){let e=e=>/^\s*-{3,}\s*$/.test(e)||s.includes(c(/^\s*(\p{L}+)\s*:/u.exec(e)?.[1]??``)),t=u.split(`
`).map((t,n)=>n>0&&e(t)?`* ${t.trim()}`:t);v.push(`Notes : ${t.join(`
`)}`)}return v.join(`
`)}var m=e=>e.split(`
`).reduce((e,t)=>(/^-{3,}$/.test(t.trim())?e.push([]):e[e.length-1].push(t),e),[[]]).map(e=>e.join(`
`).trim()).filter(Boolean),h=e=>e.join(`

---

`)+`
`;export{m as a,d as i,p as n,h as r,o as t};