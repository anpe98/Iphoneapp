// Lova Trading – native iPhone-App (Expo / React Native) mit Twelve Data API
// Setup: siehe Anleitung im Chat. Benötigt: react-native-webview, @react-native-async-storage/async-storage
import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, SafeAreaView, useColorScheme, StatusBar } from "react-native";
import { WebView } from "react-native-webview";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ---- Einstellungen aus deinem Pine-Script (hier anpassen) ----
const SET = { bbLen: 20, bbMult: 2, adrLen: 20, rsiLen: 14, rsLen: 65, vLen: 20, vSuper: 1.5, vHigh: 1.2, vLow: 0.7 };
const INTERVALS = [["15min", "15m"], ["1h", "1h"], ["1day", "Tag"], ["1week", "Woche"]];

// ---- Twelve Data ----
const tm = (v) => (v.length > 10 ? Math.floor(Date.parse(v.replace(" ", "T") + "Z") / 1000) : v);

export default function App() {
  const dark = useColorScheme() === "dark";
  const C = dark
    ? { bg: "#0e1116", fg: "#e8eaed", mut: "#8b93a0", card: "#1a1f27", line: "#2a313c" }
    : { bg: "#ffffff", fg: "#111111", mut: "#667", card: "#f2f3f5", line: "#dfe2e7" };
  const [key, setKey] = useState("");
  const [sym, setSym] = useState("AAPL");
  const [idxSym, setIdxSym] = useState("SPY");
  const [iv, setIv] = useState("1day");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showKey, setShowKey] = useState(false);
  const wv = useRef(null), ready = useRef(false), pending = useRef(null), drwKey = useRef("");

  useEffect(() => {
    AsyncStorage.multiGet(["td_key", "td_sym", "td_idx", "td_iv"]).then((r) => {
      const g = Object.fromEntries(r);
      if (g.td_key) setKey(g.td_key); else setShowKey(true);
      if (g.td_sym) setSym(g.td_sym);
      if (g.td_idx) setIdxSym(g.td_idx);
      if (g.td_iv) setIv(g.td_iv);
    });
  }, []);

  const td = (path, p) =>
    fetch("https://api.twelvedata.com/" + path + "?" + new URLSearchParams({ ...p, apikey: key.trim() })).then((r) => r.json());

  async function series(symbol) {
    const j = await td("time_series", { symbol, interval: iv, outputsize: 600, order: "asc" });
    if (j.status === "error" || !j.values) throw new Error(j.message || "Keine Daten für " + symbol);
    return j.values.map((v) => ({ time: tm(v.datetime), open: +v.open, high: +v.high, low: +v.low, close: +v.close, volume: +(v.volume || 0) }));
  }

  function send(p) {
    const js = "window.setData(" + JSON.stringify(p) + ");true;";
    if (ready.current && wv.current) wv.current.injectJavaScript(js); else pending.current = js;
  }

  async function load() {
    if (!key.trim()) { setShowKey(true); setErr("Bitte Twelve-Data-API-Key eintragen"); return; }
    setBusy(true); setErr("");
    try {
      const S = sym.trim().toUpperCase(), I = idxSym.trim().toUpperCase();
      await AsyncStorage.multiSet([["td_key", key.trim()], ["td_sym", S], ["td_idx", I], ["td_iv", iv]]);
      const bars = await series(S);
      let idx = []; try { idx = await series(I); } catch (e) {}
      // Fundamentaldaten (je nach Twelve-Data-Plan evtl. nicht verfügbar -> N/A)
      let mcap = null, epsA = null, epsE = null;
      try { const st = await td("statistics", { symbol: S }); mcap = Number(st?.statistics?.valuations_metrics?.market_capitalization) || null; } catch (e) {}
      try {
        const ea = await td("earnings", { symbol: S });
        const r = (ea?.earnings || []).find((x) => x.eps_actual != null && x.eps_estimate != null);
        if (r) { epsA = +r.eps_actual; epsE = +r.eps_estimate; }
      } catch (e) {}
      drwKey.current = "drw:" + S + ":" + iv;
      const drw = JSON.parse((await AsyncStorage.getItem(drwKey.current)) || "[]");
      send({ sym: S + " · " + iv, bars, idx, mcap, epsA, epsE, drw, set: SET, theme: C });
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  }

  const onMsg = (e) => {
    const m = JSON.parse(e.nativeEvent.data);
    if (m.type === "ready") { ready.current = true; if (pending.current) wv.current.injectJavaScript(pending.current); pending.current = null; if (key) load(); }
    if (m.type === "drw" && drwKey.current) AsyncStorage.setItem(drwKey.current, JSON.stringify(m.drw));
  };

  const st = makeStyles(C);
  return (
    <SafeAreaView style={[st.root]}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <View style={st.row}>
        <TextInput style={[st.in, { flex: 1 }]} value={sym} onChangeText={setSym} autoCapitalize="characters" autoCorrect={false} placeholder="Symbol (z. B. AAPL)" placeholderTextColor={C.mut} onSubmitEditing={load} />
        <TouchableOpacity style={[st.btn, st.on]} onPress={load}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={st.onT}>Laden</Text>}</TouchableOpacity>
        <TouchableOpacity style={st.btn} onPress={() => setShowKey(!showKey)}><Text style={st.t}>⚙︎</Text></TouchableOpacity>
      </View>
      <View style={st.row}>
        {INTERVALS.map(([v, l]) => (
          <TouchableOpacity key={v} style={[st.btn, iv === v && st.on]} onPress={() => setIv(v)}><Text style={iv === v ? st.onT : st.t}>{l}</Text></TouchableOpacity>
        ))}
      </View>
      {showKey && (
        <View style={st.row}>
          <TextInput style={[st.in, { flex: 2 }]} value={key} onChangeText={setKey} placeholder="Twelve Data API-Key" placeholderTextColor={C.mut} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <TextInput style={[st.in, { flex: 1 }]} value={idxSym} onChangeText={setIdxSym} placeholder="Index (SPY)" placeholderTextColor={C.mut} autoCapitalize="characters" autoCorrect={false} />
        </View>
      )}
      {!!err && <Text style={st.err}>{err}</Text>}
      <WebView ref={wv} originWhitelist={["*"]} source={{ html: HTML }} onMessage={onMsg} javaScriptEnabled bounces={false} style={{ flex: 1, backgroundColor: C.bg }} />
    </SafeAreaView>
  );
}

const makeStyles = (C) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  row: { flexDirection: "row", gap: 6, paddingHorizontal: 10, paddingVertical: 4, alignItems: "center" },
  in: { backgroundColor: C.card, color: C.fg, borderRadius: 10, borderWidth: 1, borderColor: C.line, paddingHorizontal: 10, height: 40, fontSize: 16 },
  btn: { backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, height: 40, justifyContent: "center", alignItems: "center" },
  on: { backgroundColor: "#2962ff", borderColor: "#2962ff" },
  t: { color: C.fg, fontSize: 15 }, onT: { color: "#fff", fontSize: 15 },
  err: { color: "#ff5252", paddingHorizontal: 12, paddingVertical: 2, fontSize: 12 },
});

// ---- Chart (läuft im WebView): Pine-Indikatoren + gestrichelte Linien ----
const HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0;font:13px -apple-system,sans-serif;background:#0e1116;color:#e8eaed;overscroll-behavior:none}
body{display:flex;flex-direction:column}
#wrap{flex:1;position:relative;min-height:0}#chart{position:absolute;inset:0}
#tbl{position:absolute;top:6px;right:56px;z-index:5;pointer-events:none;font-size:11px;line-height:1.35;color:#f59f00;background:rgba(0,0,0,.35);border-radius:6px;padding:3px 6px}
#tools{display:flex;gap:6px;padding:8px;overflow-x:auto}
button{font:inherit;background:var(--card,#1a1f27);color:inherit;border:1px solid var(--line,#2a313c);border-radius:10px;padding:9px 12px;white-space:nowrap}
button.on{background:#2962ff;border-color:#2962ff;color:#fff}
#hint{padding:0 10px 4px;font-size:12px;opacity:.7;min-height:18px}
</style></head><body>
<div id="wrap"><div id="chart"></div><table id="tbl"></table></div>
<div id="hint"></div>
<div id="tools"><button data-m="h">┄ Horizontal</button><button data-m="l">┄ Trendlinie</button><button id="undo">Zurück</button><button id="clr">Alle löschen</button></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/lightweight-charts/4.1.3/lightweight-charts.standalone.production.js"></script>
<script>
var LW=LightweightCharts,$=function(s){return document.querySelector(s)};
var S={bars:[],idx:[],drw:[],set:{}};
var RN=window.ReactNativeWebView;
var chart=LW.createChart($("#chart"),{autoSize:true,rightPriceScale:{borderVisible:false},timeScale:{borderVisible:false,timeVisible:true}});
var candles=chart.addCandlestickSeries({priceLineVisible:false});
function ln(c,w,st){return chart.addLineSeries({color:c,lineWidth:w,lineStyle:st||0,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false})}
var sSma=ln("#2e9d4f",3),sE50=ln("#9c27b0",2),sE21=ln("#e53935",2),sE10=ln("#fb8c00",2),sBu=ln("#2962ff",1,2),sBl=ln("#2962ff",1,2);

function sum(a,i,n){var s=0;for(var j=i-n+1;j<=i;j++)s+=a[j];return s}
function sma(a,n){return a.map(function(_,i){return i<n-1?null:sum(a,i,n)/n})}
function ema(a,n){var o=Array(a.length).fill(null),k=2/(n+1),p=0;for(var i=n-1;i<a.length;i++){p=i===n-1?sum(a,i,n)/n:a[i]*k+p*(1-k);o[i]=p}return o}
function stdev(a,n){var m=sma(a,n);return a.map(function(_,i){if(m[i]==null)return null;var s=0;for(var j=i-n+1;j<=i;j++)s+=Math.pow(a[j]-m[i],2);return Math.sqrt(s/n)})}
function rsi(a,n){var o=Array(a.length).fill(null),g=0,l=0;for(var i=1;i<a.length;i++){var d=a[i]-a[i-1],u=Math.max(d,0),w=Math.max(-d,0);if(i<=n){g+=u;l+=w;if(i===n){g/=n;l/=n}}else{g=(g*(n-1)+u)/n;l=(l*(n-1)+w)/n}if(i>=n)o[i]=l===0?100:100-100/(1+g/l)}return o}

var CL={g:"38,166,91",r:"229,72,77",f:"224,64,251",y:"128,134,139",t:"0,150,136",m:"136,14,79"};
function rg(k,t){return "rgba("+CL[k]+","+(100-t)/100+")"}
function pv(x,avg){var s=S.set,bu=x.close>x.open,be=x.close<x.open,v=x.volume;
 var sup=avg!=null&&v>=avg*s.vSuper,hi=avg!=null&&v>=avg*s.vHigh&&!sup,lo=avg!=null&&v<=avg*s.vLow;
 if(sup)return bu?rg("g",0):be?rg("r",0):rg("f",0);
 if(hi)return bu?rg("g",40):be?rg("r",40):rg("y",40);
 if(lo)return bu?rg("t",60):be?rg("m",60):rg("y",80);
 return bu?rg("g",85):be?rg("r",85):rg("y",85)}
function n2(x){return String(Math.round(x*100)/100)}
function fcap(v){if(v==null)return "N/A";var a=Math.abs(v),u=[[1e12,"T"],[1e9,"B"],[1e6,"M"],[1e3,"K"]].filter(function(z){return a>=z[0]})[0];return u?n2(v/u[0])+u[1]:n2(v)}
function capCat(v){return v==null?"Cap":v>=10e9?"Large Cap":v>=2e9?"Mid Cap":v>=300e6?"Small Cap":"Micro Cap"}

function theme(t){var r=document.documentElement.style;r.setProperty("--card",t.card);r.setProperty("--line",t.line);
 document.documentElement.style.background=t.bg;document.body.style.background=t.bg;document.body.style.color=t.fg;
 chart.applyOptions({layout:{background:{color:t.bg},textColor:t.mut},grid:{vertLines:{color:t.line},horzLines:{color:t.line}}})}

function render(){
 var b=S.bars,s=S.set;if(!b.length){candles.setData([]);return}
 var c=b.map(function(x){return x.close}),vA=sma(b.map(function(x){return x.volume}),s.vLen);
 candles.setData(b.map(function(x,i){var k=pv(x,vA[i]);return{time:x.time,open:x.open,high:x.high,low:x.low,close:x.close,color:k,wickColor:k,borderColor:k}}));
 function sd(se,a){se.setData(b.map(function(x,i){return a[i]==null?{time:x.time}:{time:x.time,value:a[i]}}))}
 sd(sSma,sma(c,200));sd(sE50,ema(c,50));sd(sE21,ema(c,21));sd(sE10,ema(c,10));
 var bs=sma(c,s.bbLen),dv=stdev(c,s.bbLen);
 sd(sBu,bs.map(function(m,i){return m==null?null:m+s.bbMult*dv[i]}));sd(sBl,bs.map(function(m,i){return m==null?null:m-s.bbMult*dv[i]}));
 var n=b.length-1,adr=sma(b.map(function(x){return x.high-x.low}),s.adrLen)[n],rs_=rsi(c,s.rsiLen)[n];
 var im={};S.idx.forEach(function(x){im[x.time]=x.close});
 var i1=im[b[n].time],i0=n-s.rsLen>=0?im[b[n-s.rsLen].time]:null,rs=null;
 if(i1!=null&&i0&&n-s.rsLen>=0)rs=((c[n]/c[n-s.rsLen]-1)-(i1/i0-1))*100;
 var es=S.epsA!=null&&S.epsE!=null&&S.epsE!==0?(S.epsA-S.epsE)/Math.abs(S.epsE)*100:null;
 function col(v){return v==null?"#9aa0a6":v>=0?"#00e676":"#ff5252"}
 function R(a,v,k){return "<tr><td>"+a+"</td><td"+(k?' style="color:'+k+'"':"")+">"+v+"</td></tr>"}
 $("#tbl").innerHTML=R("ADR",adr==null?"N/A":n2(adr))+R("RSI",rs_==null?"N/A":n2(rs_))+R(capCat(S.mcap),fcap(S.mcap))+
  R("Earnings",es==null?"N/A":n2(es)+"%",col(es))+R("EPS (A / E)",es==null?"N/A":n2(S.epsA)+" / "+n2(S.epsE),col(es))+R("RS vs Index",rs==null?"N/A":n2(rs)+"%",col(rs));
}

var DC="#ffb300",mode=null,pend=null,pls=[],tls=[];
function tk(t){return typeof t==="object"?t.year+"-"+String(t.month).padStart(2,"0")+"-"+String(t.day).padStart(2,"0"):t}
function saveD(){RN.postMessage(JSON.stringify({type:"drw",drw:S.drw}))}
function applyDrw(){
 pls.forEach(function(x){candles.removePriceLine(x)});tls.forEach(function(x){chart.removeSeries(x)});pls=[];tls=[];
 S.drw.forEach(function(d){
  if(d.k==="h")pls.push(candles.createPriceLine({price:d.p,color:DC,lineWidth:1,lineStyle:2,axisLabelVisible:true,title:""}));
  else{var se=chart.addLineSeries({color:DC,lineWidth:1,lineStyle:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false});
   se.setData([{time:d.t1,value:d.p1},{time:d.t2,value:d.p2}].sort(function(x,y){return x.time<y.time?-1:1}));tls.push(se)}})}
chart.subscribeClick(function(p){
 if(!mode||!p.point||p.time===undefined)return;
 var pr=candles.coordinateToPrice(p.point.y),t=tk(p.time);if(pr==null)return;
 if(mode==="h"){S.drw.push({k:"h",p:pr});applyDrw();saveD()}
 else if(!pend){pend={t:t,p:pr};$("#hint").textContent="Ersten Punkt gesetzt – jetzt den zweiten Punkt antippen"}
 else{if(pend.t!==t)S.drw.push({k:"l",t1:pend.t,p1:pend.p,t2:t,p2:pr});pend=null;$("#hint").textContent="";applyDrw();saveD()}});
document.querySelectorAll("[data-m]").forEach(function(bt){bt.onclick=function(){
 var m=bt.dataset.m;mode=mode===m?null:m;pend=null;
 document.querySelectorAll("[data-m]").forEach(function(x){x.classList.toggle("on",x.dataset.m===mode)});
 $("#hint").textContent=mode==="h"?"Tippe in den Chart für eine gestrichelte Horizontale":mode==="l"?"Tippe zwei Punkte für eine gestrichelte Trendlinie":""}});
$("#undo").onclick=function(){S.drw.pop();applyDrw();saveD()};
$("#clr").onclick=function(){S.drw=[];applyDrw();saveD()};

window.setData=function(p){S=p;theme(p.theme);render();applyDrw();var n=S.bars.length;
 chart.timeScale().setVisibleLogicalRange({from:Math.max(0,n-130),to:n+5})};
RN.postMessage(JSON.stringify({type:"ready"}));
</script></body></html>`;
