// 选题线索：只从已保存的真实采集结果里挑，不采集、不合成热度分。
import { PLATFORMS, normalize } from './core.mjs';
const DAY=86400000;
const textOf=r=>[r.title,r.description,...(r.tags??[])].filter(Boolean).join(' ');
const hasTerm=(text,terms)=>terms.some(term=>/^[a-z0-9]+$/i.test(term)
  ?new RegExp(`(?<![a-z0-9])${term}(?![a-z0-9])`,'i').test(text)
  :text.toLowerCase().includes(term.toLowerCase()));
// 两个平台的点赞不能直接比较，所以各自排序后轮流取。
export function interleave(rows,limit) {
  const queues=PLATFORMS.map(p=>rows.filter(r=>r.platform===p)),out=[];
  while(out.length<limit&&queues.some(q=>q.length))for(const q of queues)if(q.length&&out.length<limit)out.push(q.shift());
  return out;
}
// 同一作者算一个；不同账号转发的同名视频也只算一个。
export function independentPosts(evidence) {
  const authors=new Set(),titles=new Set(),out=[];
  for(const r of [...evidence].sort((a,b)=>b.likes-a.likes)){
    const author=r.author?.id,title=normalize(r.title);
    if(!author||authors.has(author)||title&&titles.has(title))continue;
    authors.add(author);titles.add(title);out.push(r);
  }
  return out;
}
const groups=period=>PLATFORMS.flatMap(platform=>{
  const p=period?.platforms?.[platform];
  return p?.periodId===period?.id?(p?.ranking??[]).map(r=>({platform,workId:r.workId,posts:independentPosts(r.evidence??[]),evidence:r.evidence??[]})):[];
});
export function multiAuthor(period,config) {
  const rows=groups(period).filter(g=>g.posts.length>=config.minAuthors)
    .sort((a,b)=>b.posts.length-a.posts.length||b.posts[0].likes-a.posts[0].likes)
    .map(g=>({platform:g.platform,workId:g.workId,authorCount:g.posts.length,evidence:g.posts}));
  return interleave(rows,config.limit);
}
export function savedMore(reports,config,overrides={}) {
  const seen=new Set(),rows=[];
  for(const report of [...reports].sort((a,b)=>b.period.id.localeCompare(a.period.id)))for(const platform of PLATFORMS)
    for(const item of report.platforms?.[platform]?.favorites??[]){
      const evidence=item.evidence.filter(r=>!overrides.evidence?.[`${r.platform}:${r.id}`]?.exclude);
      const key=`${platform}:${item.workId}`;
      if(!evidence.length||seen.has(key))continue;
      seen.add(key);rows.push({platform,workId:item.workId,periodId:report.period.id,evidence:[...evidence].sort((a,b)=>b.metrics.favorites-a.metrics.favorites)});
    }
  return interleave(rows,config.limit);
}
// 用视频标签和资料库别名对照，只作“疑似”提示，不写回正式识别。
export function aliasHints(works,ignore=[]) {
  const map=new Map();
  for(const w of Object.values(works))if(!ignore.includes(w.id))for(const alias of [w.title,w.original,...(w.matchingAliases??[])])
    for(const name of String(alias??'').split('|').map(normalize))if(name.length>=3)map.set(name,(map.get(name)??new Set()).add(w.id));
  return map;
}
export function unidentified(pending,config,overrides={},hints=new Map()) {
  const perWork=new Map(),seen=new Set(),rows=[];
  for(const r of [...pending].sort((a,b)=>b.likes-a.likes)){
    const key=`${r.platform}:${r.id}`;
    if(seen.has(key)||overrides.evidence?.[key]?.exclude)continue;
    seen.add(key);
    const text=textOf(r),known=(r.candidates??[]).filter(id=>!config.ignoreCandidates.includes(id));
    const guessed=[...new Set((r.tags??[]).map(t=>hints.get(normalize(t))).filter(s=>s?.size===1).map(s=>[...s][0]))];
    const candidates=known.length?known:guessed.length===1?guessed:[];
    if(hasTerm(text,config.noiseTerms))continue;
    const gal=hasTerm(text,config.galTerms);
    // 没写 galgame 时，只有画面来源待确认的明确作品名才值得看；动画片段不算。
    if(!gal&&!(candidates.length===1&&/画面来源尚未确认|资料查询失败|额外副标题/.test(r.reason??'')))continue;
    if(candidates.length===1){const n=perWork.get(candidates[0])??0;if(n>=config.maxPerWork)continue;perWork.set(candidates[0],n+1);}
    rows.push({platform:r.platform,candidates,reason:r.reason,evidence:[r]});
  }
  return interleave(rows,config.limit);
}
// 中间断更时不比较：隔了几期的差值不叫升温。
export function rising(periods,config,intervalDays) {
  const [current,previous]=periods;
  if(!current||!previous)return {status:'waiting',rows:[]};
  const gap=Math.round((Date.parse(current.end)-Date.parse(previous.end))/DAY);
  if(gap!==intervalDays)return {status:'gap',previousId:previous.id,currentId:current.id,gap,rows:[]};
  const old=new Map(groups(previous).map(g=>[`${g.platform}:${g.workId}`,g]));
  const usable=platform=>[current,previous].every(p=>p.platforms?.[platform]?.periodId===p.id);
  const rows=groups(current).filter(g=>usable(g.platform)).map(g=>{
    const before=old.get(`${g.platform}:${g.workId}`);
    return {platform:g.platform,workId:g.workId,authorsBefore:before?.posts.length??0,authorsNow:g.posts.length,postsBefore:before?.evidence.length??0,postsNow:g.evidence.length,evidence:g.posts};
  }).filter(r=>r.authorsNow>r.authorsBefore&&r.authorsNow>=config.minAuthors)
    .sort((a,b)=>(b.authorsNow-b.authorsBefore)-(a.authorsNow-a.authorsBefore)||b.postsNow-a.postsNow);
  return {status:'ready',previousId:previous.id,currentId:current.id,rows:interleave(rows,config.limit)};
}
