
import { formatBRL as brl, formatDate as fd, formatPlain as plain, monthLabel as MN, pad, parseMoney as parse, shiftMonth as shift, today } from "./modules/money.js";
import { calculateMonthlyRewards } from "./modules/rewards.js";
import { loadState, saveState } from "./modules/storage.js";
import {
  cleanDescription as clean,
  decodeStatement as decode,
  normalizeDescription as nkey,
  parcel,
  parseCSV,
  parseSpreadsheetRows,
  parseOFX,
  parseStatementAmount as pamt,
  tagOf,
  transactionLabels as TL
} from "./modules/importers.js";
import { parseXLSX } from "./modules/xlsx.js";

(function(){
var $=function(s){return document.querySelector(s)};
var uid=function(){return Math.random().toString(36).slice(2,9)+Date.now().toString(36)};
var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
var M=function(c){return S.set.hide?"R$ ••••":brl(c)};
/* ===== estado e persistência (IndexedDB) ===== */
var S,ui={tab:"home",month:today().slice(0,7),ft:"all",q:"",sheet:null,f:null,sel:null,del:null,rc:false,bk:"",ms:"",resetText:"",resetError:""};
function seed(){var c=function(n,k){return{id:uid(),name:n,kind:k}};return{v:1,acc:[{id:uid(),name:"Carteira",type:"cash",open:0}],
 cat:["Alimentação","Mercado","Transporte","Moradia","Saúde","Lazer","Educação","Assinaturas","Compras","Outras despesas"].map(function(n){return c(n,"d")}).concat(["Salário","Rendimentos","Outras receitas"].map(function(n){return c(n,"r")})),tx:[],profile:{name:""},set:{hide:false,theme:"auto"}}}
function load(){return loadState()}
function save(){return saveState(S).catch(function(error){console.error("Não foi possível salvar os dados locais.",error);toast("Não foi possível salvar neste navegador. Faça backup.")})}
/* ===== regras financeiras ===== */
function eff(t,a){if(t.type==="i")return t.acc===a?-t.amt:0;if(t.type==="t")return t.acc===a?-t.amt:t.to===a?t.amt:0;if(t.acc!==a)return 0;return t.type==="r"?t.amt:-t.amt}
function bal(a){var ac=S.acc.find(function(x){return x.id===a});return ac.open+S.tx.reduce(function(s,t){return t.status==="paid"?s+eff(t,a):s},0)}
function total(){return S.acc.filter(function(a){return!a.arch}).reduce(function(s,a){return s+bal(a.id)},0)}
function stats(m){var o={rp:0,dp:0,rq:0,dq:0,late:0};S.tx.forEach(function(t){if(t.type==="t"||t.type==="i"||t.date.indexOf(m)!==0)return;o[(t.type==="r"?"r":"d")+(t.status==="paid"?"p":"q")]+=t.amt;if(t.status!=="paid"&&t.date<today())o.late++});return o}
function proj(m){return total()-dueSum(m+"-31")+S.tx.reduce(function(s,t){return t.status!=="paid"&&t.type!=="t"&&!t.card&&t.date<=m+"-31"?s+(t.type==="r"?t.amt:-t.amt):s},0)}
function validate(o){if(!o||o.v!==1||!Array.isArray(o.acc)||!Array.isArray(o.cat)||!Array.isArray(o.tx))return"Arquivo de backup inválido.";
 if(o.profile!==undefined&&(!o.profile||typeof o.profile.name!=="string"||o.profile.name.length>40))return"Perfil inválido no backup.";
 var A={},C={};o.acc.forEach(function(a){A[a.id]=1});o.cat.forEach(function(c){C[c.id]=1});var CD={};(o.card||[]).forEach(function(c){CD[c.id]=1});if(Object.keys(A).length!==o.acc.length)return"Contas duplicadas no backup.";
 for(var i=0;i<o.acc.length;i++)if(!Number.isInteger(o.acc[i].open))return"Saldo inicial inválido.";
 for(var j=0;j<o.tx.length;j++){var t=o.tx[j];if(!Number.isInteger(t.amt)||t.amt<=0)return"Valor inválido em um lançamento.";if(t.card){if(!CD[t.card])return"Lançamento com cartão inexistente.";if(t.type==="i"&&!A[t.acc])return"Pagamento com conta inexistente."}else if(!A[t.acc]||(t.type==="t"&&(!A[t.to]||t.to===t.acc)))return"Lançamento com conta inexistente.";if(t.type!=="t"&&t.type!=="i"&&!C[t.cat])return"Lançamento com categoria inexistente.";if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date))return"Data inválida."}
 if(o.chk&&o.chk!==o.tx.length+":"+o.tx.reduce(function(s,t){return s+t.amt},0))return"Falha na verificação de integridade.";return""}
var HINT=[[/uber|99|combust|posto|gasolina|ônibus|onibus|pedágio/i,"Transporte"],[/mercado|supermerc|feira|padaria/i,"Mercado"],[/netflix|spotify|assinatura|prime|disney/i,"Assinaturas"],[/restaurante|lanche|pizza|ifood|almo/i,"Alimentação"],[/aluguel|condom|luz|água|internet/i,"Moradia"],[/farmác|médico|consulta/i,"Saúde"],[/salário|salario/i,"Salário"]];
function guess(d,k){for(var i=0;i<HINT.length;i++)if(HINT[i][0].test(d)){var c=S.cat.find(function(x){return x.name===HINT[i][1]&&x.kind===k});if(c)return c.id}return""}
/* ===== utilitários de tela ===== */
var cname=function(id){var c=S.cat.find(function(x){return x.id===id});return c?c.name:""};
var aname=function(id){var a=S.acc.find(function(x){return x.id===id});return a?a.name:"?"};
function toast(m){var e=$("#ts");e.innerHTML='<div class="toast">'+esc(m)+"</div>";clearTimeout(toast.t);toast.t=setTimeout(function(){e.innerHTML=""},2400)}
function theme(){var h=document.documentElement;if(S.set.theme==="auto")h.removeAttribute("data-theme");else h.setAttribute("data-theme",S.set.theme)}
function ftest(t){var f=ui.ft;if(f==="all")return true;if(f==="pr")return t.type==="r"&&t.status!=="paid";if(f==="pd")return t.type==="d"&&t.status!=="paid";if(f==="late")return t.status!=="paid"&&t.date<today();return t.type===f}
function filt(){var q=ui.q.toLowerCase();return S.tx.filter(function(t){return t.date.indexOf(ui.month)===0&&ftest(t)&&(!q||(t.desc+" "+cname(t.cat)).toLowerCase().indexOf(q)>-1)}).sort(function(a,b){return b.date.localeCompare(a.date)||b.id.localeCompare(a.id)})}
function row(t){var late=t.status!=="paid"&&t.date<today(),sg=t.type==="d"||t.type==="i"?"-":t.type==="r"?"+":"";
 var sub=t.type==="t"?esc(aname(t.acc))+" → "+esc(aname(t.to)):t.type==="i"?"Pagamento de fatura · "+esc(aname(t.acc)):esc(cname(t.cat))+" · "+(t.card?"💳 "+esc(cardOf(t.card).name):esc(aname(t.acc)));
 return'<button class="row" data-a="sel" data-id="'+t.id+'"><span class="ic">'+(t.type==="t"?"⇄":t.type==="i"?"▤":esc((cname(t.cat)||"?")[0]))+'</span><span class="mid"><b>'+esc(t.desc)+"</b><small>"+sub+(t.status!=="paid"?' · <i class="bd'+(late?" late":"")+'">'+(late?"Atrasado":"Pendente")+"</i>":"")+'</small></span><b class="'+t.type+'">'+sg+M(t.amt)+"</b></button>"}
function list(){var l=filt();if(!l.length)return'<div class="em">Nenhum lançamento neste filtro.<br>Toque em + para registrar.</div>';var h="",d="";l.forEach(function(t){if(t.date!==d){d=t.date;h+='<div class="dh">'+new Date(d+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"long",day:"2-digit",month:"long"})+"</div>"}h+=row(t)});return h}
function head(){return'<div class="top"><button data-a="pm" aria-label="Mês anterior">‹</button><b>'+MN(ui.month)+'</b><button data-a="nm" aria-label="Próximo mês">›</button><button data-a="eye" class="eye" aria-label="Ocultar valores">'+(S.set.hide?"🙈":"👁")+"</button></div>"}
/* ===== telas ===== */
function home(){var s=stats(ui.month),tot=total(),pr=proj(ui.month),res=s.rp-s.dp,cats={};
 var overdueCard=S.card.some(function(c){if(c.arch)return false;var iv=invs(c);return Object.keys(iv).some(function(k){return idue(c,k)<today()&&iv[k].total>iv[k].paid})});
 var rewards=calculateMonthlyRewards(S.tx,s,ui.month,overdueCard);
 S.tx.forEach(function(t){if(t.type==="d"&&t.date.indexOf(ui.month)===0)cats[t.cat]=(cats[t.cat]||0)+t.amt});
 var ce=Object.keys(cats).map(function(k){return[k,cats[k]]}).sort(function(a,b){return b[1]-a[1]}).slice(0,6),mx=ce.length?ce[0][1]:1;
 var ms=[],mm=0;for(var i=5;i>=0;i--){var m=shift(ui.month,-i),x=stats(m);ms.push([m,x.rp,x.dp]);mm=Math.max(mm,x.rp,x.dp)}mm=mm||1;
 return'<div class="welcome"><span class="brandmark">✦</span><div><b>Seu dinheiro, no seu ritmo.</b><small>Pequenos passos também contam.</small></div></div>'+head()+'<div class="hero"><small>Saldo total nas contas</small><div class="big">'+M(tot)+'</div><div class="hero-meta"><div><small>Projeção do mês</small><b>'+M(pr)+'</b></div><div><small>Faturas em aberto</small><b>'+M(openInv())+'</b></div></div></div>'+
 '<div class="g"><button class="k" data-a="go" data-ft="r"><small>Receitas pagas</small><b class="ok">'+M(s.rp)+'</b></button><button class="k" data-a="go" data-ft="d"><small>Despesas pagas</small><b class="bad">'+M(s.dp)+'</b></button>'+
 '<button class="k" data-a="go" data-ft="pr"><small>A receber</small><b>'+M(s.rq)+'</b></button><button class="k" data-a="go" data-ft="pd"><small>A pagar'+(s.late?' · <span class="bad">'+s.late+" atrasado(s)</span>":"")+"</small><b>"+M(s.dq)+"</b></button></div>"+
 '<div class="c"><h3>Resultado do mês</h3><b class="'+(res<0?"bad":"ok")+'" style="font-size:22px">'+M(res)+'</b><br><small style="color:var(--mut)">Taxa de economia: '+(s.rp>0?Math.round(res/s.rp*100)+"%":"–")+"</small></div>"+
 '<section class="reward" aria-label="Conquistas financeiras do mês"><div class="reward-top"><div><div class="reward-title">🏆 Conquistas do mês</div><div class="reward-sub">Hábitos saudáveis merecem reconhecimento.</div></div><span class="xp">'+rewards.xp+' XP</span></div><div class="xpbar" role="progressbar" aria-label="Progresso para o próximo nível" aria-valuenow="'+rewards.progress+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+rewards.progress+'%"></i></div><div class="xp-caption">'+(rewards.maxLevel?"Nível máximo · você mandou bem!":rewards.level+' · '+rewards.remainingXp+' XP para '+rewards.nextLevel)+'</div><div class="badges">'+rewards.badges.map(function(b){return'<div class="badge'+(b.ok?"":" locked")+'"><span class="badge-icon">'+(b.ok?b.icon:"🔒")+'</span><span><b>'+esc(b.name)+(b.ok?" · +"+b.points+" XP":"")+'</b><small>'+esc(b.hint)+'</small></span></div>'}).join("")+"</div></section>"+
 '<div class="c"><h3>Despesas por categoria</h3>'+(ce.length?ce.map(function(e){return'<div class="cb"><span>'+esc(cname(e[0]))+'</span><s style="width:'+Math.max(4,Math.round(e[1]/mx*100))+'%"></s><b>'+M(e[1])+"</b></div>"}).join(""):'<div class="em" style="padding:10px">Sem despesas neste mês.</div>')+"</div>"+
 '<div class="c"><h3>Últimos 6 meses</h3><div class="m6">'+ms.map(function(x){return"<div><u><i style='height:"+Math.round(x[1]/mm*66)+"px;background:var(--ok)'></i><i style='height:"+Math.round(x[2]/mm*66)+"px;background:var(--bad)'></i></u>"+MN(x[0]).slice(0,3)+"</div>"}).join("")+'</div><small style="color:var(--mut)">Verde: receitas pagas · Vermelho: despesas pagas</small></div>'}
function txs(){var fs=[["all","Tudo"],["d","Despesas"],["r","Receitas"],["t","Transf."],["pd","A pagar"],["pr","A receber"],["late","Atrasados"]];
 return head()+'<input id="q" placeholder="Buscar descrição ou categoria" value="'+esc(ui.q)+'" inputmode="search"><div class="ch">'+fs.map(function(f){return'<button data-a="ft" data-v="'+f[0]+'" class="'+(ui.ft===f[0]?"on":"")+'">'+f[1]+"</button>"}).join("")+'</div><div id="list">'+list()+"</div>"}
function accs(){return'<div class="top"><b>Contas</b></div>'+S.acc.filter(function(a){return!a.arch}).map(function(a){return'<button class="k" style="margin-bottom:10px" data-a="eacc" data-id="'+a.id+'"><small>'+esc(a.name)+" · "+({cash:"Dinheiro",bank:"Conta corrente",sav:"Poupança",wal:"Carteira digital",inv:"Investimento"})[a.type]+"</small><b>"+M(bal(a.id))+"</b></button>"}).join("")+
 cardsHtml()+'<button class="btn s" data-a="imp">↓ Importar extrato do banco</button><button class="btn s" data-a="nacc">+ Nova conta</button><button class="btn s" data-a="new" data-t="t">⇄ Transferir entre contas</button>'+
 '<div class="c" style="margin-top:14px"><h3>Em construção</h3><ul><li>Orçamentos, metas e recorrências</li><li>Investimentos e patrimônio</li><li>Relatórios em PDF</li></ul></div>'}
function more(){var o=JSON.stringify(Object.assign({},S,{exp:new Date().toISOString(),chk:S.tx.length+":"+S.tx.reduce(function(s,t){return s+t.amt},0)}));
 var csv="Data;Tipo;Descrição;Categoria;Conta;Destino;Valor;Status\n"+S.tx.slice().sort(function(a,b){return a.date.localeCompare(b.date)}).map(function(t){return[fd(t.date),{r:"Receita",d:"Despesa",t:"Transferência",i:"Pgto. fatura"}[t.type],'"'+t.desc.replace(/"/g,'""')+'"',cname(t.cat),t.card?"Cartão "+cardOf(t.card).name:aname(t.acc),t.to?aname(t.to):"",plain(t.amt),t.status==="paid"?"Pago":"Pendente"].join(";")}).join("\n");
 var li=S.set.lastImp;return'<div class="top"><b>Mais</b></div><div class="c"><h3>Seu perfil</h3><small style="color:var(--mut)">'+(S.profile.name?"Olá, "+esc(S.profile.name)+".":"Adicione um nome para personalizar o Cofre.")+' O perfil fica salvo apenas neste aparelho; não é uma conta nem usa senha.</small><label for="profile-name">Nome ou apelido</label><input id="profile-name" maxlength="40" autocomplete="nickname" value="'+esc(S.profile.name)+'" placeholder="Como podemos te chamar?"><button class="btn s" data-a="profile">Salvar perfil</button></div>'+
 '<div class="c"><h3>Importar extrato</h3><small style="color:var(--mut)">OFX, CSV ou Excel (.xlsx). Pré-visualiza lançamentos e identifica possíveis duplicados antes de importar.</small><button class="btn" data-a="imp">↓ Importar extrato</button>'+(li&&li.ids.length?'<button class="btn '+(ui.undo?"x":"s")+'" data-a="iundo">'+(ui.undo?"Toque de novo: remover "+li.ids.length+" lançamentos":"Desfazer última importação ("+li.ids.length+")")+"</button>":"")+"</div>"+'<div class="c"><div class="sw"><span>Ocultar valores</span><button class="btn s" style="width:auto;margin:0" data-a="eye">'+(S.set.hide?"Ativado":"Desativado")+'</button></div><div class="sw"><span>Aparência</span><button class="btn s" style="width:auto;margin:0" data-a="th">'+({auto:"Automática",light:"Clara",dark:"Escura"})[S.set.theme]+"</button></div></div>"+
 '<div class="c"><h3>Backup completo</h3><small style="color:var(--mut)">Seus dados ficam só neste navegador. Copie o texto abaixo e guarde em um lugar seguro (Notas, e-mail, iCloud).</small><textarea id="bk" rows="4" readonly>'+esc(o)+'</textarea><button class="btn s" data-a="cp" data-w="bk">Copiar backup</button></div>'+
 '<div class="c"><h3>Restaurar backup</h3><textarea id="rs" rows="3" placeholder="Cole aqui o texto do backup">'+esc(ui.bk)+'</textarea><button class="btn '+(ui.rc?"x":"s")+'" data-a="rest">'+(ui.rc?"Toque de novo: isto substitui todos os dados atuais":"Restaurar")+"</button></div>"+
 '<div class="c"><h3>Exportar lançamentos (CSV)</h3><textarea id="csv" rows="3" readonly>'+esc(csv)+'</textarea><button class="btn s" data-a="cp" data-w="csv">Copiar CSV</button></div>'+
 '<div class="c"><h3>Zona de segurança</h3><small style="color:var(--mut)">Apaga seus dados financeiros, seu perfil e suas configurações deste aparelho. Exporte um backup antes: esta ação não tem desfazer.</small><button class="btn x" data-a="reset">Zerar todos os dados</button></div>'}
function cardOf(id){return S.card.find(function(c){return c.id===id})}
function addm(d,k){var p=d.split("-").map(Number),m=p[1]-1+k,y=p[0]+Math.floor(m/12);m=(m%12+12)%12;return y+"-"+pad(m+1)+"-"+pad(Math.min(p[2],new Date(y,m+1,0).getDate()))}
function ikey(c,d){var p=d.split("-").map(Number),y=p[0],m=p[1];if(p[2]>c.close){m++;if(m>12){m=1;y++}}return y+"-"+pad(m)}
function iclose(c,k){return k+"-"+pad(c.close)}
function idue(c,k){var p=k.split("-").map(Number),y=p[0],m=p[1];if(c.due<=c.close){m++;if(m>12){m=1;y++}}return y+"-"+pad(m)+"-"+pad(c.due)}
function invs(c){var o={};S.tx.forEach(function(t){if(t.card!==c.id)return;if(t.type==="i"){var x=o[t.inv]=o[t.inv]||{total:0,paid:0};x.paid+=t.amt}else{var k=ikey(c,t.date),y=o[k]=o[k]||{total:0,paid:0};y.total+=t.type==="d"?t.amt:-t.amt}});return o}
function cuse(c){var iv=invs(c);return Object.keys(iv).reduce(function(s,k){return s+iv[k].total-iv[k].paid},0)}
function openInv(){return S.card.reduce(function(s,c){var iv=invs(c);return s+Object.keys(iv).reduce(function(z,k){return z+Math.max(0,iv[k].total-iv[k].paid)},0)},0)}
function dueSum(lim){return S.card.reduce(function(s,c){var iv=invs(c);return s+Object.keys(iv).reduce(function(z,k){return idue(c,k)<=lim?z+Math.max(0,iv[k].total-iv[k].paid):z},0)},0)}
function okTx(l){var old=S.tx;S.tx=l;var ok=S.card.every(function(c){var iv=invs(c);return Object.keys(iv).every(function(k){return iv[k].paid<=Math.max(0,iv[k].total)})});S.tx=old;return ok}
function istat(c,k,x){return x.total>0&&x.total-x.paid<=0?"Paga":today()>iclose(c,k)?"Fechada":"Aberta"}
function cardsHtml(){var l=S.card.filter(function(c){return!c.arch});return'<div class="top" style="margin-top:18px"><b>Cartões</b></div>'+(l.length?l.map(function(c){var u=cuse(c),k=ikey(c,today()),x=invs(c)[k]||{total:0,paid:0},p=Math.min(100,Math.max(0,Math.round(u/c.limit*100)));return'<button class="k" style="margin-bottom:10px" data-a="card" data-id="'+c.id+'"><small>💳 '+esc(c.name)+'</small><b>'+M(c.limit-u)+'</b> <small style="display:inline">disponível</small><div class="lim" style="margin:8px 0"><i style="width:'+p+'%"></i></div><small>Fatura atual '+M(x.total-x.paid)+' · vence '+fd(idue(c,k))+'</small></button>'}).join(""):'<div class="em" style="padding:12px">Nenhum cartão ainda.</div>')+'<button class="btn s" data-a="ncard">+ Novo cartão</button>'}
function cardview(){var c=cardOf(ui.cid),iv=invs(c),k=ui.ik||ikey(c,today()),x=iv[k]||{total:0,paid:0},rem=x.total-x.paid,u=cuse(c),l=S.tx.filter(function(t){return t.card===c.id&&(t.type==="i"?t.inv===k:ikey(c,t.date)===k)}).sort(function(a,b){return b.date.localeCompare(a.date)||b.id.localeCompare(a.id)});
 return'<div class="top"><button data-a="cb" aria-label="Voltar">‹</button><b style="text-transform:none">💳 '+esc(c.name)+'</b><button data-a="ecard" data-id="'+c.id+'" aria-label="Editar cartão">✎</button></div><div class="hero"><small>Limite disponível</small><div class="big">'+M(c.limit-u)+'</div><div class="bar"><i style="width:'+Math.min(100,Math.max(0,Math.round(u/c.limit*100)))+'%;background:#ff7a84"></i></div><small style="display:block;margin-top:8px">Usado '+M(u)+' de '+M(c.limit)+' · fecha dia '+c.close+', vence dia '+c.due+'</small></div>'+
 '<div class="top"><button data-a="ipm" aria-label="Fatura anterior">‹</button><b style="text-transform:none">Fatura de '+MN(k)+'</b><button data-a="inm" aria-label="Próxima fatura">›</button></div><div class="c"><b style="font-size:22px">'+M(rem)+'</b> <i class="bd">'+istat(c,k,x)+'</i><br><small style="color:var(--mut)">Total '+M(x.total)+' · pago '+M(x.paid)+' · fecha '+fd(iclose(c,k))+' · vence '+fd(idue(c,k))+'</small></div>'+(rem>0?'<button class="btn" data-a="pay">Pagar fatura</button>':"")+'<button class="btn s" data-a="cbuy">+ Nova compra neste cartão</button>'+(l.length?l.map(function(t){return row(t)}).join(""):'<div class="em">Nenhum lançamento nesta fatura.</div>')}
function cform(){var f=ui.f;return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><h3 style="margin:0 0 8px">'+(f.id?"Editar cartão":"Novo cartão")+'</h3><label>Nome</label><input data-k="name" value="'+esc(f.name)+'"><label>Limite</label><input data-k="limit" inputmode="decimal" placeholder="0,00" value="'+esc(f.limit)+'"><label>Dia de fechamento (1 a 28)</label><input data-k="close" inputmode="numeric" value="'+esc(f.close)+'"><label>Dia de vencimento (1 a 28)</label><input data-k="due" inputmode="numeric" value="'+esc(f.due)+'"><label>Conta que paga a fatura</label><select data-k="pay">'+opts(S.acc.filter(function(a){return!a.arch}).map(function(a){return[a.id,a.name]}),f.pay)+'</select><button class="btn" data-a="scard">Salvar cartão</button>'+(f.id?'<button class="btn s" data-a="acard">Arquivar cartão</button>':"")+'<div id="fe" class="bad" style="text-align:center"></div></div></div>'}
function pform(){var f=ui.f;return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><h3 style="margin:0">Pagar fatura de '+MN(f.ik)+'</h3><input class="amt" data-k="amt" inputmode="decimal" value="'+esc(f.amt)+'" aria-label="Valor"><label>Pagar com</label><select data-k="acc">'+opts(S.acc.filter(function(a){return!a.arch}).map(function(a){return[a.id,a.name]}),f.acc)+'</select><label>Data</label><input type="date" data-k="date" value="'+f.date+'"><button class="btn" data-a="spay">Confirmar pagamento</button><div id="fe" class="bad" style="text-align:center"></div></div></div>'}
function saveCard(){var f=ui.f,lm=parse(f.limit),cl=parseInt(f.close),du=parseInt(f.due);if(!f.name.trim())return err("Dê um nome ao cartão.");if(!(lm>0))return err("Informe o limite.");if(!(cl>=1&&cl<=28&&du>=1&&du<=28))return err("Use dias de 1 a 28.");
 if(f.id){var c=cardOf(f.id);if(cl!==c.close&&S.tx.some(function(t){return t.card===c.id}))return err("Não dá para mudar o fechamento de um cartão com lançamentos.");c.name=f.name.trim();c.limit=lm;c.close=cl;c.due=du;c.pay=f.pay}else S.card.push({id:uid(),name:f.name.trim(),limit:lm,close:cl,due:du,pay:f.pay});ui.sheet=null;save().then(function(){render();toast("Cartão salvo")})}
function savePay(){var f=ui.f,c=cardOf(f.cid),x=invs(c)[f.ik]||{total:0,paid:0},a=parse(f.amt);if(!(a>0))return err("Informe o valor do pagamento.");if(a>x.total-x.paid)return err("O valor é maior que o saldo da fatura ("+brl(x.total-x.paid)+").");if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date))return err("Informe a data.");
 S.tx.push({id:uid(),type:"i",card:c.id,inv:f.ik,acc:f.acc,amt:a,date:f.date,status:"paid",desc:"Fatura "+c.name+" · "+MN(f.ik)});ui.sheet=null;save().then(function(){render();toast("Pagamento registrado")})}
function nav(){var t=[["home","◉","Início"],["txs","☰","Lançamentos"],null,["accs","▣","Contas"],["more","⋯","Mais"]];
 return"<nav>"+t.map(function(x){return x?'<button data-a="tab" data-t="'+x[0]+'" class="'+((ui.tab===x[0]||(x[0]==="accs"&&ui.tab==="card"))?"on":"")+'"><div style="font-size:18px">'+x[1]+"</div>"+x[2]+"</button>":'<button class="fab" data-a="new" aria-label="Adicionar lançamento">+</button>'}).join("")+"</nav>"}
function opts(l,v){return l.map(function(x){return'<option value="'+x[0]+'"'+(x[0]===v?" selected":"")+">"+esc(x[1])+"</option>"}).join("")}
function form(){var f=ui.f,ks=f.type==="r"?"r":"d",A=S.acc.filter(function(a){return!a.arch||a.id===f.acc}).map(function(a){return[a.id,a.name]});
 var use={};S.tx.forEach(function(t){use[t.cat]=(use[t.cat]||0)+1});
 var cs=S.cat.filter(function(c){return c.kind===ks}).sort(function(a,b){return(use[b.id]||0)-(use[a.id]||0)});
 return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><div class="seg">'+[["d","Despesa"],["r","Receita"],["t","Transferência"]].map(function(x){return'<button data-a="ty" data-v="'+x[0]+'" class="'+(f.type===x[0]?"on":"")+'">'+x[1]+"</button>"}).join("")+"</div>"+
 '<input class="amt" id="amt" data-k="amt" inputmode="decimal" placeholder="0,00" value="'+esc(f.amt)+'" aria-label="Valor">'+
 '<input data-k="desc" placeholder="Descrição" value="'+esc(f.desc)+'" aria-label="Descrição">'+
 (f.type==="t"?"":'<label>Categoria</label><div class="ch">'+cs.map(function(c){return'<button data-a="cat" data-v="'+c.id+'" class="'+(f.cat===c.id?"on":"")+'">'+esc(c.name)+"</button>"}).join("")+"</div>")+
 "<label>"+(f.type==="t"?"De":"Conta")+'</label><select data-k="acc">'+opts(f.type==="t"?A:A.concat(S.card.filter(function(c){return!c.arch}).map(function(c){return["c:"+c.id,"💳 "+c.name]})),f.card?"c:"+f.card:f.acc)+"</select>"+(f.card&&f.type==="d"&&!f.id?'<label>Parcelas</label><input data-k="np" inputmode="numeric" value="'+(f.np||1)+'">':"")+
 (f.type==="t"?'<label>Para</label><select data-k="to"><option value="">Escolha</option>'+opts(A,f.to)+"</select>":"")+
 '<label>Data</label><input type="date" data-k="date" value="'+f.date+'">'+
 (f.card?"":'<div class="seg"><button data-a="st" data-v="paid" class="'+(f.status==="paid"?"on":"")+'">'+(f.type==="r"?"Recebido":f.type==="t"?"Efetivada":"Pago")+'</button><button data-a="st" data-v="pending" class="'+(f.status==="pending"?"on":"")+'">Pendente</button></div>')+
 '<button class="btn" data-a="save">'+(f.id?"Salvar alterações":"Salvar lançamento")+'</button><div id="fe" class="bad" style="text-align:center"></div></div></div>'}
function detail(){var t=S.tx.find(function(x){return x.id===ui.sel});if(!t)return"";var late=t.status!=="paid"&&t.date<today();
 return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><h3 style="margin:0">'+esc(t.desc)+'</h3><div class="'+t.type+'" style="font-size:28px;font-weight:700;margin:4px 0">'+M(t.amt)+'</div><small style="color:var(--mut)">'+({r:"Receita",d:"Despesa",t:"Transferência",i:"Pagamento de fatura"})[t.type]+" · "+fd(t.date)+" · "+esc(t.type==="t"?aname(t.acc)+" → "+aname(t.to):t.type==="i"?cardOf(t.card).name+" · "+aname(t.acc):cname(t.cat)+" · "+(t.card?"💳 "+cardOf(t.card).name:aname(t.acc)))+" · "+(t.status==="paid"?"Pago":late?"Atrasado":"Pendente")+"</small>"+
 (t.card?'<div style="height:14px"></div>':'<button class="btn" data-a="tg" style="margin-top:14px">'+(t.status==="paid"?"Marcar como pendente":(t.type==="r"?"Marcar como recebido":"Marcar como pago"))+"</button>")+(t.type==="i"?"":'<button class="btn s" data-a="edit">Editar</button><button class="btn s" data-a="dup">Duplicar</button>')+(t.grp?'<button class="btn '+(ui.del==="g"?"x":"s")+'" data-a="delg">'+(ui.del==="g"?"Toque de novo: excluir todas":"Excluir as "+t.of+" parcelas")+"</button>":"")+'<button class="btn '+(ui.del===1?"x":"s")+'" data-a="del">'+(ui.del===1?"Toque de novo para excluir":"Excluir")+"</button></div></div>"}
function accform(){var f=ui.f;return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><h3 style="margin:0 0 8px">'+(f.id?"Editar conta":"Nova conta")+'</h3><label>Nome</label><input data-k="name" value="'+esc(f.name)+'"><label>Tipo</label><select data-k="type">'+opts([["cash","Dinheiro"],["bank","Conta corrente"],["sav","Poupança"],["wal","Carteira digital"],["inv","Investimento"]],f.type)+"</select><label>Saldo inicial</label>"+
 '<input data-k="open" inputmode="decimal" placeholder="0,00" value="'+esc(f.open)+'"><button class="btn" data-a="sacc">Salvar conta</button>'+(f.id?'<button class="btn s" data-a="arch">Arquivar conta</button>':"")+'<div id="fe" class="bad" style="text-align:center"></div></div></div>'}
function resetform(){return'<div class="ov" data-a="close"><div class="sh" data-stop="1"><h3 style="margin:0 0 8px">Zerar todos os dados?</h3><p>Isso apagará contas, cartões, lançamentos, perfil e configurações salvos neste aparelho. A ação não pode ser desfeita. Se precisar, cancele e copie seu backup primeiro.</p><label for="reset-confirm">Digite ZERAR para confirmar</label><input id="reset-confirm" data-reset-confirm autocomplete="off" autocapitalize="characters" value="'+esc(ui.resetText)+'"><div id="fe" class="bad" style="text-align:center">'+esc(ui.resetError)+'</div><button class="btn x" data-a="wipe"'+(ui.resetText==="ZERAR"?"":" disabled")+' >Apagar tudo e restaurar o Cofre</button><button class="btn s" data-a="close">Cancelar</button></div></div>'}
function render(){var b={home:home,txs:txs,accs:accs,more:more,card:cardview}[ui.tab](),sc=$("#ov .sh"),st=sc?sc.scrollTop:0;$("#app").innerHTML=b+nav();$("#ov").innerHTML=ui.sheet==="form"?form():ui.sheet==="det"?detail():ui.sheet==="acc"?accform():ui.sheet==="card"?cform():ui.sheet==="pay"?pform():ui.sheet==="imp"?impform():ui.sheet==="reset"?resetform():"";if(st&&$("#ov .sh"))$("#ov .sh").scrollTop=st}
/* ===== ações ===== */
function newTx(t){var a=S.acc.filter(function(x){return!x.arch})[0].id;ui.f={type:t||"d",amt:"",desc:"",cat:"",acc:a,to:"",date:today(),status:"paid"};ui.sheet="form";ui.sel=null;render();var e=$("#amt");if(e)e.focus()}
function err(m){var e=$("#fe");if(e)e.textContent=m}
function saveForm(){var f=ui.f,amt=parse(f.amt);if(!(amt>0))return err("Informe um valor maior que zero.");if(!/^\d{4}-\d{2}-\d{2}$/.test(f.date))return err("Informe a data.");
 if(f.type==="t"){if(!f.to||f.to===f.acc)return err("Escolha duas contas diferentes.")}else if(!f.cat)return err("Escolha uma categoria.");
 var t={id:f.id||uid(),type:f.type,desc:(f.desc.trim()||(f.type==="t"?"Transferência":cname(f.cat))),amt:amt,date:f.date,acc:f.acc,status:f.status};if(f.type==="t")t.to=f.to;else t.cat=f.cat;if(f.id&&f.grp){t.grp=f.grp;t.n=f.n;t.of=f.of}if(f.card&&f.type!=="t"){t.card=f.card;delete t.acc;t.status="paid"}
 var nl=S.tx.slice(),i=nl.findIndex(function(x){return x.id===t.id}),np=Math.max(1,Math.min(48,parseInt(f.np)||1));if(i>-1)nl[i]=t;else if(t.card&&t.type==="d"&&np>1){var bs=Math.floor(amt/np),rs=amt-bs*np,g=uid();for(var k=0;k<np;k++)nl.push(Object.assign({},t,{id:uid(),grp:g,n:k+1,of:np,amt:bs+(k<rs?1:0),date:addm(f.date,k),desc:t.desc+" ("+(k+1)+"/"+np+")"}))}else nl.push(t);if(!okTx(nl))return err("Isso deixaria uma fatura já paga com valor menor que o pago. Ajuste o pagamento antes.");S.tx=nl;ui.sheet=null;save().then(function(){render();toast("Lançamento salvo")})}
function saveAcc(){var f=ui.f,o=parse(f.open);if(!f.name.trim())return err("Dê um nome à conta.");if(isNaN(o))return err("Saldo inicial inválido.");
 if(f.id){var a=S.acc.find(function(x){return x.id===f.id});a.name=f.name.trim();a.type=f.type;a.open=o}else S.acc.push({id:uid(),name:f.name.trim(),type:f.type,open:o});ui.sheet=null;save().then(function(){render();toast("Conta salva")})}
function copy(id){var e=$("#"+id);e.select();var ok=false;try{ok=document.execCommand("copy")}catch(x){}toast(ok?"Copiado":"Selecione o texto e copie manualmente")}
function saveProfile(){var name=$("#profile-name").value.trim();if(!name)return toast("Informe um nome ou apelido.");if(name.length>40)return toast("Use até 40 caracteres.");
 var next=Object.assign({},S,{profile:{name:name}});saveState(next).then(function(){S=next;render();toast("Perfil salvo neste aparelho")}).catch(function(error){console.error("Não foi possível salvar o perfil local.",error);toast("Não foi possível salvar seu perfil.")})}
function resetAll(){if(ui.resetText!=="ZERAR")return;
 var fresh=seed();fresh.profile={name:""};ui.resetError="";
 saveState(fresh).then(function(){S=fresh;ui.tab="home";ui.month=today().slice(0,7);ui.ft="all";ui.q="";ui.sheet=null;ui.sel=null;ui.resetText="";ui.resetError="";ui.rc=false;theme();render();toast("Dados apagados; o Cofre está pronto para recomeçar.")}).catch(function(error){console.error("Não foi possível zerar os dados locais.",error);ui.resetError="O armazenamento não confirmou a operação. Seus dados atuais foram mantidos.";render()})}
function restore(){var el=$("#rs");ui.bk=el.value;var o;try{o=JSON.parse(ui.bk)}catch(x){return toast("Texto de backup inválido.")}var e=validate(o);if(e)return toast(e);
 if(!ui.rc){ui.rc=true;return render()}ui.rc=false;S={v:1,acc:o.acc,cat:o.cat,tx:o.tx,card:o.card||[],profile:o.profile||{name:""},set:o.set||{hide:false,theme:"auto"}};ui.bk="";theme();save().then(function(){render();toast("Backup restaurado")})}
document.addEventListener("click",function(e){var el=e.target.closest("[data-a]");if(!el)return;if(el.classList.contains("ov")&&e.target.closest("[data-stop]"))return;var a=el.dataset.a,d=el.dataset;
 if(a==="tab"){ui.tab=d.t;ui.ft="all";ui.rc=false;render()}else if(a==="pm"||a==="nm"){ui.month=shift(ui.month,a==="pm"?-1:1);render()}
 else if(a==="eye"){S.set.hide=!S.set.hide;save();render()}else if(a==="th"){S.set.theme={auto:"light",light:"dark",dark:"auto"}[S.set.theme];theme();save();render()}
 else if(a==="go"){ui.ft=d.ft;ui.tab="txs";render()}else if(a==="ft"){ui.ft=d.v;render()}
 else if(a==="new")newTx(d.t);else if(a==="close"){ui.sheet=null;ui.del=null;ui.resetText="";ui.resetError="";render()}
 else if(a==="profile")saveProfile();
 else if(a==="reset"){ui.resetText="";ui.resetError="";ui.sheet="reset";render()}
 else if(a==="wipe")resetAll();
 else if(a==="ty"){ui.f.type=d.v;ui.f.cat="";if(d.v==="t")ui.f.card="";render()}else if(a==="cat"){ui.f.cat=d.v;render()}else if(a==="st"){ui.f.status=d.v;render()}else if(a==="save")saveForm();
 else if(a==="sel"){ui.sel=d.id;ui.del=null;ui.sheet="det";render()}
 else if(a==="tg"){var t=S.tx.find(function(x){return x.id===ui.sel});t.status=t.status==="paid"?"pending":"paid";ui.sheet=null;save().then(function(){render();toast("Status atualizado")})}
 else if(a==="edit"){var t2=S.tx.find(function(x){return x.id===ui.sel});ui.f=Object.assign({to:"",cat:""},t2,{amt:plain(t2.amt)});ui.sheet="form";render()}
 else if(a==="dup"){var t3=S.tx.find(function(x){return x.id===ui.sel});ui.f=Object.assign({to:"",cat:""},t3,{id:undefined,grp:undefined,amt:plain(t3.amt),date:today(),status:"pending"});ui.sheet="form";render()}
 else if(a==="del"){if(!ui.del){ui.del=1;return render()}var nl=S.tx.filter(function(x){return x.id!==ui.sel});if(!okTx(nl)){ui.del=null;return toast("Fatura já paga: remova antes o pagamento.")}S.tx=nl;ui.sheet=null;ui.del=null;save().then(function(){render();toast("Lançamento excluído")})}
 else if(a==="nacc"){ui.f={name:"",type:"bank",open:""};ui.sheet="acc";render()}
 else if(a==="eacc"){var ac=S.acc.find(function(x){return x.id===d.id});ui.f={id:ac.id,name:ac.name,type:ac.type,open:plain(ac.open)};ui.sheet="acc";render()}
 else if(a==="sacc")saveAcc();
 else if(a==="arch"){var id=ui.f.id,n=S.acc.filter(function(x){return!x.arch}).length;if(n<2)return err("Mantenha ao menos uma conta ativa.");if(bal(id)!==0||S.tx.some(function(x){return x.status!=="paid"&&(x.acc===id||x.to===id)}))return err("Zere o saldo e resolva os pendentes antes de arquivar.");S.acc.find(function(x){return x.id===id}).arch=true;ui.sheet=null;save().then(function(){render();toast("Conta arquivada")})}
 else if(a==="delg"){if(ui.del!=="g"){ui.del="g";return render()}var gp=S.tx.find(function(x){return x.id===ui.sel}).grp,nl2=S.tx.filter(function(x){return x.grp!==gp});if(!okTx(nl2)){ui.del=null;return toast("Fatura já paga: remova antes o pagamento.")}S.tx=nl2;ui.sheet=null;ui.del=null;save().then(function(){render();toast("Parcelas excluídas")})}
 else if(a==="ncard"){ui.f={name:"",limit:"",close:"",due:"",pay:S.acc.filter(function(x){return!x.arch})[0].id};ui.sheet="card";render()}
 else if(a==="ecard"){var cd=cardOf(d.id);ui.f={id:cd.id,name:cd.name,limit:plain(cd.limit),close:String(cd.close),due:String(cd.due),pay:cd.pay};ui.sheet="card";render()}
 else if(a==="scard")saveCard();
 else if(a==="acard"){var c9=cardOf(ui.f.id);if(cuse(c9)!==0)return err("Quite a fatura antes de arquivar.");c9.arch=true;ui.sheet=null;ui.tab="accs";save().then(function(){render();toast("Cartão arquivado")})}
 else if(a==="card"){ui.cid=d.id;ui.ik=null;ui.tab="card";render()}else if(a==="cb"){ui.tab="accs";render()}
 else if(a==="ipm"||a==="inm"){ui.ik=shift(ui.ik||ikey(cardOf(ui.cid),today()),a==="ipm"?-1:1);render()}
 else if(a==="pay"){var c8=cardOf(ui.cid),k8=ui.ik||ikey(c8,today()),x8=invs(c8)[k8]||{total:0,paid:0};ui.f={cid:c8.id,ik:k8,amt:plain(x8.total-x8.paid),acc:c8.pay,date:today()};ui.sheet="pay";render()}
 else if(a==="spay")savePay();
 else if(a==="cbuy"){newTx("d");ui.f.card=ui.cid;render()}
 else if(a==="cp")copy(d.w);else if(a==="rest")restore();else impAct(a,d)});
document.addEventListener("input",function(e){var t=e.target;if(t.id==="q"){ui.q=t.value;$("#list").innerHTML=list();return}
 if(t.dataset.resetConfirm!==undefined){ui.resetText=t.value.toUpperCase();var button=$('[data-a="wipe"]');if(button)button.disabled=ui.resetText!=="ZERAR";return}
 if(t.dataset.k&&ui.f&&t.tagName!=="SELECT"){ui.f[t.dataset.k]=t.value;if(t.dataset.k==="desc"&&ui.f.type!=="t"&&!ui.f.cat){var g=guess(t.value,ui.f.type==="r"?"r":"d");if(g){ui.f.cat=g;var ch=document.querySelectorAll('[data-a="cat"]');ch.forEach(function(b){b.classList.toggle("on",b.dataset.v===g)})}}}});
document.addEventListener("change",function(e){var t=e.target;if(impChange(t))return;if(t.dataset.k&&ui.f&&t.tagName==="SELECT"){var v=t.value;if(t.dataset.k==="acc"&&ui.sheet==="form"){if(v.indexOf("c:")===0)ui.f.card=v.slice(2);else{ui.f.card="";ui.f.acc=v}render()}else ui.f[t.dataset.k]=v}});
function learned(d,k){var key=nkey(d),o={};if(!key)return"";S.tx.forEach(function(t){if(t.cat&&nkey(t.desc)===key)o[t.cat]=(o[t.cat]||0)+1});
 var b="",n=0;Object.keys(o).forEach(function(c){var x=S.cat.find(function(y){return y.id===c});if(x&&x.kind===k&&o[c]>n){n=o[c];b=c}});return b}
function impTargets(){return S.acc.filter(function(a){return!a.arch}).map(function(a){return["a:"+a.id,a.name]}).concat(S.card.filter(function(c){return!c.arch}).map(function(c){return["c:"+c.id,"💳 "+c.name]}))}
function analyze(){var I=ui.imp,tg=I.target||"",isC=tg[0]==="c",id=tg.slice(2),pos=0,neg=0,E={},P={};
 I.raw.forEach(function(r){if(tagOf(r.desc)!=="pgcard")r.amt>0?pos++:neg++});var bs=isC?(pos>neg?1:-1):-1;if(I.flip)bs=-bs;I.same=!isC&&(!pos||!neg)&&I.raw.length>3;
 S.tx.forEach(function(t){if(t.ext)E[t.ext]=1;if(!(isC?t.card===id:(!t.card&&(t.acc===id||t.to===id))||(t.type==="i"&&t.acc===id)))return;
  var ty=t.type==="t"?(t.acc===id?"d":"r"):t.type==="i"?"d":t.type,k=ty+"|"+t.amt;(P[k]=P[k]||[]).push({d:t.date,e:!!t.ext})});
 I.rows=tg?I.raw.map(function(r,i){var tag=tagOf(r.desc),out=(r.amt>0?1:-1)===bs,p=isC?parcel(r.desc):null,o={i:i,date:r.date,amt:Math.abs(r.amt),tag:tag,par:p,ext:r.ext,type:out?"d":"r"};
  o.desc=clean(p?r.desc.replace(p.s,""):r.desc,tag,out);o.cat=learned(o.desc,o.type)||guess(o.desc,o.type)||(S.cat.find(function(c){return c.kind===o.type})||{}).id;
  var dup=!!(r.ext&&E[r.ext]);
  if(!dup){var a=P[o.type+"|"+o.amt]||[];for(var j=0;j<a.length;j++)if(!a[j].u&&(a[j].e?a[j].d===o.date:Math.abs(new Date(a[j].d)-new Date(o.date))<=864e5)){a[j].u=1;dup=true;break}}
  if(!dup&&p)dup=S.tx.some(function(t){return t.card===id&&t.n===p.n&&t.of===p.of&&t.amt===o.amt&&nkey(t.desc)===nkey(o.desc)});
  o.dup=dup;o.skip=tag==="pgcard"||(!isC&&tag==="fat"&&out);o.inc=!dup&&!o.skip;if(I.ov[i]!==undefined)o.inc=I.ov[i];if(I.co[i])o.cat=I.co[i];return o}).sort(function(a,b){return b.date.localeCompare(a.date)||b.i-a.i}):[]}
function impform(){var I=ui.imp,h='<div class="ov"><div class="sh" data-stop="1">';
 if(I.stage==="pick")return h+'<h3 style="margin:0 0 6px">Importar extrato ou planilha</h3><small style="color:var(--mut)">Aceita OFX, CSV e Excel (.xlsx). Em planilhas, lê a primeira aba e procura as colunas de data, valor e descrição. A leitura é local, neste aparelho.</small><label class="btn" for="imf" style="margin-top:12px">Escolher arquivo</label><input type="file" id="imf" accept=".ofx,.csv,.xlsx" hidden><div id="fe" class="bad" style="text-align:center"></div><button class="btn s" data-a="imx">Cancelar</button></div></div>';
 var T=impTargets(),n=I.rows.filter(function(r){return r.inc}).length,dp=I.rows.filter(function(r){return r.dup}).length,isC=(I.target||"")[0]==="c";
 var co=function(k,s){return S.cat.filter(function(c){return c.kind===k}).map(function(c){return'<option value="'+c.id+'"'+(c.id===s?" selected":"")+">"+esc(c.name)+"</option>"}).join("")};
 return h+'<h3 style="margin:0">'+esc(I.name)+'</h3><small style="color:var(--mut)">'+I.fmt+" · "+I.raw.length+" linhas lidas · "+n+" selecionadas"+(dp?" · "+dp+" já existiam":"")+'</small><label>Importar para</label><select data-it="1"><option value="">Escolha</option>'+opts(T,I.target)+"</select>"+
 (!T.some(function(x){return x[0][0]==="c"})&&I.meta.kind==="card"?'<div class="wa">Este extrato parece ser de cartão: cadastre o cartão em Contas antes.</div>':"")+
 '<div class="sw"><small style="color:var(--mut)">'+(isC?"Compras lidas como valores "+(I.flip===(I.pos>I.neg)?"negativos":"positivos"):"Saídas lidas como valores "+(I.flip?"positivos":"negativos"))+'</small><button class="btn s" style="width:auto;margin:0;padding:8px 12px" data-a="iflip">⇅ Inverter</button></div>'+
 (I.same?'<div class="wa">Todos os valores têm o mesmo sinal. Se estiver errado, toque em Inverter.</div>':"")+
 (I.rows.length?I.rows.map(function(r){var tg=(r.tag?'<span class="tg">'+esc(TL[r.tag]||r.tag)+"</span>":"")+(r.par?'<span class="tg">Parcela '+r.par.n+"/"+r.par.of+"</span>":"")+(r.dup?'<span class="tg w">Já existe</span>':"")+(r.skip?'<span class="tg w">'+(r.tag==="fat"?"Já contada no cartão":"Já registrada")+"</span>":"");
  return'<div class="ir'+(r.inc?"":" off")+'"><button class="ck'+(r.inc?" on":"")+'" data-a="ict" data-i="'+r.i+'" aria-label="Incluir">'+(r.inc?"✓":"")+'</button><span class="mid"><b>'+esc(r.desc)+"</b><small>"+fd(r.date)+" "+tg+'</small><select data-ir="'+r.i+'">'+co(r.type,r.cat)+'</select></span><b class="'+(r.type==="r"?"r":"d")+'">'+(r.type==="r"?"+":"-")+M(r.amt)+"</b></div>"}).join(""):'<div class="em">Escolha o destino para ver os lançamentos.</div>')+
 '<div id="fe" class="bad" style="text-align:center"></div><button class="btn" data-a="idone"'+(n?"":" disabled")+">Importar "+n+" lançamento"+(n===1?"":"s")+'</button><button class="btn s" data-a="imback">Outro arquivo</button><button class="btn s" data-a="imx">Cancelar</button></div></div>'}
function ingestParsed(o,name,fmt){if(!o||!o.rows.length)return err("Não encontrei lançamentos. Confira se a primeira aba tem colunas de data, valor e descrição.");
 var m=o.meta,k=m.kind||(/fatura|cart[aã]o|credit|card/i.test(name)?"card":"acc"),T=impTargets(),pick=function(c){var x=T.filter(function(t){return t[0][0]===c})[0];return x?x[0]:""},tg=m.acct&&S.set.imap&&S.set.imap[m.acct];
 if(!tg||!T.some(function(t){return t[0]===tg}))tg=T.some(function(t){return t[0]===S.set.lastTarget&&t[0][0]===k[0]})?S.set.lastTarget:pick(k==="card"?"c":"a");m.kind=k;
 ui.imp={stage:"review",name:name,fmt:fmt,raw:o.rows,meta:m,target:tg,flip:false,ov:{},co:{}};analyze();var P=0,N=0;ui.imp.raw.forEach(function(r){r.amt>0?P++:N++});ui.imp.pos=P;ui.imp.neg=N;render()}
function ingest(text,name){var o=null,fmt="OFX";
 if(/<OFX|<STMTTRN|OFXHEADER/i.test(text))o=parseOFX(text);else{o=parseCSV(text);fmt="CSV"}
 if(!o||!o.rows.length)return err("Não encontrei lançamentos. Exporte o extrato em OFX ou CSV no app ou site do banco.");
 ingestParsed(o,name,fmt)}
function readImp(f){if(!f)return;if(f.size>20*1024*1024)return err("O arquivo deve ter até 20 MB.");
 var ext=(f.name.split(".").pop()||"").toLowerCase(),r=new FileReader();r.onload=async function(){try{var bytes=new Uint8Array(r.result,0,Math.min(4,r.result.byteLength)),signature=String.fromCharCode.apply(null,bytes);
  if(signature==="%PDF")return err("PDF não é lido aqui. Exporte a planilha do banco em XLSX ou CSV.");
  if(ext==="xls")return err("O formato antigo .xls não é compatível. Salve a planilha como .xlsx ou CSV.");
  if(ext==="xlsx"){if(signature.slice(0,2)!=="PK")return err("Este arquivo não parece ser uma planilha .xlsx válida.");
   var rows=await parseXLSX(r.result);return ingestParsed(parseSpreadsheetRows(rows),f.name,"XLSX")}
  if(signature.slice(0,2)==="PK")return err("Planilha compactada não reconhecida. Selecione um arquivo .xlsx.");
  if(ext==="ofx"||/<OFX|<STMTTRN|OFXHEADER/i.test(decode(r.result)))return ingest(decode(r.result),f.name);
  if(ext!=="csv")return err("Formato não reconhecido. Escolha um arquivo OFX, CSV ou XLSX.");
  return ingest(decode(r.result),f.name)
 }catch(error){console.error("Falha ao ler o extrato ou planilha.",error);err(error.message||"Não foi possível ler o arquivo.")}};
 r.onerror=function(){err("Não foi possível ler o arquivo.")};r.readAsArrayBuffer(f)}
function doImport(){var I=ui.imp,isC=I.target[0]==="c",id=I.target.slice(2),made=[];
 I.rows.filter(function(r){return r.inc}).forEach(function(r){var t={id:uid(),type:r.type,desc:r.desc,amt:r.amt,date:r.date,status:"paid",cat:r.cat,imp:1};if(r.ext)t.ext=r.ext;if(isC)t.card=id;else t.acc=id;
  if(r.par){var s=nkey(r.desc)+r.par.of+r.amt+addm(r.date,1-r.par.n).slice(0,7),h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;t.grp="g"+Math.abs(h).toString(36);t.n=r.par.n;t.of=r.par.of;t.desc=r.desc+" ("+r.par.n+"/"+r.par.of+")"}made.push(t)});
 if(!made.length)return;var all=S.tx.concat(made);if(!okTx(all))return err("Isso deixaria uma fatura já paga com valor menor que o pago.");
 var e=validate({v:1,acc:S.acc,cat:S.cat,card:S.card,tx:all});if(e)return err(e);
 S.tx=all;S.set.lastImp={ids:made.map(function(t){return t.id}),at:Date.now()};S.set.lastTarget=I.target;if(I.meta.acct){S.set.imap=S.set.imap||{};S.set.imap[I.meta.acct]=I.target}
 ui.month=made.map(function(t){return t.date}).sort().pop().slice(0,7);ui.tab="txs";ui.ft="all";ui.sheet=null;ui.imp=null;save().then(function(){render();toast(made.length+" lançamentos importados")})}
function impAct(a,d){var I=ui.imp;
 if(a==="imp"){ui.imp={stage:"pick"};ui.sheet="imp";render()}else if(a==="imx"){ui.sheet=null;ui.imp=null;render()}else if(a==="imback"){ui.imp={stage:"pick"};render()}
 else if(a==="ict"){var r=I.rows.find(function(x){return x.i===+d.i});r.inc=!r.inc;I.ov[r.i]=r.inc;render()}
 else if(a==="iflip"){I.flip=!I.flip;I.ov={};I.co={};analyze();render()}else if(a==="idone")doImport();
 else if(a==="iundo"){if(!ui.undo){ui.undo=1;return render()}ui.undo=0;var ids={};S.set.lastImp.ids.forEach(function(x){ids[x]=1});var nl=S.tx.filter(function(t){return!ids[t.id]});if(!okTx(nl))return toast("Há pagamento de fatura ligado a essas compras.");S.tx=nl;delete S.set.lastImp;save().then(function(){render();toast("Importação desfeita")})}}
function impChange(t){if(t.id==="imf"){readImp(t.files[0]);t.value="";return true}
 if(t.dataset.it!==undefined){ui.imp.target=t.value;ui.imp.flip=false;ui.imp.ov={};ui.imp.co={};analyze();render();return true}
 if(t.dataset.ir!==undefined){ui.imp.co[t.dataset.ir]=t.value;return true}return false}

if(window.__COFRE_TEST__)window.__COFRE_TEST__({parseOFX:parseOFX,parseCSV:parseCSV,pamt:pamt,tagOf:tagOf,clean:clean,parcel:parcel,ingest:ingest,ui:function(){return ui},decode:decode,doImport:doImport,S:function(){return S}});
load().then(function(s){S=s||seed();S.card=S.card||[];S.profile=S.profile&&typeof S.profile.name==="string"?S.profile:{name:""};if(!s)save();else if(!s.profile)save();theme();render()}).catch(function(error){console.error("Não foi possível carregar os dados locais.",error);$("#app").innerHTML='<div class="c"><h2>Não foi possível abrir seus dados</h2><p>O Cofre não conseguiu acessar o armazenamento deste navegador. Seus dados existentes não foram substituídos.</p></div>'});
})();
