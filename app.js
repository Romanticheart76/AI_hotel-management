const $, constsupabaseurl=,  https://your-project.supabase.co;   = constsupabasekey='sb_publishable_; s=>document.querySelector(s),all=s=>document.querySelectorAll(s);
const setColor=c=>document.documentElement.style.setProperty('--gold',c);
try{const c=localStorage.getItem('color');if(c){setColor(c);$('#color').value=c}}catch(e){}
$('#color').oninput=e=>{setColor(e.target.value);try{localStorage.setItem('color',e.target.value)}catch(x){}};
all('[data-msg]').forEach(b=>b.onclick=e=>{e.preventDefault();alert(b.dataset.msg)});
if($('#q')){const f=()=>{let n=0;all('.hotel').forEach(h=>{h.hidden=!(h.textContent.toLowerCase().includes($('#q').value.trim().toLowerCase())&&+h.dataset.price<=+$('#max').value);if(!h.hidden)n++});$('#none').hidden=n>0};$('#q').oninput=f;$('#max').onchange=f}
if($('#chat'))$('#chat').onsubmit=e=>{e.preventDefault();const add=(t,c)=>{const p=document.createElement('p');p.textContent=t;p.className=c;$('#log').append(p)};const q=$('#msg').value;add(q,'me');const s=q.toLowerCase();add(s.includes('dubai')?'Royal Palm Resort in Dubai, $249 per night.':s.includes('price')?'Sample rooms start at $149 per night.':'This is a demo. document.querySelectorAll('[data-msg^="Login"]').forEach(function (a) {
  var link = a.cloneNode(true);
  link.removeAttribute("data-msg");
  link.setAttribute("href", "login.html");
  a.replaceWith(link);
});Ask about Dubai or price.','');e.target.reset()};
all('.city').forEach(b=>b.onclick=()=>$('#map').src='https://maps.google.com/maps?output=embed&q='+encodeURIComponent(b.textContent));
if($('#plan'))$('#plan').textContent=new URLSearchParams(location.search).get('plan')||'none';
