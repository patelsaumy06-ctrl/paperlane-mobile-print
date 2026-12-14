import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,dragCrop,drawPhoto} from '../docs/photo.mjs';
import {openBatch} from '../docs/batch.mjs';

test('crop gestures constrain movement and prevent inverted bounds',()=>{
 const crop=dragCrop(defaults().crop,'nw',.25,.5);
 assert.deepEqual(crop,[.25,.5,1,1]);
 assert.deepEqual(dragCrop(crop,'move',-.6,-.8),[0,0,.75,.5]);
 assert.deepEqual(dragCrop(crop,'se',-2,-2),[.25,.5,.3,.55]);
});
test('rotation, brightness and scaling use original crop coordinates at print resolution',()=>{
 const image={width:4000,height:2000};
 const ctx={save(){},restore(){},fillRect(){},translate(){},rotate(a){this.angle=a;},drawImage(...args){this.args=args;}};
 const canvas={width:1000,height:2000,getContext:()=>ctx};
 drawPhoto(image,canvas,{edits:{rotation:90,brightness:75,scale:50,crop:[.25,0,.75,.5]}});
 assert.equal(ctx.angle,Math.PI/2);
 assert.equal(ctx.filter,'brightness(75%)');
 assert.deepEqual(ctx.args,[image,1000,0,2000,1000,-500,-250,1000,500]);
});
test('edits survive reordering, preserve original access and stay off identical files',async()=>{
 const jpg=new File([Uint8Array.of(255,216,255,217)],'photo.jpg');
 const source=await openBatch([jpg,jpg],async()=>({count:1,close(){},paint:(_,c,o)=>o.edits}));
 const edits={...defaults(),rotation:90};
 source.items[0].edits=edits;
 source.edit(1,1,'all');
 assert.equal(await source.paint(1,null,{}),undefined);
 assert.equal(await source.paint(2,null,{}),edits);
 assert.equal(await source.paint(2,null,{original:true}),undefined);
 await source.close();
});
