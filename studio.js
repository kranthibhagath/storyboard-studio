const state={
  dir:null, projectName:"Untitled",
  story:"", chapters:[], characters:[], locations:[], props:[],
  scenes:[], shots:[], layout:2, latestResponse:"",
  selectedCharacterId:null, pendingReferenceCharacterId:null,
  pendingReferenceAsset:null, assetGenerationRunning:false
};
const $=id=>document.getElementById(id);
const defaultProjectName="Untitled";
function on(id,event,handler){
  const el=$(id);
  if(el)el.addEventListener(event.replace(/^on/,""),handler);
  else console.warn(`Storyboard Studio: #${id} not found`);
}
function setText(id,text){
  const el=$(id);
  if(el)el.textContent=text;
}
function setHTML(id,html){
  const el=$(id);
  if(el)el.innerHTML=html;
}
function setStatus(text){setText("status",text)}
function valueOf(id){return $(id)?.value||""}
function icon(name){return `<svg class="icon"><use href="#icon-${name}"></use></svg>`}

async function ensureFolders(){
  for(const n of ["story","characters","locations","props","scenes","storyboard","exports","storyboard/images"])
    await getDirByPath(n);
}
async function getDirByPath(path){
  let d=state.dir;
  for(const part of path.split("/")) d=await d.getDirectoryHandle(part,{create:true});
  return d;
}
async function writeText(dir,name,text){
  const h=await dir.getFileHandle(name,{create:true});
  const w=await h.createWritable(); await w.write(text); await w.close();
}
async function writeJSON(){
  if(!state.dir)return;
  await ensureFolders();
  const data={projectName:state.projectName,version:3,story:state.story,chapters:state.chapters,characters:state.characters.map(assetForStorage),locations:state.locations.map(assetForStorage),props:state.props.map(assetForStorage),scenes:state.scenes,shots:state.shots,layout:state.layout,updatedAt:new Date().toISOString()};
  await writeText(state.dir,"project.json",JSON.stringify(data,null,2));
  await writeText(await getDirByPath("story"),"story.md",state.story||"");
}
async function save(options={}){
  const {syncStoryFromEditor=true}=options;
  if(!state.dir){alert("Select a project folder first.");return}
  if(syncStoryFromEditor)state.story=$("story")?.value||state.story;
  try{
    await writeJSON();
    updateStats();
    setText("projectName",state.projectName);
    setStatus("Saved to PC.");
    return true;
  }catch(e){
    console.error("Storyboard Studio: save failed",e);
    setStatus(`Save failed: ${e.message||"unknown error"}`);
    alert(`Save to PC failed: ${e.message||"unknown error"}`);
    return false;
  }
}
async function load(){
  if(!state.dir)return;
  await ensureFolders();
  let projectStory="";
  try{
    const h=await state.dir.getFileHandle("project.json");
    const p=JSON.parse(await(await h.getFile()).text());
    Object.assign(state,p);
    projectStory=state.story||"";
    normalizeState();
  }catch{}
  await loadCharacterFiles();
  await loadReferencePreviews("locations");
  await loadReferencePreviews("props");
  try{
    const storyDir=await getDirByPath("story");
    const storyFile=await storyDir.getFileHandle("story.md");
    const fileStory=await(await storyFile.getFile()).text();
    state.story=fileStory.trim()?fileStory:projectStory;
  }catch{}
  if($("story"))$("story").value=state.story||"";
  renderAll();
  setStatus("Project loaded.");
}
async function chooseFolder(newOne=false){
  try{
    state.dir=await showDirectoryPicker({mode:"readwrite"});
    state.projectName=state.dir.name||"Storyboard Project";
    if(newOne){
      resetProjectData();
      if($("story"))$("story").value="";
      await save({syncStoryFromEditor:false});
    }else await load();
    updateProjectUI();
  }catch(e){if(e.name!=="AbortError")alert(e.message)}
}
function updateProjectUI(){
  const hasFolder=!!state.dir;
  setText("projectName",hasFolder?state.projectName:"No project");
  setText("sideProject",hasFolder?state.projectName:defaultProjectName);
  setText("sidePath",hasFolder?"Local PC folder":"Select a PC folder");
  setText("storageLabel",hasFolder?state.projectName:"PC folder not selected");
}
function ensureProjectSelected(){
  if(state.dir)return true;
  alert("Select a project folder first.");
  return false;
}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
function ask(label){
  const name=prompt(label+" name:");
  if(!name)return null;
  const description=prompt("Description / visual details:","")||"";
  return {name,title:name,description};
}
function resetProjectData(){
  state.story="";state.chapters=[];state.characters=[];state.locations=[];state.props=[];
  state.scenes=[];state.shots=[];state.layout=2;state.latestResponse="";
  state.selectedCharacterId=null;state.pendingReferenceCharacterId=null;
  state.pendingReferenceAsset=null;state.assetGenerationRunning=false;
}
function uniqueSlug(base,items=state.characters){
  const root=slugify(base);
  const used=new Set(items.map(x=>x.id).filter(Boolean));
  if(!used.has(root))return root;
  let i=2;
  while(used.has(`${root}-${i}`))i++;
  return `${root}-${i}`;
}
function uniqueCharacterId(candidate,index,items=state.characters){
  const base=slugify(candidate||`character-${index+1}`);
  const used=new Set(items
    .filter((_,i)=>i!==index)
    .map(x=>x.id)
    .filter(Boolean));
  if(!used.has(base))return base;
  let i=2;
  while(used.has(`${base}-${i}`))i++;
  return `${base}-${i}`;
}
function normalizeState(){
  const normalized=[];
  state.characters=(state.characters||[]).map((c,i)=>{
    const next=normalizeCharacter(c,i,normalized);
    normalized.push(next);
    return next;
  });
  state.chapters=state.chapters||[];
  state.locations=normalizeSimpleAssets(state.locations||[],"location");
  state.props=normalizeSimpleAssets(state.props||[],"prop");
  state.scenes=state.scenes||[];
  state.shots=state.shots||[];
  state.layout=Number(state.layout)||2;
}
function normalizeSimpleAssets(items,type){
  const normalized=[];
  return items.map((item,index)=>{
    const next={...item};
    next.name=next.name||next.title||`${type} ${index+1}`;
    next.title=next.title||next.name;
    next.description=next.description||"";
    next.id=uniqueSlug(next.id||next.name,normalized);
    normalized.push(next);
    return next;
  });
}
async function fileToDataUrl(file){
  return await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}
async function loadCharacterFiles(){
  if(!state.dir)return;
  const byId=new Map((state.characters||[]).map(c=>[c.id,c]));
  const merged=[];
  try{
    const charactersDir=await getDirByPath("characters");
    for await(const [folderName,handle] of charactersDir.entries()){
      if(handle.kind!=="directory")continue;
      try{
        const fileHandle=await handle.getFileHandle("character.json");
        const character=JSON.parse(await(await fileHandle.getFile()).text());
        const current=byId.get(character.id||folderName)||{};
        const next=normalizeCharacter({...current,...character,id:character.id||folderName},merged.length,merged);
        try{
          const refs=await handle.getDirectoryHandle("references");
          if(next.referenceImagePath&&!next.thumbnailDataUrl){
            const imageHandle=await refs.getFileHandle(projectFileName(next.referenceImagePath));
            next.thumbnailDataUrl=await fileToDataUrl(await imageHandle.getFile());
          }
        }catch{}
        merged.push(next);
        byId.delete(character.id||folderName);
        byId.delete(next.id);
      }catch{}
    }
  }catch{}
  for(const c of byId.values()){
    const next=normalizeCharacter(c,merged.length,merged);
    merged.push(next);
  }
  if(merged.length)state.characters=merged;
}
async function loadReferencePreviews(key){
  if(!state.dir)return;
  const assets=state[key]||[];
  for(const asset of assets){
    if(!asset.referenceImagePath||asset.thumbnailDataUrl)continue;
    try{
      const refs=await getDirByPath(`${key}/${asset.id}/references`);
      const imageHandle=await refs.getFileHandle(projectFileName(asset.referenceImagePath));
      asset.thumbnailDataUrl=await fileToDataUrl(await imageHandle.getFile());
    }catch{}
  }
}
function characterText(c){
  return [
    c.storyDescription||c.description||"",
    c.visualPrompt||"",
    c.clothing?`Clothing: ${c.clothing}`:"",
    c.personality?`Personality: ${c.personality}`:""
  ].filter(Boolean).join(" | ");
}
function assetImage(x){
  return x.thumbnailDataUrl||x.imageDataUrl
    ? `<img src="${x.thumbnailDataUrl||x.imageDataUrl}" alt="">`
    : "<span>Reference image</span>";
}
function assetForStorage(c){
  const {imageDataUrl,thumbnailDataUrl,...stored}=c;
  return stored;
}
function projectFileName(path){
  return path.split("/").filter(Boolean).at(-1)||"reference.png";
}
function removeItem(key,i){if(!ensureProjectSelected())return;state[key].splice(i,1);renderAll();save()}
window.removeItem=removeItem;
function appearanceSummary(c){
  const a=c.appearance||{};
  return [a.face,a.hair,a.eyes,a.body,a.height].filter(Boolean).join(", ") || c.storyDescription || c.description || "Appearance not specified";
}
function relationshipSummary(c){
  return (c.relationships||[])
    .map(x=>`${x.character||"Character"}: ${x.relationship||""}`.trim())
    .filter(Boolean)
    .join("; ") || "Not specified";
}
function renderCharacterBibleSummary(c){
  const box=$("characterBibleSummary");
  if(!box)return;
  const fields=[
    ["Name",c.name],
    ["Role",c.role],
    ["Age",c.age],
    ["Story importance",c.storyImportance],
    ["Appearance",appearanceSummary(c)],
    ["Clothing",c.clothing],
    ["Personality",c.personality],
    ["Relationships",relationshipSummary(c)],
    ["Visual prompt",c.visualPrompt],
    ["Negative prompt",c.negativePrompt]
  ];
  box.innerHTML=fields.map(([label,value])=>`
    <div class="bible-field"><b>${esc(label)}</b><span>${esc(value||"Not specified")}</span></div>
  `).join("");
}
function openCharacterBible(i){
  let c=state.characters[i];
  if(!c)return;
  if(!c.id){
    c=normalizeCharacter(c,i,state.characters);
    state.characters[i]=c;
  }
  state.selectedCharacterId=c.id;
  setText("characterBibleTitle",`${c.name} - Character Bible`);
  renderCharacterBibleSummary(c);
  const editor=$("characterBibleEditor");
  if(editor)editor.value=JSON.stringify(c,null,2);
  $("characterBiblePanel")?.classList.add("active");
}
window.openCharacterBible=openCharacterBible;

function renderChapters(){
  if(!$("chapters"))return;
  $("chapters").innerHTML=state.chapters.length?state.chapters.map((x,i)=>`
    <div class="row-item"><div><b>Chapter ${String(i+1).padStart(2,"0")} - ${esc(x.title||x.name)}</b><small>${esc(x.description||"")}</small></div><button class="btn" data-action="remove" data-key="chapters" data-index="${i}">${icon("x")}<span>Remove</span></button></div>`).join(""):`<div class="empty">No chapters yet.</div>`;
}
function assetCard(x,i,key,type){
  const image=assetImage(x);
  const details=type==="Character"
    ? `${x.role||"Supporting character"} - ${x.age||"Age not specified"}`
    : (x.description||"");
  return `<div class="asset-card">
    <div class="asset-thumb">${image}<span class="shot-number">${type}</span></div>
    <div class="asset-body"><b>${esc(x.name)}</b><p>${esc(details)}</p>
    <div class="asset-actions">
      <button class="btn" data-action="generate-asset" data-key="${key}" data-index="${i}">${icon("image")}<span>Reference</span></button>
      <button class="btn" data-action="remove" data-key="${key}" data-index="${i}">${icon("x")}<span>Remove</span></button>
    </div></div></div>`;
}
window.generateAsset=async function(key,i){
  let x=state[key][i];
  if(!x)return;
  if(key==="characters"&&!x.id){
    x=normalizeCharacter(x,i,state[key]);
    state[key][i]=x;
  }
  if(key!=="characters"&&!x.id){
    state[key]=normalizeSimpleAssets(state[key],key==="locations"?"location":"prop");
    x=state[key][i];
  }
  state.pendingReferenceAsset={key,index:i,id:x.id};
  if(key==="characters")state.pendingReferenceCharacterId=x.id;
  const prompt=assetPrompt(x,key);
  if($("prompt"))$("prompt").value=prompt;show("chatgpt");
  await sendToChat(prompt,true);
}
function characterCard(x,i){
  const image=assetImage(x);
  const details=`${x.role||"Supporting character"} | ${x.age||"Age not specified"} | ${x.storyImportance||"supporting"}`;
  return `<div class="asset-card" data-action="open-character" data-index="${i}">
    <div class="asset-thumb">${image}<span class="shot-number">Character</span></div>
    <div class="asset-body"><b>${esc(x.name)}</b><p>${esc(details)}</p><p>${esc(appearanceSummary(x))}</p>
    <div class="asset-actions">
      <button class="btn" data-action="generate-asset" data-key="characters" data-index="${i}">${icon("image")}<span>Generate Reference</span></button>
      <button class="btn" data-action="remove" data-key="characters" data-index="${i}">${icon("x")}<span>Remove</span></button>
    </div></div></div>`;
}
function renderAssets(){
  if(!$("characters")&&!$("locations")&&!$("props"))return;
  if(!$("characters")||!$("locations")||!$("props")){
    setText("characterCount",state.characters.length);
    setText("locationCount",state.locations.length);
    setText("propCount",state.props.length);
    return;
  }
  $("characters").innerHTML=state.characters.map((x,i)=>characterCard(x,i)).join("")||`<div class="empty">No characters. Add one or analyze your story.</div>`;
  $("locations").innerHTML=state.locations.map((x,i)=>assetCard(x,i,"locations","Location")).join("")||`<div class="empty">No locations.</div>`;
  $("props").innerHTML=state.props.map((x,i)=>assetCard(x,i,"props","Prop")).join("")||`<div class="empty">No props.</div>`;
  setText("characterCount",state.characters.length);setText("locationCount",state.locations.length);setText("propCount",state.props.length);
}
function renderScenes(){
  if(!$("scenes"))return;
  $("scenes").innerHTML=state.scenes.length?state.scenes.map((s,i)=>{
    const sceneShots=state.shots.filter(x=>x.scene===s.title||x.sceneId===s.id);
    return `<div class="scene-card"><div class="scene-top"><span class="scene-number">SCENE ${String(i+1).padStart(2,"0")}</span><button class="btn" data-action="remove" data-key="scenes" data-index="${i}">${icon("x")}<span>Remove</span></button></div><h3>${esc(s.title)}</h3><p>${esc(s.description||"")}</p><div class="shot-list">${sceneShots.length?sceneShots.map((x,j)=>`<div class="shot-line"><b>${String(j+1).padStart(2,"0")}</b><span>${esc(x.title)} - ${esc(x.camera||"cinematic")}</span></div>`).join(""):"<span class=muted>No shots yet.</span>"}</div></div>`
  }).join(""):`<div class="empty">No scenes yet.</div>`;
}
function renderStoryboard(){
  const grid=$("storyboardGrid");
  if(!grid)return;
  grid.className=`storyboard-grid grid-${state.layout}`;
  grid.innerHTML=state.shots.length?state.shots.map((s,i)=>{
    const image=s.imageDataUrl?`<img src="${s.imageDataUrl}" alt="">`:"<span>Shot "+(i+1)+"</span>";
    return `<div class="board-shot"><div class="board-shot-image">${image}<span class="shot-number">${String(i+1).padStart(2,"0")}</span></div><div class="board-shot-body"><b>${esc(s.title)}</b><p>${esc(s.description||"")}</p><button class="btn" data-action="shot-prompt" data-index="${i}">${icon("send")}<span>Prompt</span></button> <button class="btn" data-action="remove" data-key="shots" data-index="${i}">${icon("x")}<span>Remove</span></button></div></div>`
  }).join(""):`<div class="empty">No shots. Analyze your story or add shots manually.</div>`;
  setText("boardCount",`${state.shots.length} shots`);
}
function updateStats(){
  setText("statChapters",state.chapters.length);
  setText("statCharacters",state.characters.length);
  setText("statLocations",state.locations.length);
  setText("statScenes",state.scenes.length);
  setText("statShots",state.shots.length);
  setText("wordCount",`${(($("story")?.value||"").trim().match(/\\S+/g)||[]).length} words`);
}
function renderAll(){renderChapters();renderAssets();renderScenes();renderStoryboard();updateStats();updateProjectUI()}

function show(v){
  document.querySelectorAll(".side").forEach(x=>x.classList.toggle("active",x.dataset.view===v));
  document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));
  $(v+"View")?.classList.add("active");
}
document.querySelectorAll(".side").forEach(x=>x.addEventListener("click",()=>show(x.dataset.view)));
document.querySelectorAll(".quick").forEach(x=>x.addEventListener("click",()=>show(x.dataset.go)));

document.querySelectorAll(".asset-tab").forEach(tab=>tab.addEventListener("click",()=>{
  document.querySelectorAll(".asset-tab").forEach(x=>x.classList.remove("active"));
  document.querySelectorAll(".asset-pane").forEach(x=>x.classList.remove("active"));
  tab.classList.add("active");
  $(`${tab.dataset.asset.slice(0,-1)}AssetPane`)?.classList.add("active");
}));

document.querySelectorAll(".layout-btn").forEach(btn=>btn.addEventListener("click",async()=>{
  if(!ensureProjectSelected())return;
  document.querySelectorAll(".layout-btn").forEach(x=>x.classList.remove("active"));
  btn.classList.add("active");state.layout=Number(btn.dataset.layout);renderStoryboard();await save();
}));

document.addEventListener("click",async event=>{
  const target=event.target.closest("[data-action]");
  if(!target)return;
  const action=target.dataset.action;
  const index=Number(target.dataset.index);

  if(action==="open-character"){
    openCharacterBible(index);
    return;
  }

  if(action==="remove"){
    event.stopPropagation();
    removeItem(target.dataset.key,index);
    return;
  }

  if(action==="generate-asset"){
    event.stopPropagation();
    await window.generateAsset(target.dataset.key,index);
    return;
  }

  if(action==="shot-prompt"){
    event.stopPropagation();
    shotPrompt(index);
    return;
  }

  if(action==="capture-image"){
    event.stopPropagation();
    await captureImage(target.dataset.src);
  }
});

on("openProject","onclick",()=>chooseFolder(false));
on("newProject","onclick",()=>chooseFolder(true));
on("startProject","onclick",()=>chooseFolder(true));
on("saveStory","onclick",async()=>{await save({syncStoryFromEditor:true})});
on("story","oninput",()=>{state.story=valueOf("story");updateStats()});
on("addChapter","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Chapter");if(x){state.chapters.push(x);renderAll();await save()}});
on("addCharacter","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Character");if(x){state.characters.push(normalizeCharacter(x,state.characters.length,state.characters));renderAll();await save()}});
on("addLocation","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Location");if(x){state.locations=normalizeSimpleAssets([...state.locations,x],"location");renderAll();await save()}});
on("addProp","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Prop");if(x){state.props=normalizeSimpleAssets([...state.props,x],"prop");renderAll();await save()}});
on("addScene","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Scene");if(x){state.scenes.push(x);renderAll();await save()}});
on("addShot","onclick",async()=>{if(!ensureProjectSelected())return;const x=ask("Shot");if(x){state.shots.push(x);renderAll();await save()}});
on("closeCharacterBible","onclick",()=>$("characterBiblePanel")?.classList.remove("active"));
on("saveCharacterBible","onclick",saveSelectedCharacterBible);

async function chatTab(){
  const tabs=await chrome.tabs.query({url:["https://chatgpt.com/*","https://chat.openai.com/*"]});
  return tabs[0]||null;
}
async function ensureChatConnector(tabId){
  try{
    await chrome.tabs.sendMessage(tabId,{type:"GET_LATEST_ASSISTANT"});
    return true;
  }catch(e){
    try{
      await chrome.scripting.executeScript({
        target:{tabId},
        files:["chatgpt-connector.js"]
      });
      await new Promise(resolve=>setTimeout(resolve,250));
      return true;
    }catch(injectError){
      console.warn("Storyboard Studio: could not inject ChatGPT connector",injectError);
      return false;
    }
  }
}
async function sendToChat(prompt,submit=true){
  setStatus("Sending to ChatGPT...");
  let tab=await chatTab();
  if(!tab){
    const created=await chrome.tabs.create({url:"https://chatgpt.com/"});
    tab=created;
    setStatus("ChatGPT opened - click Send again after it loads.");
    return false;
  }
  try{
    const connectorReady=await ensureChatConnector(tab.id);
    if(!connectorReady)throw new Error("ChatGPT connector injection failed");
    const r=await chrome.tabs.sendMessage(tab.id,{type:"PUT_PROMPT",prompt});
    if(!r?.ok){await navigator.clipboard.writeText(prompt);setStatus("ChatGPT composer not detected.");alert(`${r?.reason||"ChatGPT composer not detected."} Prompt copied to clipboard.`);return false}
    await chrome.tabs.update(tab.id,{active:true});
    if(submit){
      const submitted=await chrome.tabs.sendMessage(tab.id,{type:"SUBMIT_PROMPT"});
      if(!submitted?.ok){
        await navigator.clipboard.writeText(prompt);
        setStatus("Prompt filled, but ChatGPT did not submit.");
        alert(`${submitted?.reason||"ChatGPT send button was not available."} Prompt copied to clipboard.`);
        return false;
      }
    }
    setStatus(submit?"Prompt submitted to ChatGPT":"Prompt sent to ChatGPT");
    return true;
  }catch(e){
    console.warn("Storyboard Studio: ChatGPT send failed",e);
    await navigator.clipboard.writeText(prompt);
    setStatus(`ChatGPT connector unavailable: ${e.message||"unknown error"}`);
    alert(`ChatGPT connector unavailable: ${e.message||"unknown error"}. Prompt copied to clipboard.`);
    return false
  }
}
function assetPrompt(x,key){
  if(key==="characters"){
    return `Create a production-quality CHARACTER REFERENCE IMAGE for this exact character.

CHARACTER NAME:
${x.name}

ROLE:
${x.role||""}

AGE:
${x.age||"not specified"}

GENDER:
${x.gender||"not specified"}

APPEARANCE:
Skin: ${x.appearance?.skin||""}
Face: ${x.appearance?.face||""}
Eyes: ${x.appearance?.eyes||""}
Hair: ${x.appearance?.hair||""}
Facial hair: ${x.appearance?.facialHair||""}
Body: ${x.appearance?.body||""}
Height: ${x.appearance?.height||""}

CLOTHING:
${x.clothing||""}

PERSONALITY:
${x.personality||""}

VISUAL PROMPT:
${x.visualPrompt||""}

NEGATIVE PROMPT:
${x.negativePrompt||""}

Create a clean full-body or three-quarter reference suitable for maintaining identity across a cinematic animated story. Keep face, hairstyle, proportions, clothing and defining features consistent. No text, captions, labels, borders or watermark.`;
  }

  const context=key==="locations"?"location":"prop";
  return `Create a production-quality visual reference image for this ${context}.

NAME:
${x.name}

DESCRIPTION:
${x.description||""}

Use a detailed cinematic presentation suitable as a continuity reference. No text, captions, borders or watermark.`;
}
function buildAnalysisPrompt(){
  return buildCharacterExtractionPrompt();
}
async function importChat(){
  const tab=await chatTab();
  if(!tab){alert("Open your story conversation in ChatGPT first.");return}
  try{
    const connectorReady=await ensureChatConnector(tab.id);
    if(!connectorReady)throw new Error("ChatGPT connector injection failed");
    const r=await chrome.tabs.sendMessage(tab.id,{type:"GET_CONVERSATION"});
    if(r?.text){
      if($("story"))$("story").value=r.text;
      state.story=r.text;
      if(state.dir)await save();
      else alert("Visible ChatGPT conversation imported. Select a project folder to save it to your PC.");
      if(state.dir)alert("Visible ChatGPT conversation imported and saved.");
    }
    else alert("No visible conversation text found.");
  }catch(e){alert("Reload ChatGPT and try again.")}
}
on("importChat","onclick",importChat);
on("importConversation","onclick",()=>{show("script");importChat()});
on("analyzeStory","onclick",async()=>{
  if(!valueOf("story").trim()){
    alert("First import or paste your story.");
    show("script");
    return;
  }
  const p=buildAnalysisPrompt();if($("prompt"))$("prompt").value=p;show("chatgpt");await sendToChat(p,true)
});
on("sendPrompt","onclick",()=>sendToChat(valueOf("prompt"),true));
on("openChat","onclick",()=>chrome.tabs.create({url:"https://chatgpt.com/"}));
on("copyPrompt","onclick",async()=>{
  await navigator.clipboard.writeText($("prompt")?.value||"");
  setHTML("copyPrompt",`${icon("copy")}<span>Copied</span>`);
  setTimeout(()=>setHTML("copyPrompt",`${icon("copy")}<span>Copy</span>`),1000)
});

on("readResponse","onclick",async()=>{
  const tab=await chatTab();
  if(!tab){alert("No ChatGPT tab found.");return}
  try{
    const connectorReady=await ensureChatConnector(tab.id);
    if(!connectorReady)throw new Error("ChatGPT connector injection failed");
    const r=await chrome.tabs.sendMessage(tab.id,{type:"GET_LATEST_ASSISTANT"});
    state.latestResponse=r?.text||"";
    setText("response",state.latestResponse||"No response found.");
    if(r?.status&&!r.status.assistantMessageCount){
      setStatus("No assistant message nodes detected in ChatGPT.");
    }
    if(state.latestResponse.includes("CHARACTER_JSON_START")){
      setText("characterExtractionStatus","Character JSON detected - ready to import");
    }
  }catch(e){
    console.warn("Storyboard Studio: read response failed",e);
    setStatus(`Could not read ChatGPT response: ${e.message||"unknown error"}`);
    alert(`Reload ChatGPT and try again. ${e.message||""}`.trim())
  }
});
function slugify(value){
  return String(value||"character").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"") || "character";
}

function extractMarkedJSON(text,startMarker,endMarker){
  const a=text.indexOf(startMarker);
  const b=text.indexOf(endMarker);
  if(a<0||b<0||b<=a)return null;
  let raw=text.slice(a+startMarker.length,b).trim();
  raw=raw.replace(/^```(?:json)?\s*/i,"").replace(/```$/,"").trim();
  const start=raw.indexOf("{");
  const end=raw.lastIndexOf("}");
  if(start<0||end<0||end<=start)throw new Error("JSON object is missing between markers");
  return JSON.parse(raw.slice(start,end+1));
}

function normalizeCharacter(c,index,all=state.characters){
  const a=c.appearance||{};
  const existingId=uniqueCharacterId(c.id||c.name,index,all);
  return {
    id:existingId,
    name:c.name||`Character ${index+1}`,
    role:c.role||"",
    storyImportance:c.storyImportance||"supporting",
    age:c.age??"",
    gender:c.gender||"",
    species:c.species||"human",
    appearance:{
      skin:a.skin||"",face:a.face||"",eyes:a.eyes||"",hair:a.hair||"",
      facialHair:a.facialHair||"",body:a.body||"",height:a.height||""
    },
    clothing:c.clothing||"",
    personality:c.personality||"",
    relationships:Array.isArray(c.relationships)?c.relationships:[],
    storyDescription:c.storyDescription||c.description||"",
    visualPrompt:c.visualPrompt||"",
    negativePrompt:c.negativePrompt||"text, captions, watermark, duplicate person, distorted face, extra fingers, inconsistent identity",
    referenceImagePath:c.referenceImagePath||"",
    imageDataUrl:c.imageDataUrl||"",
    thumbnailDataUrl:c.thumbnailDataUrl||""
  };
}

async function saveCharacterFiles(){
  if(!state.dir)return;
  const charactersDir=await getDirByPath("characters");
  for(const c of state.characters){
    const folder=await charactersDir.getDirectoryHandle(c.id||slugify(c.name),{create:true});
    await folder.getDirectoryHandle("references",{create:true});
    const next=JSON.stringify(assetForStorage(c),null,2);
    let current="";
    try{
      const existing=await folder.getFileHandle("character.json");
      current=await(await existing.getFile()).text();
    }catch{}
    if(current!==next)await writeText(folder,"character.json",next);
  }
}

async function saveSelectedCharacterBible(){
  const editor=$("characterBibleEditor");
  if(!editor||!state.selectedCharacterId)return;
  try{
    const index=state.characters.findIndex(c=>c.id===state.selectedCharacterId);
    if(index<0){alert("Character no longer exists.");return}
    const next=normalizeCharacter(JSON.parse(editor.value),index,state.characters);
    next.referenceImagePath=next.referenceImagePath||state.characters[index].referenceImagePath||"";
    next.imageDataUrl=next.imageDataUrl||state.characters[index].imageDataUrl||"";
    next.thumbnailDataUrl=next.thumbnailDataUrl||state.characters[index].thumbnailDataUrl||"";
    state.characters[index]=next;
    state.selectedCharacterId=next.id;
    await saveCharacterFiles();
    await save();
    renderAll();
    openCharacterBible(index);
    alert("Character Bible saved.");
  }catch(e){
    alert("Could not save Character Bible JSON: "+e.message);
  }
}

async function applyCharacterJSON(text){
  const p=extractMarkedJSON(text,"CHARACTER_JSON_START","CHARACTER_JSON_END");
  if(!p)return false;
  if(!state.dir)throw new Error("Select a project folder before importing character files");
  if(!Array.isArray(p.characters))throw new Error("characters array is missing");

  const normalized=[];
  state.characters=p.characters.map((c,i)=>{
    const next=normalizeCharacter(c,i,normalized);
    normalized.push(next);
    return next;
  });
  await saveCharacterFiles();
  await save();
  renderAll();
  show("assets");
  document.querySelectorAll(".asset-tab").forEach(x=>x.classList.remove("active"));
  document.querySelectorAll(".asset-pane").forEach(x=>x.classList.remove("active"));
  document.querySelector('.asset-tab[data-asset="characters"]')?.classList.add("active");
  $("characterAssetPane")?.classList.add("active");
  setText("characterExtractionStatus",`${state.characters.length} characters extracted`);
  return true;
}

on("applyJSON","onclick",async()=>{
  const t=state.latestResponse||$("response")?.textContent;
  if(!t){alert("Read the latest ChatGPT response first.");return}
  try{
    if(await applyCharacterJSON(t)){
      alert(`${state.characters.length} characters extracted and saved to the PC project.`);
      return;
    }
    const a=t.indexOf("STORYBOARD_JSON_START"),b=t.indexOf("STORYBOARD_JSON_END");
    if(a<0||b<0){alert("No character or storyboard JSON markers found.");return}
    const p=JSON.parse(t.slice(a+"STORYBOARD_JSON_START".length,b).trim());
    state.projectName=p.projectTitle||state.projectName;
    state.chapters=p.chapters||[];
    const normalized=[];
    state.characters=(p.characters||[]).map((c,i)=>{
      const next=normalizeCharacter(c,i,normalized);
      normalized.push(next);
      return next;
    });
    state.locations=normalizeSimpleAssets(p.locations||[],"location");
    state.props=normalizeSimpleAssets(p.props||[],"prop");
    state.scenes=p.scenes||[];
    state.shots=p.shots||[];
    await saveCharacterFiles();
    await save();
    renderAll();
    show("storyboard");
    alert("Storyboard imported.");
  }catch(e){alert("Could not parse ChatGPT JSON: "+e.message)}
});

on("generateScenes","onclick",async()=>{
  const prompt=`Using the story and existing visual bible below, create or refine cinematic scenes and shots. Return ONLY JSON between STORYBOARD_JSON_START and STORYBOARD_JSON_END using the same schema.

STORY:
${valueOf("story")}

CHARACTERS:
${state.characters.map(x=>x.name+": "+characterText(x)).join("\\n")}

LOCATIONS:
${state.locations.map(x=>x.name+": "+x.description).join("\\n")}

Create at least 5 shots per scene unless the story clearly needs fewer. Include camera, lighting, action, characters and location.`;
  if($("prompt"))$("prompt").value=prompt;show("chatgpt");await sendToChat(prompt,true);
});
function buildCharacterExtractionPrompt(){
  return `Analyze the story below and extract EVERY important recurring or named character.

Do NOT create locations, props, scenes or shots yet.
Do NOT invent major characters that are not supported by the story.
If an age or visual detail is not stated, infer a reasonable value only when the story provides enough context; otherwise use "not specified".

Return ONLY valid JSON between CHARACTER_JSON_START and CHARACTER_JSON_END.

Schema:
{
  "characters": [
    {
      "id": "stable-kebab-case-id",
      "name": "",
      "role": "",
      "storyImportance": "main|supporting|minor",
      "age": "",
      "gender": "",
      "species": "human",
      "appearance": {
        "skin": "",
        "face": "",
        "eyes": "",
        "hair": "",
        "facialHair": "",
        "body": "",
        "height": ""
      },
      "clothing": "",
      "personality": "",
      "relationships": [
        {"character": "", "relationship": ""}
      ],
      "storyDescription": "",
      "visualPrompt": "",
      "negativePrompt": "text, captions, watermark, duplicate person, distorted face, extra fingers, inconsistent identity"
    }
  ]
}

Rules:
1. Preserve names exactly when known.
2. Separate different people even when titles such as mother, father, prince or king are used.
3. Do not merge different characters.
4. Make visualPrompt detailed enough for a future reference image.
5. Do not put scene actions or camera directions in visualPrompt.
6. Keep visual identity stable for later shots.
7. Return JSON only between the required markers.

STORY:
${valueOf("story")}`;
}

async function extractCharacters(){
  const story=valueOf("story").trim();
  if(!story){
    alert("First import or paste your story.");
    show("script");
    return;
  }
  const prompt=buildCharacterExtractionPrompt();
  if($("prompt"))$("prompt").value=prompt;
  setText("characterExtractionStatus","Sending story to ChatGPT...");
  show("chatgpt");
  const sent=await sendToChat(prompt,true);
  setText("characterExtractionStatus",sent
    ?"Waiting for ChatGPT response..."
    :"Prompt copied / manual fallback");
}
on("extractCharacters","onclick",extractCharacters);
on("extractCharactersInline","onclick",extractCharacters);

function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
async function listChatImages(tab){
  const connectorReady=await ensureChatConnector(tab.id);
  if(!connectorReady)throw new Error("ChatGPT connector injection failed");
  const r=await chrome.tabs.sendMessage(tab.id,{type:"LIST_IMAGES"});
  return r?.images||[];
}
async function captureImageDataUrl(tab,src){
  const connectorReady=await ensureChatConnector(tab.id);
  if(!connectorReady)throw new Error("ChatGPT connector injection failed");
  const r=await chrome.tabs.sendMessage(tab.id,{type:"CAPTURE_IMAGE",src});
  if(!r?.ok)throw new Error(r?.error||"Could not capture generated image");
  return r.dataUrl;
}
async function waitForNewChatImage(tab,beforeSrcs,timeout=240000){
  const start=Date.now();
  while(Date.now()-start<timeout){
    const images=await listChatImages(tab);
    const next=[...images].reverse().find(img=>img.src&&!beforeSrcs.has(img.src));
    if(next)return next;
    setText("characterExtractionStatus",`Waiting for ChatGPT image... ${Math.ceil((timeout-(Date.now()-start))/1000)}s`);
    await wait(5000);
  }
  throw new Error("Timed out waiting for a new ChatGPT image");
}
async function saveAssetReference(key,index,dataUrl){
  const asset=state[key]?.[index];
  if(!asset)throw new Error("Asset no longer exists");
  if(!asset.id){
    if(key==="characters")state[key][index]=normalizeCharacter(asset,index,state[key]);
    else state[key]=normalizeSimpleAssets(state[key],key==="locations"?"location":"prop");
  }
  const next=state[key][index];
  const blob=await (await fetch(dataUrl)).blob();
  const filename=`${Date.now()}-reference.png`;
  const h=await getDirByPath(`${key}/${next.id}/references`);
  const fh=await h.getFileHandle(filename,{create:true});
  const w=await fh.createWritable();await w.write(blob);await w.close();
  next.referenceImagePath=`${key}/${next.id}/references/${filename}`;
  next.thumbnailDataUrl=dataUrl;
  if(key==="characters")await saveCharacterFiles();
  await save({syncStoryFromEditor:false});
  renderAssets();
}
function buildAssetGenerationQueue(){
  return [
    ...state.characters.map((asset,index)=>({key:"characters",index,asset,type:"Character"})),
    ...state.locations.map((asset,index)=>({key:"locations",index,asset,type:"Location"})),
    ...state.props.map((asset,index)=>({key:"props",index,asset,type:"Prop"}))
  ].filter(item=>!item.asset.referenceImagePath&&!item.asset.thumbnailDataUrl&&!item.asset.imageDataUrl);
}
async function generateAllAssetImages(){
  if(!ensureProjectSelected())return;
  if(state.assetGenerationRunning){
    alert("Reference generation is already running.");
    return;
  }
  const queue=buildAssetGenerationQueue();
  if(!queue.length){
    alert("All characters, locations and props already have reference images.");
    return;
  }
  let tab=await chatTab();
  if(!tab){
    tab=await chrome.tabs.create({url:"https://chatgpt.com/"});
    setText("characterExtractionStatus","ChatGPT opened. Click Generate all references again after it loads.");
    show("chatgpt");
    return;
  }
  state.assetGenerationRunning=true;
  try{
    show("chatgpt");
    for(let i=0;i<queue.length;i++){
      const item=queue[i];
      const current=state[item.key][item.index];
      if(!current)continue;
      const before=new Set((await listChatImages(tab)).map(img=>img.src));
      const prompt=assetPrompt(current,item.key);
      if($("prompt"))$("prompt").value=prompt;
      setText("characterExtractionStatus",`Generating ${i+1}/${queue.length}: ${item.type} - ${current.name}`);
      const sent=await sendToChat(prompt,true);
      if(!sent)throw new Error(`Could not send prompt for ${current.name}`);
      const image=await waitForNewChatImage(tab,before);
      const dataUrl=await captureImageDataUrl(tab,image.src);
      await saveAssetReference(item.key,item.index,dataUrl);
      setText("characterExtractionStatus",`Saved ${i+1}/${queue.length}: ${current.name}`);
      await wait(1500);
    }
    setText("characterExtractionStatus","All reference images generated and saved.");
    alert("All reference images generated and saved.");
  }catch(e){
    console.error("Storyboard Studio: generate all references failed",e);
    setText("characterExtractionStatus",`Stopped: ${e.message||"unknown error"}`);
    alert(`Generate all references stopped: ${e.message||"unknown error"}`);
  }finally{
    state.assetGenerationRunning=false;
  }
}
on("generateAllAssets","onclick",generateAllAssetImages);

function shotPrompt(i){
  const s=state.shots[i];
  const chars=state.characters.map(x=>x.name+": "+characterText(x)).join("\\n");
  const locs=state.locations.map(x=>x.name+": "+x.description).join("\\n");
  if($("prompt"))$("prompt").value=`Create one cinematic storyboard frame.

SHOT:
${s.title}

ACTION:
${s.description}

CAMERA:
${s.camera||"cinematic 35mm"}

LIGHTING:
${s.lighting||"cinematic natural lighting"}

CHARACTER BIBLE:
${chars}

LOCATION BIBLE:
${locs}

Maintain exact visual continuity. No text, captions, borders or watermark.`;
  show("chatgpt");
}
window.shotPrompt=shotPrompt;

on("generateBoard","onclick",async()=>{
  const groups=[];
  for(let i=0;i<state.shots.length;i++){
    groups.push(`${i+1}. ${state.shots[i].title}: ${state.shots[i].description||""}`);
  }
  const prompt=`Create storyboard image prompts for the following ${state.layout}x${state.layout} storyboard layout. Return a numbered list. Each frame must preserve character and location continuity.

SHOTS:
${groups.join("\\n")}

VISUAL STYLE:
Cinematic 3D anime / realistic film look. No text in generated frames.`;
  if($("prompt"))$("prompt").value=prompt;show("chatgpt");await sendToChat(prompt,true);
});
on("saveBoard","onclick",save);

async function listImages(){
  const tab=await chatTab();if(!tab){alert("Open ChatGPT first.");return}
  try{
    const connectorReady=await ensureChatConnector(tab.id);
    if(!connectorReady)throw new Error("ChatGPT connector injection failed");
    const r=await chrome.tabs.sendMessage(tab.id,{type:"LIST_IMAGES"});
    const box=$("imageList");
    if(!box)return;
    box.innerHTML="";
    (r.images||[]).forEach((img,i)=>{
      const wrap=document.createElement("div");
      const el=document.createElement("img");el.src=img.src;el.title=img.alt||`Image ${i+1}`;wrap.appendChild(el);
      const b=document.createElement("button");b.className="btn";b.innerHTML=`${icon("image")}<span>Capture</span>`;b.style.marginTop="5px";
      b.dataset.action="capture-image";
      b.dataset.src=img.src;
      wrap.appendChild(b);box.appendChild(wrap);
    });
    if(!r.images?.length)box.innerHTML='<div class="empty">No large images detected in the visible ChatGPT conversation.</div>';
  }catch(e){alert("ChatGPT connector unavailable. Reload the page and try again.")}
}
async function captureImage(src){
  const tab=await chatTab();if(!tab)return;
  const pending=state.pendingReferenceAsset;
  const key=pending?.key||"characters";
  const index=Number(pending?.index);
  const asset=Number.isFinite(index)?state[key]?.[index]:state.characters.find(c=>c.id===state.pendingReferenceCharacterId);
  const assetIndex=Number.isFinite(index)?index:state.characters.findIndex(c=>c.id===state.pendingReferenceCharacterId);
  if(!asset||assetIndex<0){
    alert("Choose Generate Reference on a character, location or prop before capturing an image.");
    return;
  }
  if(!state.dir){
    alert("Select a project folder before capturing images.");
    return;
  }
  try{
    const connectorReady=await ensureChatConnector(tab.id);
    if(!connectorReady)throw new Error("ChatGPT connector injection failed");
    const dataUrl=await captureImageDataUrl(tab,src);
    await saveAssetReference(key,assetIndex,dataUrl);
    alert(`Reference image saved for ${asset.name}.`);
  }catch(e){alert("Capture failed: "+e.message)}
}
on("listImages","onclick",listImages);
on("captureImages","onclick",()=>{show("chatgpt");listImages()});

renderAll();
