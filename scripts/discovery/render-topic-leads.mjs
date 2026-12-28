import { readJson } from './io.mjs';
import { PLATFORMS, chinaDate } from './core.mjs';
import { multiAuthor, savedMore, unidentified, rising, aliasHints } from './topic-leads.mjs';
const labels={douyin:'抖音',bilibili:'B站'};
const day=value=>chinaDate(value).replaceAll('-','.');
const n=value=>Number.isFinite(value)?value.toLocaleString('zh-CN'):'未知';
// 标题里的话题标签单独去掉；只有标签时保留原文，避免变成空标题。
export const leadTitle=title=>{
  const full=String(title??'').replace(/\s+/g,' ').trim(),plain=full.replace(/#[^\s#]+/g,'').replace(/\s+/g,' ').trim();
  const text=plain||full||'查看原视频';return text.length>90?`${text.slice(0,90)}…`:text;
};
const why=reason=>/没有找到/.test(reason)?'没认出作品':/画面来源/.test(reason)?'不确定是不是游戏画面':/多个作品/.test(reason)?'提到不止一部作品':/额外副标题/.test(reason)?'版本或副标题对不上':/查询失败/.test(reason)?'作品资料没查到':'还没核对';
export async function emitTopicLeads({page,cover,esc,sourceLink,catalog,periods,config}) {
  const settings=await readJson('config/topic-leads.json'),overrides=await readJson('config/discovery-overrides.json');
  const review=await readJson('data/discovery/review.json',{pending:[]}),state=await readJson('data/discovery/engagement-state.json',{reports:{}});
  const current=periods[0],reports=Object.values(state.reports??{});
  const workLink=id=>catalog.works[id]?`<a href="@@ROOT@@works/${esc(id)}/">${esc(catalog.works[id].title)}</a>`:esc(id);
  const stats=r=>{
    const f=r.metrics?.favorites,v=r.metrics?.views;
    return `${labels[r.platform]} · ${n(r.likes)} 赞 · ${n(f)} 收藏${r.platform==='bilibili'?` · ${n(v)} 播放`:''} · ${esc(r.author?.name||'作者未知')} · ${day(r.publishedAt)} 发布`;
  };
  const post=r=>`<li>${sourceLink(r.url,leadTitle(r.title))}<div class="lead-stats">${stats(r)}</div></li>`;
  const row=(workId,reason,heading,body)=>`<li class="lead"><div class="lead-thumb">${catalog.works[workId]?cover(catalog.works[workId]):'<div class="lead-blank" aria-hidden="true">?</div>'}</div><div><p class="lead-why">${reason}</p><h3>${heading}</h3>${body}</div></li>`;
  const section=(id,title,count,note,rows,empty)=>`<section class="lead-section" id="${id}"><h2>${title}<span>${count}</span></h2><p class="section-note">${note}</p>${rows.length?`<ol class="lead-list">${rows.join('')}</ol>`:`<p class="signal-empty">${empty}</p>`}</section>`;
  const window=current?`${day(current.start)}—${day(Date.parse(current.end)-1)}`:'';
  const multi=multiAuthor(current,settings).map(x=>row(x.workId,`<b>${labels[x.platform]} ${x.authorCount} 位作者</b>在发`,workLink(x.workId),`<ul class="lead-posts">${x.evidence.slice(0,4).map(post).join('')}</ul>`));
  const pending=current&&review.periodId===current.id?review.pending??[]:[];
  const unknown=unidentified(pending,settings,overrides,aliasHints(catalog.works,settings.ignoreCandidates)).map(x=>{
    const r=x.evidence[0],only=x.candidates.length===1?x.candidates[0]:null;
    return row(only,`<b>${n(r.likes)} 赞</b> · ${why(x.reason)}`,sourceLink(r.url,leadTitle(r.title)),`${x.candidates.length?`<p class="lead-why">疑似：${x.candidates.slice(0,3).map(workLink).join('、')}</p>`:''}<p class="lead-stats">${stats(r)}</p>${r.tags?.filter(Boolean).length?`<p class="lead-stats">标签：${esc(r.tags.filter(Boolean).slice(0,6).join('、'))}</p>`:''}`);
  });
  const saved=savedMore(reports,settings,overrides).map(x=>{
    const r=x.evidence[0],f=r.metrics.favorites,ratio=r.platform==='douyin'?(r.likes>0?`收藏是赞的 ${Math.round(100*f/r.likes)}%`:''):(r.metrics.views>0?`每 100 次播放有 ${(100*f/r.metrics.views).toFixed(1)} 次收藏`:'');
    return row(x.workId,`<b>${n(f)} 收藏</b>${ratio?` · ${ratio}`:''}`,workLink(x.workId),`<ul class="lead-posts">${x.evidence.slice(0,3).map(post).join('')}</ul>`);
  });
  const up=rising(periods,settings,config.intervalDays);
  const upRows=up.rows.map(x=>row(x.workId,`<b>作者 ${x.authorsBefore} → ${x.authorsNow}</b> · 视频 ${x.postsBefore} → ${x.postsNow}`,workLink(x.workId),`<ul class="lead-posts">${x.evidence.slice(0,3).map(post).join('')}</ul>`));
  const savedIds=reports.map(r=>r.period.id).sort(),archives=[...savedIds].reverse().map(id=>`<a href="@@ROOT@@signals/${id}/">${day(`${id}T00:00:00+08:00`)}</a>`).join('');
  const collected=PLATFORMS.map(p=>{const s=current?.platforms?.[p];return `${labels[p]}${s?.periodId===current?.id?`采集于 ${day(s.collectedAt)}${s.status==='partial'?'，部分搜索没完成':''}`:'这期没采到'}`;}).join('；');
  await page('signals/','选题线索','从抖音、B站的Galgame视频里找值得做的题。',`<div class="page-heading"><a class="back-link" href="@@ROOT@@">返回热门发现</a><h1>选题线索</h1><p>最近有哪些 Galgame 视频值得展开讲讲。</p></div><div class="lead-notes"><p><strong>视频发布时间：${window||'暂无'}</strong>（“赞少但很多人收藏”除外）。${collected}。</p><p>只包含搜得到的视频，不代表全平台。两个平台的数字不能直接比，所以轮流排列。</p></div>`
    +section('unknown','很火但没认出作品',`${unknown.length} 条`,'赞数够高，但没确定是哪部游戏。已去掉明显的手游、虚拟主播、cos 等内容，剩下的请点开确认。',unknown,'这期没有留下待确认的视频。')
    +section('authors','多人在发',`${multi.length} 部`,'同一平台有两位以上作者发了同一部作品。同名转发只算一次。',multi,'这期没有多位作者同时在发的作品。')
    +section('saved','赞少但很多人收藏',`${saved.length} 部 · ${savedIds.length?`${day(`${savedIds[0]}T00:00:00+08:00`)} 与 ${day(`${savedIds.at(-1)}T00:00:00+08:00`)} 两期旧数据`:'暂无数据'}`,'不到 500 赞，但收藏比例高。这批是 11 月采的，只能看个方向，现在的热度可能已经变了。',saved,'还没有这类数据。')
    +section('rising','正在升温',up.status==='ready'?`${upRows.length} 部`:'暂时没法算','和上一期比，发的人变多了。',upRows,up.status==='gap'?`上一期是 ${day(`${up.previousId}T00:00:00+08:00`)}，和这期隔了 ${up.gap} 天。中间断更，硬比会误导，连续更新两期后才会显示。`:up.status==='ready'?'和上一期相比，没有明显变多的作品。':'需要两期数据才能比较。')
    +(archives?`<p class="section-note">11 月试运行的完整记录：<span class="signal-archives">${archives}</span></p>`:''));
}
