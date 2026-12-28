import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from '../io.mjs';
import { multiAuthor,unidentified,rising,savedMore,interleave,aliasHints } from '../topic-leads.mjs';
const config=await readJson('config/topic-leads.json');
const r=(id,change={})=>({platform:'douyin',id,title:`片段${id}`,tags:['galgame'],likes:1000,url:`https://www.douyin.com/video/${id}`,author:{id:`a${id}`},metrics:{favorites:50},...change});
const period=(id,end,evidence,platform='douyin')=>({id,end,platforms:{[platform]:{periodId:id,ranking:[{workId:'v1',evidence}]}}});
test('多人在发：同作者和同名转发只算一个',()=>{
  assert.equal(multiAuthor(period('p','2026-12-26',[r('1'),r('2',{author:{id:'a1'}})]),config).length,0);
  assert.equal(multiAuthor(period('p','2026-12-26',[r('1',{title:'官方PV'}),r('2',{title:'官方 PV'})]),config).length,0);
  assert.equal(multiAuthor(period('p','2026-12-26',[r('1'),r('2')]),config)[0].authorCount,2);
});
test('没认出作品：留下 galgame 线索，去掉手游、cos、泛词和已排除视频',()=>{
  const pending=[
    r('1',{likes:136750,title:'妹妹原来是青春期叛逆啊？',tags:['galgame','天使纷扰'],reason:'没有找到明确作品名'}),
    r('2',{tags:['galgame','cos'],reason:'没有找到明确作品名'}),
    r('3',{tags:['手机游戏','galgame'],reason:'没有找到明确作品名'}),
    r('4',{tags:['魔法少女'],candidates:['v19011'],reason:'作品名明确，但画面来源尚未确认'}),
    r('5',{tags:['魔法使之夜'],candidates:['v777'],reason:'作品名明确，但画面来源尚未确认'}),
    r('6',{tags:['夏日口袋'],candidates:['v20424'],reason:'需要区分游戏与动画等改编画面'}),
    r('7',{reason:'没有找到明确作品名'}),
    r('8',{title:'cosmic love 旮旯给木',tags:[],reason:'没有找到明确作品名',likes:10})];
  assert.deepEqual(unidentified(pending,config,{evidence:{'douyin:7':{exclude:true}}}).map(x=>x.evidence[0].id),['1','5','8']);
});
test('同一疑似作品最多占两条',()=>{
  const pending=['1','2','3'].map(id=>r(id,{candidates:['v777'],reason:'作品名明确，但画面来源尚未确认'}));
  assert.equal(unidentified(pending,config).length,2);
});
test('合并写法的别名也能给出疑似作品；多部同名时不猜',()=>{
  const works={v1:{id:'v1',title:'天使☆嚣嚣',matchingAliases:['天使☆嚣嚣 | 天使纷扰']},v2:{id:'v2',title:'同名作'},v3:{id:'v3',title:'同名作'}};
  const hints=aliasHints(works),none='没有找到明确作品名';
  assert.deepEqual(unidentified([r('1',{tags:['galgame','天使纷扰'],reason:none})],config,{},hints)[0].candidates,['v1']);
  assert.deepEqual(unidentified([r('2',{tags:['galgame','同名作'],reason:none})],config,{},hints)[0].candidates,[]);
});
test('升温只比较连续两期，断更时说明而不是硬算',()=>{
  const now=period('b','2026-12-26T00:00:00Z',[r('1'),r('2')]);
  assert.equal(rising([now,period('a','2026-11-21T00:00:00Z',[r('3')])],config,5).status,'gap');
  const ready=rising([now,period('a','2026-12-21T00:00:00Z',[r('3')])],config,5);
  assert.equal(ready.status,'ready');assert.equal(ready.rows[0].authorsBefore,1);assert.equal(ready.rows[0].authorsNow,2);
  assert.equal(rising([now],config,5).status,'waiting');
});
test('上一期缺少该平台时不当作从零升温',()=>{
  const previous={id:'a',end:'2026-12-21T00:00:00Z',platforms:{douyin:{periodId:null,ranking:[]}}};
  assert.equal(rising([period('b','2026-12-26T00:00:00Z',[r('1'),r('2')]),previous],config,5).rows.length,0);
});
test('收藏线索去重并保留期次；两平台轮流排列',()=>{
  const report=id=>({period:{id},platforms:{douyin:{favorites:[{workId:'v1',evidence:[r('1')]}]}}});
  const rows=savedMore([report('2026-11-06'),report('2026-11-11')],config);
  assert.equal(rows.length,1);assert.equal(rows[0].periodId,'2026-11-11');
  assert.deepEqual(interleave([{platform:'bilibili',n:1},{platform:'bilibili',n:2},{platform:'douyin',n:3}],3).map(x=>x.n),[3,1,2]);
});
