import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const fixture=vi.hoisted(()=>({enabled:true,findOne:vi.fn(),find:vi.fn()}));
vi.mock('@/lib/canonical-entities',()=>({CANONICAL_ENTITIES_COLLECTION:'canonical_entities',canonicalEntitiesReadpathEnabled:()=>fixture.enabled}));
vi.mock('@/lib/mongodb',()=>({getReadDb:async()=>({collection:(name:string)=>name==='canonical_entities'?{findOne:fixture.findOne}:{find:fixture.find}})}));
vi.mock('@/lib/utils',()=>({getBookThumbnailUrl:()=>null}));
import { GET } from '@/app/api/explore/map/mentions/route';
const get=(query='qid=Q220')=>GET(new NextRequest('https://sourcelibrary.org/api/explore/map/mentions?'+query));
beforeEach(()=>{
 fixture.enabled=true;fixture.findOne.mockReset();fixture.find.mockReset();
 fixture.findOne.mockResolvedValue({_id:'Q220',name:'Rome',wikidata_coordinates:{lat:41.9,lng:12.5},book_ids:['b','hidden','a','b'],book_count:600,built_at:new Date('2026-01-01')});
 const rows=[{id:'a',visible:true},{id:'hidden',visible:false},{id:'b',visible:true}];
 fixture.find.mockImplementation((f:{id:{$in:string[]};visible:boolean})=>({toArray:async()=>rows.filter(r=>f.id.$in.includes(r.id)&&r.visible===f.visible)}));
});
describe('place mention HTTP contract',()=>{
 it('uses exact place QID, current visibility and source order without page claims',async()=>{
   const response=await get('qid=Q220&limit=1');expect(response.status).toBe(200);
   const body=await response.json();expect(body).toMatchObject({total:2,next_offset:1,candidate_index_truncated:true,place:{qid:'Q220',coordinates:[12.5,41.9]}});
   expect(body.books[0]).toMatchObject({id:'b',relationship:{type:'mentioned_in',qid:'Q220',evidence_precision:'book'}});
   expect(body.books[0].relationship).not.toHaveProperty('pages');
   expect(fixture.findOne.mock.calls[0][0]).toEqual({_id:'Q220',type:'place'});
   expect(fixture.find.mock.calls[0][0]).toMatchObject({visible:true});
   const last=await (await get('qid=Q220&offset=1')).json();expect(last.books[0].id).toBe('a');
 });
 it('distinguishes disabled, unknown, malformed and empty indices',async()=>{
   expect((await get('qid=Rome')).status).toBe(400);
   fixture.enabled=false;expect((await get()).status).toBe(503);expect(fixture.findOne).not.toHaveBeenCalled();
   fixture.enabled=true;fixture.findOne.mockResolvedValueOnce(null);expect((await get()).status).toBe(404);
   fixture.findOne.mockResolvedValueOnce({name:'Rome'});expect((await get()).status).toBe(503);
   fixture.findOne.mockResolvedValueOnce({name:'Rome',book_ids:[],book_count:0});
   expect(await (await get()).json()).toMatchObject({total:0,books:[],next_offset:null});
 });
});
