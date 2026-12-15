const section=document.querySelector('.life-exhibit');
const grid=section.querySelector('.exhibit-cards');
const expand=section.querySelector('button');
let expanded=false;
const icons={
  书房:'M2 12h20M4 12v9m16-9v9M6 12V3h5v9M15 12V8h5l-2-4h-2l-2 4h2',
  藏书:'M3 5h4v15H3zm4-2h4v17H7zm6 3 4-1 4 14-4 1z',
  项目:'M3 7h8l2 2h8v11H3zM3 7V4h7l3 3h7v2',
  随笔:'M4 17 17 4l3 3L7 20H4zM14 7l3 3M11 20h10',
  阅读:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14'
};
function element(tag,content){
 const el=document.createElement(tag);
 el.textContent=content;
 return el;
}
function card(item){
 const node=document.createElement('article');
 const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const path=document.createElementNS(mark.namespaceURI,'path');
 mark.setAttribute('viewBox','0 0 24 24');
 mark.setAttribute('aria-hidden','true');
 path.setAttribute('d',icons[item.kind]);
 mark.append(path);
 const head=document.createElement('header');
 head.append(mark,element('span',item.kind),element('time',item.published));
 node.append(head,element('h3',item.title));
 if(item.caption)node.append(element('p',item.caption));
 return node;
}
function render(){
 Array.from(grid.children).forEach((node,i)=>node.hidden=i>=3&&!expanded);
 expand.hidden=grid.childElementCount<=3;
 expand.textContent=expanded?'收起 ↑':'展开全部 ↓';
 expand.setAttribute('aria-expanded',String(expanded));
 section.hidden=!grid.childElementCount;
}
expand.addEventListener('click',()=>{expanded=!expanded;render();});
async function refresh(){
 try{
   const response=await fetch('https://zhiwu-showcase.auroragjsx.workers.dev/v1/exhibit',{
     credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)
   });
   if(!response.ok)throw Error();
   const {items}=await response.json();
   grid.replaceChildren(...items.filter(r=>Object.hasOwn(icons,r.kind)).map(card));
   render();
 }catch{grid.replaceChildren();section.hidden=true;}
}
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
