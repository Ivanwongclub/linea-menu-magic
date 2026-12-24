import test from "node:test";
import assert from "node:assert/strict";
import {unzipSync,strFromU8} from "fflate";
import {orderPackage} from "../../../src/features/sales/orderPackage.ts";
const image="data:image/jpeg;base64,/9j/2Q==";
const ticket={ref:"WC-3",contact:{email:"private@example.invalid"},snapshot:{proof:image,angles:{back:image,side:image},
 signoff:{design:"fixed",quote:2,terms:{quantity:120,price:5}},recipe:{size_variant_id:"23"}},
 events:[{kind:"ordered",data:{text:"SO-3-2",designVersion:"fixed",quoteNumber:2}}]};
test("confirmed package contains the accepted design, views and references only",()=>{
 const files=unzipSync(orderPackage(ticket));
 assert.deepEqual(Object.keys(files).sort(),["back.jpg","design.json","front.jpg","side.jpg"]);
 const body=strFromU8(files["design.json"]),model=JSON.parse(body);
 assert.equal(model.quotation,"WC-3-Q02");
 assert.equal(model.quantity,120);
 assert.equal(model.recipe.size_variant_id,"23");
 assert.doesNotMatch(body,/price|private@example/);
});
test("unlinked and mismatched orders cannot export another design",()=>{
 assert.throws(()=>orderPackage({...ticket,events:[]}));
 assert.throws(()=>orderPackage({...ticket,events:[{kind:"ordered",data:{...ticket.events[0].data,designVersion:"another"}}]}));
 assert.throws(()=>orderPackage({...ticket,events:[{kind:"ordered",data:{...ticket.events[0].data,quoteNumber:1}}]}));
});
test("an order cannot be paired with a substituted proof",()=>{
 assert.throws(()=>orderPackage({...ticket,snapshot:{...ticket.snapshot,proofVersion:"other"}}));
 assert.ok(orderPackage({...ticket,snapshot:{...ticket.snapshot,proofVersion:"fixed"}}).length);
});
