import assert from 'node:assert/strict'
import test from 'node:test'
import {telemetry} from './src/telemetry.ts'
import {Car} from './src/sim.ts'

test('race result survives reload and offers a PNG even without native sharing',async()=>{
 const drawn=[],elements=[]
 const ctx=new Proxy({fillText:t=>drawn.push(t),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})})
 function createElement(tag){
 const element={tag,style:{},dataset:{},setAttribute(){},querySelector(){},append(){},getContext:()=>ctx,toBlob(cb,type){cb(new Blob(['fixture'],{type}))},click(){this.clicked=true},remove(){}}
 elements.push(element)
 return element
 }
 const storage=new Map()
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
 globalThis.document={createElement}
 telemetry.reset({race:true,time:'Day',wet:false,tyre:'Soft'},'Asahi Hills')
 const car=new Car()
 for(let i=0;i<40;i++){car.v=i;telemetry.sample(i*.05,car)}
 const title='P4 / 20 · 1:36.322'
 telemetry.save(title)
 const saved=JSON.parse([...storage.values()][0])
 assert.equal(saved.result,title)
 const {telemetry:loaded}=await import('./src/telemetry.ts?afterRace')
 loaded.card(createElement('div'),saved.result)
 const canvas=elements.find(e=>e.tag==='canvas')
 assert.deepEqual([canvas.width,canvas.height],[1200,675])
 assert.ok(drawn.includes(title))
 assert.ok(drawn.includes('140 km/h'))
 const button=elements.find(e=>e.textContent==='Download PNG')
 const timer=globalThis.setTimeout;try{globalThis.setTimeout=()=>0;button.onclick()}finally{globalThis.setTimeout=timer}
 const link=elements.find(e=>e.tag==='a')
 assert.ok(link.clicked)
 assert.equal(link.download,'san-gp-asahi-hills.png')
 assert.equal((await fetch(link.href)).headers.get('content-type'),'image/png')
 URL.revokeObjectURL(link.href)
})
