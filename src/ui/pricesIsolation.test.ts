import { afterEach, expect, it, vi } from 'vitest'
import { activateScope } from '../store/scope'
import { manualOnlyPrices, readPrices, saveManualPriceHistory } from './livePrices'
import { personal } from '../storage'
afterEach(()=>vi.unstubAllGlobals())
it('manual history stays scoped and does not rewrite a legacy quote cache',()=>{
 const map=new Map<string,string>(); vi.stubGlobal('localStorage',{getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v)})
 const a=activateScope({environment:'alpha',backend:'synthetic',kind:'account',owner:'A'})
 const live={'bitcoin:eur':{price:12,change:0,at:new Date().toISOString()}}
 personal.setJson('quadriamo.prices',{live,days:{btc:[{date:'2026-10-27',price:10}]},checked:'legacy',key:'legacy'})
 const inv={holdings:[{id:'btc',name:'Bitcoin',units:1,avgPrice:10,manualPrice:11}],deposits:[],pac:{monthly:100,yearlyReturn:0.06,years:10},portfolioValues:{}}
 expect(readPrices().live).toEqual({})
 expect(manualOnlyPrices(readPrices(),inv,'2026-10-29').live).toEqual({})
 expect(saveManualPriceHistory(a,inv,'2026-10-29')?.live).toEqual({})
 expect(personal.json('quadriamo.prices',{})).toMatchObject({live,checked:'legacy',key:'legacy'})
 expect(readPrices().days.btc).toEqual([{date:'2026-10-27',price:10},{date:'2026-10-29',price:11}])
 activateScope({...a.scope,owner:'B'})
 expect(readPrices().live).toEqual({}); expect(saveManualPriceHistory(a,inv,'2026-10-30')).toBeNull(); expect(readPrices().live).toEqual({})
 personal.setJson('quadriamo.prices',{live:{bad:{price:'secret',at:'bad'},old:{price:10,at:'2000-01-01'}},days:{bad:'not an array'}})
 expect(readPrices()).toMatchObject({live:{},days:{}})
 expect(personal.json('quadriamo.prices',{})).toMatchObject({live:{bad:{price:'secret',at:'bad'},old:{price:10,at:'2000-01-01'}}})
})
