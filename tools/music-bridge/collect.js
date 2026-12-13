(() => {
 function collect(){
  if(!SocialnetVK.vkPage(location.href))throw Error("Откройте страницу музыки источника.");
  function artwork(element) {
    const img=element.querySelector("img");
    if(!img)return {};
    const candidates=[{src:img.currentSrc||img.getAttribute?.("src"),width:img.naturalWidth,height:img.naturalHeight}];
    for(const part of (img.getAttribute?.("srcset")||"").split(',')){
      const match=/^\s*(https:\/\/\S+)\s+(\d+(?:\.\d+)?)(w|x)\s*$/.exec(part);
      if(match){const width=Number(match[2])*(match[3]==='x'?(img.width||img.naturalWidth||1):1);candidates.push({src:match[1],width,height:width});}
    }
    return SocialnetVK.coverFields(candidates);
  }
  const found=new Map();let rejected=0;
  for(const element of document.querySelectorAll("[data-audio]")) {
    try {
      const data=JSON.parse(element.getAttribute("data-audio"));const t=SocialnetVK.track(data);if(!t){rejected++;continue;}
      // Prefer rendered labels; do not put source HTML into the destination.
      t.title=SocialnetVK.clean(element.querySelector(".audio_row__title_inner, .audio_row__title, .ai_title")?.textContent||t.title);
      t.artist=SocialnetVK.clean(element.querySelector(".audio_row__performers, .ai_artist")?.textContent||t.artist);
      // Only a source associated with this exact track, never a global player URL.
      const source=element.querySelector("audio[src], audio source[src], a[download]");
      t.url=t.url||SocialnetVK.audioURL(source?.getAttribute("src")||source?.getAttribute("href"));
      Object.assign(t,SocialnetVK.coverFields([SocialnetVK.coverCandidate(artwork(element)),SocialnetVK.coverCandidate(t)]));
      if(t.url)t.reason="";
      found.set(t.key,t);
    }catch{rejected++;}
  }
  // Current source UI uses semantic IDs and links instead of the legacy data-audio array.
  for(const element of document.querySelectorAll('[data-audio-id][data-testentitytag="audio"]')) {
    try {
      const id=/^(-?\d+)_(\d+)$/.exec(element.getAttribute("data-audio-id")||"");
      const title=element.querySelector('a[href^="/audio"], .vkit-Z1XP8F');
      const artists=[...element.querySelectorAll('a[href^="/artist/"], .vkit-6B6OHT')].map(a=>a.textContent.trim()).filter(Boolean);
      const source=element.querySelector('audio[src], audio source[src], a[download]');
      const t=id&&SocialnetVK.track({owner_id:id[1],id:id[2],title:title?.textContent,artist:artists.join(", "),url:source?.getAttribute("src")||source?.getAttribute("href")});
      if(!t){rejected++;continue;}
      Object.assign(t,SocialnetVK.coverFields([SocialnetVK.coverCandidate(artwork(element)),SocialnetVK.coverCandidate(t)]));
      const old=found.get(t.key);
      if(!old||t.url)found.set(t.key,t);
    }catch{rejected++;}
  }
  return {items:[...found.values()].slice(0,5000),rejected,sourceTitle:SocialnetVK.clean(document.querySelector?.('h1, .audio_pl__title')?.textContent,100)};
 }
 SocialnetVK.collect=collect;
 return collect();
})();
